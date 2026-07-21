const {
  PETS: PET_CONFIG,
  petById,
  normalizePetId,
  clampGoal,
  localDateKey,
  parseDateOnly,
  normalizeDateOnly,
  addLocalDays,
  dueDateLabel,
  petStageAsset,
  petEggAsset,
  petCrackAsset,
  tutorialSelector,
  isDailyFed,
  applyQualifyingCompletion,
  migrateState,
} = TendliCore;

const KEY = 'tendli-demo-v1';
const loadStored = key => {
  try { return JSON.parse(localStorage.getItem(key) || '{}'); }
  catch { return {}; }
};
const legacy = { ...loadStored('taskpet-demo-v1'), ...loadStored('taskpet-figma-v2') };
const stored = loadStored(KEY);
const defaults = {
  onboarded: false,
  petName: 'Pip',
  petType: 'soli',
  coins: 24,
  lastFed: null,
  hatchedAt: null,
  streak: 0,
  tasks: [],
  owned: ['plant'],
  active: [],
  reminders: true,
  tutorialSeen: false,
  hatched: false,
  growthStage: 0,
  growthPoints: 0,
  completedPets: [],
  judgeGrowthEveryTask: false,
  judgeStageControls: false,
  judgePetSwitching: false,
  largeText: false,
  reducedMotion: false,
  dailyTaskGoal: 1,
  pendingDailyTaskGoal: null,
  dailyTaskGoalEffectiveDate: null,
  dailyProgress: null,
  petAway: false,
  awayRecoveryCount: 0,
  runawayNoticeDismissed: false,
};
let state = migrateState({ ...defaults, ...legacy, ...stored });
const currentDateKey = () => localDateKey(new Date());
state.dailyTaskGoal = clampGoal(state.dailyTaskGoal);
if (!Array.isArray(state.tasks)) state.tasks = [];
state.tasks = state.tasks.map(task => ({
  ...task,
  dueDate: normalizeDateOnly(task.dueDate || task.dueAt),
  createdAt: task.createdAt || null,
  completedAt: task.completedAt || null,
  rewarded: Boolean(task.rewarded),
}));
if (state.onboarded && stored.hatched === undefined) {
  state.hatched = true;
  state.growthStage = 2;
  state.growthPoints = 7;
  state.completedPets = [{ petType: normalizePetId(state.petType), name: state.petName || 'Pip' }];
}
if (!Array.isArray(state.completedPets)) state.completedPets = [];
if (state.equipped && !state.active.length) state.active = [state.equipped];
if (state.growthStage >= 2) state.growthPoints = 6;
let screen = state.onboarded ? (state.hatched ? 'today' : 'hatch') : 'welcome';
let sheetOpen = false;
let resetOpen = false;
let clearCompletedOpen = false;
let judgingOpen = false;
let eggPickerOpen = false;
let taskFilter = 'open';
let toast = '';
let freshId = null;
let feedFlight = null;
let freshAddId = null;
let departingId = null;
let navMotionTimer = null;
let completionTimer = null;
let departureTimer = null;
let addMotionTimer = null;
let toastTimer = null;
let mascotLifeTimer = null;
let mascotFrameTimer = null;
let tutorialOpen = state.onboarded && state.hatched && !state.tutorialSeen;
let onboardingPetId = normalizePetId(state.petType);
let onboardingName = '';
let petSwitching = false;
let hatchTaps = 0;
let hatchPointerX = null;
let lastHatchAdvance = 0;
let hatchSwipeArmed = false;
let hatchCooldownUntil = 0;
let hatchRevealReady = false;
let hatchRevealTimer = null;
let hatchPreviewOnly = false;
let growthEvent = null;
let stageNotice = null;
let taskReaction = false;
let stageNoticeTimer = null;
let returnNotice = null;
let returnNoticeTimer = null;
let judgeStagePreview = null;
let runawayPreview = false;
let runawayPreviewDismissed = false;
let editTaskId = null;
let dueReminderTimer = null;
let goalCelebration = false;
const app = document.querySelector('#app');
const today = currentDateKey;
function syncDailyState() {
  const date = today();
  const previousGoal = state.dailyTaskGoal;
  let changed = false;
  if (!state.dailyProgress || state.dailyProgress.date !== date) {
    const legacyComplete = !state.dailyProgress && state.lastFed === date;
    if (state.dailyProgress?.date) {
      const previous = new Date(`${state.dailyProgress.date}T12:00:00`);
      const current = new Date(`${date}T12:00:00`);
      const gap = Math.round((current - previous) / 86400000);
      const previousComplete = Boolean(state.dailyProgress.growthAwarded) || Number(state.dailyProgress.feedCount) >= previousGoal;
      if (!previousComplete || gap > 1) state.streak = 0;
    }
    state.dailyProgress = {
      date,
      feedCount: legacyComplete ? state.dailyTaskGoal : 0,
      growthAwarded: legacyComplete,
    };
    changed = true;
  }
  const normalizedCount = Math.max(0, Number(state.dailyProgress.feedCount) || 0);
  const normalizedAwarded = Boolean(state.dailyProgress.growthAwarded);
  if (normalizedCount !== state.dailyProgress.feedCount || normalizedAwarded !== state.dailyProgress.growthAwarded) changed = true;
  state.dailyProgress.feedCount = normalizedCount;
  state.dailyProgress.growthAwarded = normalizedAwarded;
  return changed;
}
const dailyFeedCount = () => {
  syncDailyState();
  return state.dailyProgress.feedCount;
};
const isFed = () => isDailyFed(state.dailyProgress, state.dailyTaskGoal);
const save = () => {
  localStorage.setItem(KEY, JSON.stringify(state));
};
syncDailyState();
save();
const esc = (value = '') => {
  const node = document.createElement('div');
  node.textContent = value;
  return node.innerHTML;
};

function dueInfo(task, now = new Date()) {
  const dueDate = normalizeDateOnly(task.dueDate);
  if (!dueDate) return { kind: 'none', group: task.createdAt && localDateKey(task.createdAt) === today() ? 2 : 4, time: Infinity, label: '' };
  const due = parseDateOnly(dueDate);
  if (!due) return { kind: 'none', group: 4, time: Infinity, label: '' };
  const currentKey = localDateKey(now);
  if (dueDate < currentKey) return { kind: 'overdue', group: 0, time: due.getTime(), label: `Overdue · ${dueDateLabel(dueDate, currentKey)}` };
  if (dueDate === currentKey) return { kind: 'today', group: 1, time: due.getTime(), label: 'Due today' };
  return { kind: 'future', group: 3, time: due.getTime(), label: `Due ${dueDateLabel(dueDate, currentKey)}` };
}

function sortTasks(tasks) {
  return [...tasks].sort((a, b) => {
    if (a.done !== b.done) return a.done ? 1 : -1;
    const aDue = dueInfo(a);
    const bDue = dueInfo(b);
    if (aDue.group !== bDue.group) return aDue.group - bDue.group;
    if (aDue.time !== bDue.time) return aDue.time - bDue.time;
    return new Date(b.createdAt || 0) - new Date(a.createdAt || 0);
  });
}

function todayTasks() {
  return sortTasks(state.tasks.filter(task => !task.done && dueInfo(task).group <= 2));
}

function goalCopy(count = dailyFeedCount(), goal = state.dailyTaskGoal) {
  return `${Math.min(count, goal)} of ${goal} ${goal === 1 ? 'task' : 'tasks'}`;
}

function scheduleDueReminder() {
  clearTimeout(dueReminderTimer);
  if (!state.reminders || document.visibilityState === 'hidden') return;
  const next = state.tasks
    .filter(task => !task.done && task.dueDate && task.dueReminderShownFor !== task.dueDate)
    .map(task => {
      const date = parseDateOnly(task.dueDate);
      if (!date) return { task, time: NaN };
      date.setHours(9, 0, 0, 0);
      return { task, time: task.dueDate === today() ? Math.max(Date.now() + 800, date.getTime()) : date.getTime() };
    })
    .filter(entry => Number.isFinite(entry.time) && entry.time > Date.now())
    .sort((a, b) => a.time - b.time)[0];
  if (!next) return;
  dueReminderTimer = setTimeout(() => {
    next.task.dueReminderShownFor = next.task.dueDate;
    save();
    showToast(`“${next.task.title}” is due now.`);
    scheduleDueReminder();
  }, Math.min(next.time - Date.now(), 2147483647));
}

const assets = {
  food: '/assets/rewards/star-food.png',
  logo: '/assets/brand/logo.png',
  welcomeGroup: '/assets/brand/welcome-pets.png',
  footsteps: '/assets/brand/runaway-footsteps.png',
};

const companions = PET_CONFIG.map(pet => ({ ...pet, name: pet.displayName }));
const availableCompanions = companions;
const companionById = id => companions.find(companion => companion.id === normalizePetId(id)) || companions[0];
const activePetId = () => state.onboarded ? companionById(state.petType).id : companionById(onboardingPetId).id;
onboardingPetId = companionById(onboardingPetId).id;
state.petType = companionById(state.petType).id;

const growthThresholds = [0, 3, 6];
const growthLabels = ['Baby', 'Growing', 'Grown'];
const growthAsset = petStageAsset;
const eggSource = petEggAsset;
const eggCrackSource = petCrackAsset;
const imageCache = new Map();
function preloadSources(sources, priority = 'auto') {
  [...new Set(sources)].forEach(source => {
    if (imageCache.has(source)) return;
    const image = new Image();
    image.decoding = 'async';
    image.fetchPriority = priority;
    image.src = source;
    image.decode?.().catch(() => {});
    imageCache.set(source, image);
  });
}
function preloadPetAssets(petId) {
  preloadSources([eggSource(petId), ...[1, 2, 3].map(crack => eggCrackSource(petId, crack)), ...[0, 1, 2].flatMap(stage => ['idle', 'blink', 'hungry', 'happy', 'sleepy', 'jump'].map(mood => growthAsset(petId, stage, mood)))], 'high');
}
preloadSources([...companions.map(companion => eggSource(companion.id)), assets.food, assets.logo, assets.welcomeGroup, assets.footsteps], 'high');
preloadPetAssets(activePetId());

function eggArt(petId = onboardingPetId, size = 170, crack = 0) {
  const companion = companionById(petId);
  const source = crack ? eggCrackSource(companion.id, crack) : eggSource(companion.id);
  return `<div class="tendli-egg" data-egg-type="${companion.id}" style="--egg-size:${size}px" role="img" aria-label="${companion.displayName} egg"><img src="${source}" data-fallback-src="${eggSource(companion.id)}" alt="" loading="eager" decoding="async" draggable="false"></div>`;
}

function petArt(mood = 'idle', size = 160, petId = activePetId(), stage = state.growthStage) {
  const safeStage = Math.max(0, Math.min(2, Number.isFinite(stage) ? stage : 2));
  const moodLabels = { idle: 'calm', celebrate: 'celebrating', jump: 'jumping', sad: 'sad', hungry: 'hungry', happy: 'happy', sleepy: 'sleepy' };
  const label = `${esc(state.petName)} is ${moodLabels[mood] || 'happy'}`;
  const cosmetics = `${state.active.includes('cap') ? '<span class="mascot-cosmetic mascot-cap" aria-hidden="true">🧢</span>' : ''}${state.active.includes('scarf') ? '<span class="mascot-cosmetic mascot-scarf" aria-hidden="true">🧣</span>' : ''}`;
  if (mood !== 'idle') {
    const growthMood = mood === 'celebrate' ? 'happy' : mood === 'sad' ? 'hungry' : mood;
    const source = growthAsset(petId, safeStage, ['hungry', 'happy', 'sleepy', 'jump'].includes(growthMood) ? growthMood : 'happy');
    return `<div class="tendli-mascot mascot-${mood}" data-pet-type="${companionById(petId).id}" data-growth-stage="${safeStage}" style="--mascot-size:${size}px" role="img" aria-label="${label}"><img class="mascot-emotion" src="${source}" data-fallback-src="${growthAsset(petId, safeStage, 'idle')}" alt="" loading="eager" decoding="async" draggable="false">${cosmetics}</div>`;
  }
  return `<div class="tendli-mascot mascot-live" data-pet-type="${companionById(petId).id}" data-growth-stage="${safeStage}" style="--mascot-size:${size}px" role="img" aria-label="${label}"><img class="mascot-emotion" src="${growthAsset(petId, safeStage, 'idle')}" alt="" loading="eager" decoding="async" draggable="false">${cosmetics}</div>`;
}

function daysSinceFed() {
  const lastCareDate = state.lastFed || state.hatchedAt;
  if (!lastCareDate) return 0;
  const last = new Date(`${lastCareDate}T12:00:00`);
  const current = new Date(`${today()}T12:00:00`);
  return Math.max(0, Math.floor((current - last) / 86400000));
}

function syncRunawayState() {
  if (!state.onboarded || !state.hatched || !(state.lastFed || state.hatchedAt) || isFed() || daysSinceFed() < 2 || state.petAway) return;
  state.petAway = true;
  state.awayRecoveryCount = 0;
  state.runawayNoticeDismissed = false;
  save();
}

const petIsAway = () => Boolean(state.petAway || runawayPreview);

function petRoomMood() {
  if (feedFlight?.type === 'food') return 'celebrate';
  if (!isFed() && daysSinceFed() > 1) return 'sad';
  if (!isFed()) return 'hungry';
  const hour = new Date().getHours();
  if (hour >= 22 || hour < 6) return 'sleepy';
  return 'idle';
}

function scheduleMascotLife() {
  clearTimeout(mascotLifeTimer);
  clearTimeout(mascotFrameTimer);
}

function stabilizeImages() {
  document.querySelectorAll('img').forEach(image => {
    if (image.complete && image.naturalWidth) {
      image.classList.add('asset-ready');
      return;
    }
    image.addEventListener('load', () => image.classList.add('asset-ready'), { once: true });
    image.addEventListener('error', () => {
      const fallback = image.dataset.fallbackSrc;
      if (fallback && image.src !== new URL(fallback, location.href).href) {
        image.src = fallback;
        return;
      }
      if (image.dataset.retried) return;
      image.dataset.retried = 'true';
      const source = image.getAttribute('src');
      if (source) image.src = `${source}${source.includes('?') ? '&' : '?'}retry=1`;
    }, { once: true });
  });
}

const icons = {
  today: '<svg viewBox="0 0 24 24"><path d="M3 11 12 4l9 7"/><path d="M5 10v10h14V10M9 20v-6h6v6"/></svg>',
  tasks: '<svg viewBox="0 0 24 24"><path d="M9 6h11M9 12h11M9 18h11"/><path d="m3.5 6 1.2 1.2L7 4.8M3.5 12l1.2 1.2L7 10.8M3.5 18l1.2 1.2L7 16.8"/></svg>',
  pet: '<svg viewBox="0 0 24 24"><path d="M20.8 5.8c-1.8-1.8-4.7-1.7-6.5.1L12 8.2 9.7 5.9a4.6 4.6 0 0 0-6.5 6.5L12 21l8.8-8.6a4.6 4.6 0 0 0 0-6.6Z"/></svg>',
  profile: '<svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4.5 21c.7-4.3 3.2-6.5 7.5-6.5s6.8 2.2 7.5 6.5"/></svg>',
};

function statusBar() {
  return '<div class="status-bar"><span>9:41</span><div class="dynamic-island"></div><div class="phone-status"><i class="signal">▮▮▮</i><i class="wifi">◒</i><i class="battery"><b></b></i></div></div>';
}

function rewardFlight() {
  if (!feedFlight) return '';
  return `<div class="feed-flight reward-flight food" style="--sx:${feedFlight.sx}px;--sy:${feedFlight.sy}px;--dx:${feedFlight.dx}px;--dy:${feedFlight.dy}px;--mx:${feedFlight.mx}px;--my:${feedFlight.my}px"><div class="reward-trail"><i></i><i></i><i></i><i></i></div><img class="flight-reward" src="${assets.food}" alt=""><span class="reward-arrival">Yum!</span></div>`;
}

function bottomNav() {
  return `<nav class="bottom-nav"><button data-screen="today" class="${screen === 'today' ? 'active' : ''}">${icons.today}<span>Today</span></button><button data-screen="tasks" class="${screen === 'tasks' ? 'active' : ''}">${icons.tasks}<span>Tasks</span></button><button class="nav-add" data-add data-tutorial-target="add-task" aria-label="Add task">+</button><button data-screen="pet" data-tutorial-target="growth-nav" class="${screen === 'pet' ? 'active' : ''}">${icons.pet}<span>Growth</span></button><button data-screen="profile" class="${screen === 'profile' ? 'active' : ''}">${icons.profile}<span>Profile</span></button></nav>`;
}

function taskRow(task) {
  const due = dueInfo(task);
  const dueBadge = due.label ? `<span class="due-badge due-${due.kind}">${due.label}</span>` : '';
  return `<article class="task-row ${task.done ? 'done' : ''} due-state-${due.kind} ${task.id === freshId ? 'fresh' : ''} ${task.id === freshAddId ? 'new-task' : ''}" data-task="${task.id}"><button class="task-check" aria-label="${task.done ? 'Mark incomplete' : 'Complete task'}">${task.done ? '✓' : ''}</button><button class="task-body" data-edit-task="${task.id}" aria-label="Edit ${esc(task.title)}"><p>${esc(task.title)}</p>${task.description ? `<small>${esc(task.description)}</small>` : ''}${dueBadge}</button>${task.flash ? `<b class="task-reward">${task.flash}</b>` : ''}</article>`;
}

function petChoiceStage() {
  const companion = companionById(onboardingPetId);
  const collected = eggPickerOpen && isPetCollected(companion.id);
  const stateBadge = collected ? '<span class="pet-ready" aria-hidden="true">Collected</span>' : '';
  return `<div class="pet-choice-stage egg-choice-stage ${collected ? 'collected-egg' : ''}" data-pet-stage data-pet-id="${companion.id}" aria-live="polite"><div class="pet-choice-art">${eggArt(companion.id, 154)}${stateBadge}</div><strong>${companion.name} egg</strong><small>${collected ? 'Already grown and relaxing' : companion.note}</small></div>`;
}

function petChoiceDots() {
  return `<div class="pet-choice-dots" data-pet-dots aria-hidden="true">${companions.map(companion => `<i class="${companion.id === onboardingPetId ? 'active' : ''}"></i>`).join('')}</div>`;
}

function welcomeScreen() {
  return `<section class="onboarding welcome"><div class="logo"><img src="${assets.logo}" alt="" loading="eager" decoding="async"><span>Tendli</span></div><div class="welcome-center"><div class="welcome-illustration" role="img" aria-label="Five Tendli companions celebrating productivity"></div><div class="welcome-copy"><h1>Do one thing.<br>Grow one friend.</h1><p>Hatch a tiny companion and help them grow through your daily wins.</p></div></div><button class="primary" data-next>Choose an egg</button></section>`;
}

function nameScreen() {
  const companion = companionById(onboardingPetId);
  const startDisabled = !onboardingName.trim();
  return `<section class="onboarding name-screen choose-screen"><button class="back" data-back aria-label="Back">‹</button><h1>Choose your egg</h1><p>There is a tiny companion inside. Pick one and give them a name.</p><div class="egg-picker-center"><div class="pet-picker"><button class="pet-arrow previous" data-pet-previous aria-label="Previous egg"><svg viewBox="0 0 24 24"><path d="m14.5 6-6 6 6 6"/></svg></button>${petChoiceStage()}<button class="pet-arrow next" data-pet-next aria-label="Next egg"><svg viewBox="0 0 24 24"><path d="m9.5 6 6 6-6 6"/></svg></button></div>${petChoiceDots()}</div><label class="pet-name-field" for="pet-name"><span>Name the friend inside</span><input id="pet-name" maxlength="20" placeholder="Pet name" value="${esc(onboardingName)}"></label><button class="primary" data-start ${startDisabled ? 'disabled' : ''}>Continue with ${companion.name}</button></section>`;
}

function onboardingGoalScreen() {
  const goal = clampGoal(state.dailyTaskGoal);
  return `<section class="onboarding onboarding-goal"><button class="back" data-goal-back aria-label="Back">‹</button><div class="onboarding-goal-copy"><small>One last choice</small><h1>Set a daily goal</h1><p>How many tasks should you complete to care for ${esc(onboardingName || 'your pet')} each day?</p></div><article class="onboarding-goal-card"><output data-onboarding-goal-output for="onboarding-goal-slider">${goal} ${goal === 1 ? 'task' : 'tasks'}</output><input id="onboarding-goal-slider" data-onboarding-goal type="range" min="1" max="5" step="1" value="${goal}" style="--goal-progress:${((goal - 1) / 4) * 100}%" aria-label="Daily feeding goal" aria-valuetext="${goal} ${goal === 1 ? 'task' : 'tasks'}"><div class="goal-range-labels" aria-hidden="true"><span>1</span><span>5</span></div><small>You can change this later in Profile.</small></article><button class="primary" data-onboarding-complete>Start hatching</button></section>`;
}

function hatchScreen() {
  const companion = companionById(state.petType);
  const remaining = Math.max(0, 3 - hatchTaps);
  const hatchCopy = !remaining ? 'Your new friend is here!' : hatchTaps === 0 ? 'Make 3 deliberate swipes across the shell.' : `Make ${remaining} more deliberate ${remaining === 1 ? 'swipe' : 'swipes'} across the shell.`;
  return `<section class="hatch-screen"><div class="hatch-header"><span>${hatchPreviewOnly ? 'Judge preview' : 'A new beginning'}</span><h1>${esc(state.petName)} is ready</h1><p data-hatch-copy>${hatchCopy}</p></div><div class="hatch-stage"><button class="hatch-egg cracked-${hatchTaps}" data-hatch-egg aria-label="Swipe across the egg to hatch ${esc(state.petName)}">${eggArt(companion.id, 238, hatchTaps)}</button><div class="hatch-baby">${petArt('happy', 210, companion.id, 0)}<span>Welcome, ${esc(state.petName)}!</span></div><div class="hatch-sparkles"><i></i><i></i><i></i><i></i><i></i></div></div><div class="hatch-progress"><div data-hatch-dots>${[0,1,2].map(index => `<i class="${index < hatchTaps ? 'active' : ''}"></i>`).join('')}</div><strong data-hatch-status>${hatchTaps < 3 ? 'Swipe, pause, then swipe again' : 'Say hello!'}</strong><button class="primary hatch-continue" data-hatch-continue ${hatchRevealReady ? '' : 'hidden'}>Continue</button></div></section>`;
}

function todayScreen() {
  const fed = isFed();
  const away = petIsAway();
  const tasks = todayTasks();
  const open = tasks.length;
  const feeds = dailyFeedCount();
  const date = new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric' }).format(new Date());
  const mood = growthEvent || feedFlight?.type === 'food' ? 'celebrate' : (taskReaction ? 'jump' : (fed ? 'happy' : 'hungry'));
  const companionVisual = away ? `<div class="runaway-card-art"><img src="${assets.footsteps}" alt="A trail of small footsteps"></div>` : petArt(mood, 112);
  const status = away ? 'away' : fed ? 'happy' : 'hungry';
  const awayRemaining = Math.max(0, 2 - Number(state.awayRecoveryCount || 0));
  const message = away ? `Finish ${awayRemaining} ${awayRemaining === 1 ? 'task' : 'tasks'} to help ${esc(state.petName)} find the way home.` : fed ? 'Daily care is complete. Keep your momentum!' : `${state.dailyTaskGoal - feeds} ${state.dailyTaskGoal - feeds === 1 ? 'task' : 'tasks'} left to care for ${esc(state.petName)}.`;
  return `<section class="app-screen"><header class="page-header"><div><small>${date}</small><h1>One thing at a time.</h1></div><img class="header-logo" src="${assets.logo}" alt="Tendli" loading="eager" decoding="async"></header><div class="scroll-content"><article class="daily-card ${fed ? 'fed' : ''} ${away ? 'pet-away' : ''} ${growthEvent ? 'stage-grown' : ''} ${taskReaction ? 'task-cheer' : ''} ${goalCelebration ? 'goal-celebration' : ''}" data-tutorial-target="daily-progress">${fed && !away ? `<span class="care-complete ${feedFlight?.type === 'food' ? 'newly-fed' : ''}">✓ Daily care complete</span>` : ''}${growthEvent ? `<span class="growth-burst">New stage · ${growthLabels[growthEvent.to]}</span>` : ''}<div class="compact-pet ${feedFlight?.type === 'food' ? 'feeding' : ''}">${companionVisual}</div><div class="daily-copy"><small>${esc(state.petName)} · ${growthLabels[state.growthStage]}</small><h2>${esc(state.petName)} is ${status}</h2><p>${message}</p><div class="meal-progress" aria-label="${goalCopy()}"><i style="width:${Math.min(100, Math.round((feeds / state.dailyTaskGoal) * 100))}%"></i></div><span class="meal-count">${goalCopy()} · ${state.streak}-day streak</span></div></article><div class="list-heading"><strong>Today</strong><span>${open} ${open === 1 ? 'task' : 'tasks'} remaining</span></div><div class="task-list">${tasks.length ? tasks.map(taskRow).join('') : '<div class="empty-state">Nothing urgent. Add one small task when you are ready.</div>'}</div></div></section>${bottomNav()}`;
}

function tasksScreen() {
  const tasks = sortTasks(state.tasks.filter(t => taskFilter === 'open' ? (!t.done || t.id === departingId) : (t.done && t.id !== departingId)));
  const completedCount = state.tasks.filter(t => t.done).length;
  return `<section class="app-screen"><div class="tasks-header"><div class="tasks-title-row"><h1>All tasks</h1><div class="tasks-title-actions">${taskFilter === 'done' && completedCount ? '<button class="clear-completed" data-clear-completed>Clear completed</button>' : ''}</div></div><div class="segments"><button data-filter="open" class="${taskFilter === 'open' ? 'active' : ''}">Open</button><button data-filter="done" class="${taskFilter === 'done' ? 'active' : ''}">Completed${completedCount ? `<span>${completedCount}</span>` : ''}</button></div></div><div class="scroll-content tasks-content"><div class="task-list">${tasks.length ? tasks.map(taskRow).join('') : `<div class="empty-state">${taskFilter === 'open' ? 'No open tasks. Great job!' : 'No completed tasks yet.'}</div>`}</div></div></section>${bottomNav()}`;
}

function isPetCollected(petId) {
  return state.completedPets.some(entry => (typeof entry === 'string' ? entry : entry.petType) === petId);
}

function collectCurrentPet() {
  if (isPetCollected(state.petType)) return;
  state.completedPets.push({ petType: state.petType, name: state.petName, completedAt: today() });
}

function switchActivePet(petId) {
  const companion = companionById(petId);
  if (state.petType === companion.id) return false;
  const collectedEntry = state.completedPets.find(entry => (typeof entry === 'string' ? entry : entry.petType) === companion.id);
  state.petType = companion.id;
  state.petName = collectedEntry && typeof collectedEntry !== 'string' ? collectedEntry.name : companion.name;
  preloadPetAssets(companion.id);
  judgeStagePreview = null;
  save();
  return true;
}

function awardGrowthPoint(amount = 1) {
  if (!state.hatched || state.growthStage >= 2) return false;
  judgeStagePreview = null;
  const before = state.growthStage;
  state.growthPoints = Math.min(growthThresholds[2], Math.max(0, state.growthPoints) + amount);
  state.growthStage = state.growthPoints >= growthThresholds[2] ? 2 : state.growthPoints >= growthThresholds[1] ? 1 : 0;
  if (state.growthStage > before) {
    growthEvent = { from: before, to: state.growthStage };
    stageNotice = { from: before, to: state.growthStage, petType: state.petType, petName: state.petName };
    if (state.growthStage === 2) collectCurrentPet();
    return true;
  }
  return false;
}

function collectionCard(companion) {
  const entry = state.completedPets.find(item => (typeof item === 'string' ? item : item.petType) === companion.id);
  const switchButton = state.judgePetSwitching ? `<button class="collection-switch ${state.petType === companion.id ? 'active' : ''}" data-judge-pet-switch="${companion.id}" ${state.petType === companion.id ? 'disabled' : ''}>${state.petType === companion.id ? 'Active' : 'Switch'}</button>` : '';
  if (!entry) return `<article class="collection-card undiscovered">${eggArt(companion.id, 60)}<div><strong>${companion.name}</strong><small>Not grown yet</small></div>${switchButton}</article>`;
  const collectedName = typeof entry === 'string' ? companion.name : entry.name;
  return `<article class="collection-card collected">${petArt('idle', 68, companion.id, 2)}<div><strong>${esc(collectedName)}</strong><small>Grown · Chilling</small></div>${switchButton || '<span>✓</span>'}</article>`;
}

function petScreen() {
  const displayStage = judgeStagePreview ?? state.growthStage;
  const displayPetId = state.petType;
  const displayPetName = state.petName;
  const complete = state.growthStage >= 2;
  const nextTarget = state.growthStage === 0 ? growthThresholds[1] : growthThresholds[2];
  const remaining = Math.max(0, nextTarget - state.growthPoints);
  const progress = Math.min(100, Math.round((state.growthPoints / growthThresholds[2]) * 100));
  const growthHeadline = displayStage === 0 ? `${esc(displayPetName)} is a baby` : displayStage === 1 ? `${esc(displayPetName)} is growing` : `${esc(displayPetName)} is all grown up!`;
  const judgeControls = state.judgeStageControls ? `<div class="stage-preview"><small>Judge stage preview</small><div>${growthLabels.map((label, index) => `<button data-preview-stage="${index}" class="${displayStage === index ? 'active' : ''}">${label}</button>`).join('')}</div></div>` : '';
  return `<section class="app-screen growth-page"><header class="growth-header"><div><small>Growth</small><h1>${esc(displayPetName)}'s journey</h1></div><img class="header-logo" src="${assets.logo}" alt="Tendli" loading="eager" decoding="async"></header><div class="growth-scroll"><article class="growth-hero ${complete ? 'complete' : ''}" data-tutorial-target="growth-hero"><span class="growth-stage-badge">${growthLabels[displayStage]}${judgeStagePreview !== null ? ' · Preview' : ''}</span><div class="growth-pet">${petArt('idle', 158, displayPetId, displayStage)}</div><h2>${growthHeadline}</h2><p>${complete ? 'They are safely added to your collection and ready to relax.' : `${remaining} more ${remaining === 1 ? 'Growth Day' : 'Growth Days'} until the next stage.`}</p><div class="growth-track"><i style="width:${progress}%"></i></div><small>${state.growthPoints} / ${growthThresholds[2]} Growth Days</small>${complete ? (state.completedPets.length < availableCompanions.length ? '<button class="new-egg-button" data-new-egg>Choose another egg</button>' : '<span class="collection-complete">✦ All available friends are grown</span>') : ''}${judgeControls}</article><section class="collection-section"><div class="collection-heading"><div><small>Collection</small><h2>Your grown friends</h2></div><strong>${state.completedPets.length}/${availableCompanions.length}</strong></div><div class="collection-grid">${companions.map(collectionCard).join('')}</div></section></div></section>${bottomNav()}`;
}

function profileScreen() {
  const done = state.tasks.filter(t => t.done).length;
  const goalValue = state.dailyTaskGoal;
  return `<section class="app-screen"><div class="profile-scroll"><h1>Profile</h1><article class="profile-pet">${petArt('idle', 72)}<div><div class="profile-name"><strong>${esc(state.petName)}</strong><button data-edit-name aria-label="Rename pet">✎</button></div><small>${growthLabels[state.growthStage]} · ${petIsAway() ? 'Away · Complete two tasks' : isFed() ? 'Cared for today ✦' : `${goalCopy()} today`}</small></div></article><div class="profile-stats"><div><span>🔥</span><strong>${state.streak}</strong><small>Day streak</small></div><div><span>✓</span><strong>${done}</strong><small>Tasks done</small></div><div><span>♡</span><strong>${state.completedPets.length}</strong><small>Friends grown</small></div></div><article class="settings"><h3>Settings</h3><section class="productivity-setting"><div class="productivity-heading"><p><strong>Daily feeding goal</strong><small>Tasks needed to feed your pet each day</small></p><output data-goal-output for="daily-goal-slider">${goalValue} ${goalValue === 1 ? 'task' : 'tasks'}</output></div><input id="daily-goal-slider" data-daily-goal type="range" min="1" max="5" step="1" value="${goalValue}" style="--goal-progress:${((goalValue - 1) / 4) * 100}%" aria-label="Daily feeding goal" aria-valuetext="${goalValue} ${goalValue === 1 ? 'task' : 'tasks'}"><div class="goal-range-labels" aria-hidden="true"><span>1</span><span>5</span></div></section><div><p><strong>In-app due reminders</strong><small>Get nudged while Tendli is open</small></p><button class="switch ${state.reminders ? 'on' : ''}" data-reminders aria-label="In-app due reminders"><i></i></button></div><div><p><strong>Larger text</strong><small>Make labels and instructions easier to read</small></p><button class="switch ${state.largeText ? 'on' : ''}" data-large-text aria-label="Larger text"><i></i></button></div><div><p><strong>Reduced motion</strong><small>Use calmer transitions and celebrations</small></p><button class="switch ${state.reducedMotion ? 'on' : ''}" data-reduced-motion aria-label="Reduced motion"><i></i></button></div><div><p><strong>App walkthrough</strong><small>Review the three core steps</small></p><button class="settings-action" data-tutorial-replay>Replay</button></div><div><p><strong>Judging settings</strong><small>Preview lifecycle features quickly</small></p><button class="settings-action judge-action" data-judging-settings>Open</button></div><div><p><strong>App version</strong><small>2.0.0</small></p><span>—</span></div></article>${resetOpen ? '<article class="reset-confirm"><strong>Reset everything?</strong><div><button data-cancel-reset>Cancel</button><button data-confirm-reset>Yes, reset</button></div></article>' : '<button class="reset-button" data-reset>Reset demo</button>'}</div></section>${bottomNav()}`;
}

function dueDatePicker(value = null) {
  const selected = normalizeDateOnly(value);
  return `<label class="task-field task-due-field"><span>Due date <small>Optional</small></span><details class="due-picker" data-due-picker data-tutorial-target="due-date"><summary><span data-due-label>${dueDateLabel(selected, today())}</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 9 5 5 5-5"/></svg></summary><div class="due-menu" role="listbox" aria-label="Choose a due date"><button type="button" data-due-choice="none">No due date</button><button type="button" data-due-choice="today">Today</button><button type="button" data-due-choice="tomorrow">Tomorrow</button><button type="button" data-due-choice="next-week">Next week</button><button type="button" data-due-choice="custom">Custom date</button><div class="custom-date-row" data-custom-date-row hidden><input type="date" data-custom-date value="${selected || today()}" aria-label="Custom due date"><button type="button" data-custom-date-confirm>Use date</button></div></div><input type="hidden" name="dueDate" value="${selected || ''}"></details></label>`;
}

function addSheet() {
  return `<div class="sheet-overlay"><form class="add-sheet" id="task-form"><div class="sheet-handle"></div><div class="sheet-title"><h2>Add one small thing</h2><button type="button" data-close aria-label="Close">×</button></div><div class="task-fields"><label class="task-field"><span>Task name</span><input name="title" id="task-title" maxlength="70" placeholder="What will you do?" required></label><label class="task-field"><span>Description <small>Optional</small></span><textarea name="description" maxlength="140" placeholder="Add a short note" rows="2"></textarea></label>${dueDatePicker()}</div><div class="sheet-actions"><button type="button" data-close>Cancel</button><button class="add-submit">Add task</button></div></form></div>`;
}

function editTaskSheet() {
  const task = state.tasks.find(item => item.id === editTaskId);
  if (!task) return '';
  return `<div class="sheet-overlay"><form class="add-sheet" id="edit-task-form"><div class="sheet-handle"></div><div class="sheet-title"><h2>Edit task</h2><button type="button" data-close aria-label="Close">×</button></div><label class="task-field"><span>Task name</span><input name="title" id="edit-task-title" maxlength="70" value="${esc(task.title)}" required></label><label class="task-field"><span>Description <small>Optional</small></span><textarea name="description" maxlength="140" rows="2">${esc(task.description || '')}</textarea></label>${dueDatePicker(task.dueDate)}<div class="edit-task-actions"><button type="button" class="delete-task" data-delete-task="${task.id}">Delete</button><div><button type="button" data-close>Cancel</button><button class="add-submit">Save</button></div></div></form></div>`;
}

function renameSheet() {
  return `<div class="sheet-overlay"><form class="add-sheet rename-sheet" id="rename-form"><div class="sheet-handle"></div><div class="sheet-title"><h2>Rename your pet</h2><button type="button" data-close>×</button></div><input name="name" id="rename-input" maxlength="20" value="${esc(state.petName)}" required><div class="sheet-actions"><button type="button" data-close>Cancel</button><button class="add-submit">Save name</button></div></form></div>`;
}

function judgingSheet() {
  return `<div class="sheet-overlay"><section class="add-sheet judging-sheet"><div class="sheet-handle"></div><div class="sheet-title"><div><small>Demo tools</small><h2>Judging settings</h2></div><button type="button" data-close aria-label="Close">×</button></div><p class="judging-intro">Preview the lifecycle without changing the normal care rules.</p><div class="judging-options"><div class="judge-option"><p><strong>Accelerated growth</strong><small>Every newly completed task adds one Growth Day. This differs from normal daily-goal growth.</small></p><button class="switch ${state.judgeGrowthEveryTask ? 'on' : ''}" data-judge-fast aria-label="Accelerated growth"><i></i></button></div><div class="judge-option"><p><strong>Stage preview</strong><small>Compare Baby, Growing, and Grown on the Growth screen.</small></p><button class="switch ${state.judgeStageControls ? 'on' : ''}" data-judge-stages aria-label="Stage preview"><i></i></button></div><div class="judge-option"><p><strong>Pet switching</strong><small>Show simple Switch buttons beside every pet on Growth.</small></p><button class="switch ${state.judgePetSwitching ? 'on' : ''}" data-judge-pet-switching aria-label="Pet switching"><i></i></button></div></div><div class="judge-previews"><button class="preview-hatch-button" data-preview-hatch>Replay hatch animation</button><button class="preview-runaway-button" data-preview-runaway>Test runaway and return</button></div><small class="judge-note">These settings stay only in this browser.</small></section></div>`;
}

function eggPickerSheet() {
  const companion = companionById(onboardingPetId);
  const collected = isPetCollected(companion.id);
  const disabled = collected || !onboardingName.trim();
  const buttonCopy = collected ? 'Already in your collection' : `Hatch ${companion.name}`;
  return `<div class="sheet-overlay"><section class="add-sheet new-egg-sheet"><div class="sheet-handle"></div><div class="sheet-title"><div><small>Continue your collection</small><h2>Choose another egg</h2></div><button type="button" data-close>×</button></div><div class="mini-egg-picker"><button class="pet-arrow previous" data-pet-previous aria-label="Previous egg"><svg viewBox="0 0 24 24"><path d="m14.5 6-6 6 6 6"/></svg></button>${petChoiceStage()}<button class="pet-arrow next" data-pet-next aria-label="Next egg"><svg viewBox="0 0 24 24"><path d="m9.5 6 6 6-6 6"/></svg></button></div>${petChoiceDots()}<label class="pet-name-field" for="new-pet-name"><span>Name the friend inside</span><input id="new-pet-name" maxlength="20" placeholder="Pet name" value="${esc(onboardingName)}"></label><button class="primary" data-egg-confirm ${disabled ? 'disabled' : ''}>${buttonCopy}</button></section></div>`;
}

function clearCompletedSheet() {
  const count = state.tasks.filter(task => task.done).length;
  return `<div class="sheet-overlay"><section class="add-sheet clear-sheet"><div class="sheet-handle"></div><div class="clear-icon">✓</div><h2>Clear completed tasks?</h2><p>This removes ${count} finished ${count === 1 ? 'task' : 'tasks'} from your lists. Pet progress stays safe.</p><div class="sheet-actions"><button type="button" data-close>Cancel</button><button class="danger-action" data-confirm-clear>Clear tasks</button></div></section></div>`;
}

function tutorialOverlay() {
  return `<div class="tutorial-overlay simple-tutorial"><article class="tutorial-callout"><div class="tutorial-top"><span>How Tendli works</span><button data-tutorial-skip aria-label="Close walkthrough">Skip</button></div><h2>One goal. One happy friend.</h2><ol><li><b>1</b><span>Tap <strong>+</strong> to create one useful task.</span></li><li><b>2</b><span>Complete ${state.dailyTaskGoal} ${state.dailyTaskGoal === 1 ? 'task' : 'tasks'} to reach today’s goal.</span></li><li><b>3</b><span>Your final required task feeds ${esc(state.petName)} and makes them happy.</span></li></ol><button class="primary" data-tutorial-skip>Got it</button></article></div>`;
}

function stageNoticeOverlay() {
  if (!stageNotice) return '';
  const finished = stageNotice.to === 2;
  const headline = finished ? `${esc(stageNotice.petName)} is all grown up!` : `${esc(stageNotice.petName)} is growing!`;
  return `<div class="stage-notice-overlay"><article class="stage-notice"><small>${finished ? 'Journey complete' : 'New growth stage'}</small><div class="stage-notice-art">${petArt('happy', 126, stageNotice.petType, stageNotice.to)}</div><h2>${headline}</h2><p>${finished ? 'Your grown friend is now relaxing in the collection.' : 'Three Growth Days made this possible. Keep the rhythm going.'}</p><button class="primary" data-stage-notice-close>Continue</button></article></div>`;
}

function taskReactionBubble() {
  return taskReaction ? `<div class="task-pet-reaction"><span class="reaction-pet">${petArt('jump', 54)}</span><span>Nice work!</span></div>` : '';
}

function returnNoticeBubble() {
  if (!returnNotice) return '';
  return `<div class="return-notice" role="status" aria-live="assertive"><div class="return-notice-pet">${petArt('happy', 68, returnNotice.petType, returnNotice.stage)}</div><div><small>Back home</small><strong>${esc(returnNotice.petName)} has returned!</strong></div></div>`;
}

function runawayOverlay() {
  const dismissed = runawayPreview ? runawayPreviewDismissed : state.runawayNoticeDismissed;
  if (!petIsAway() || dismissed) return '';
  const remaining = Math.max(0, 2 - Number(state.awayRecoveryCount || 0));
  return `<div class="runaway-overlay"><article class="runaway-card"><small>Two days without care</small><div class="runaway-trail"><img src="${assets.footsteps}" alt="A trail of small footsteps"></div><h2>${esc(state.petName)} ran away</h2><p>Complete ${remaining} ${remaining === 1 ? 'task' : 'tasks'} and ${esc(state.petName)} will find the way home. Progress is saved if you reload.</p><button class="primary" data-runaway-continue>Start finding ${esc(state.petName)}</button></article></div>`;
}

let renameOpen = false;
function render() {
  if (syncDailyState()) save();
  syncRunawayState();
  const page = screen === 'hatch' ? hatchScreen() : !state.onboarded ? (screen === 'name' ? nameScreen() : screen === 'goal' ? onboardingGoalScreen() : welcomeScreen()) : screen === 'tasks' ? tasksScreen() : screen === 'pet' ? petScreen() : screen === 'profile' ? profileScreen() : todayScreen();
  app.innerHTML = statusBar() + `<div class="screen-content">${rewardFlight()}${page}</div><div class="home-indicator"></div>` + taskReactionBubble() + returnNoticeBubble() + (sheetOpen ? addSheet() : '') + (editTaskId ? editTaskSheet() : '') + (renameOpen ? renameSheet() : '') + (clearCompletedOpen ? clearCompletedSheet() : '') + (judgingOpen ? judgingSheet() : '') + (eggPickerOpen ? eggPickerSheet() : '') + (tutorialOpen ? tutorialOverlay() : '') + stageNoticeOverlay() + runawayOverlay() + (toast ? `<div class="toast">${toast}</div>` : '');
  app.classList.toggle('large-text', Boolean(state.largeText));
  app.classList.toggle('reduced-motion', Boolean(state.reducedMotion));
  if (departingId) document.querySelector(`[data-task="${departingId}"]`)?.classList.add('departing');
  bind();
  scheduleMascotLife();
  requestAnimationFrame(() => {
    stabilizeImages();
  });
  scheduleDueReminder();
}

function finishCompletionMotion() {
  clearTimeout(completionTimer);
  clearTimeout(departureTimer);
  const hadRewardFlight = Boolean(feedFlight);
  const hadGrowthEvent = Boolean(growthEvent);
  const hadTaskReaction = taskReaction;
  const completedId = freshId;
  const task = state.tasks.find(item => item.id === completedId);
  if (task) task.flash = '';
  freshId = null;
  departingId = null;
  feedFlight = null;
  growthEvent = null;
  taskReaction = false;
  goalCelebration = false;
  if (task) save();
  document.querySelector(`[data-task="${completedId}"]`)?.classList.remove('fresh', 'departing');
  document.querySelector('.feed-flight')?.remove();
  document.querySelector('.compact-pet')?.classList.remove('feeding');
  document.querySelector('.care-complete')?.classList.remove('newly-fed');
  document.querySelectorAll('.task-reward').forEach(reward => reward.remove());
  document.querySelector('.growth-burst')?.remove();
  document.querySelector('.task-pet-reaction')?.remove();
  if ((hadRewardFlight || hadGrowthEvent || hadTaskReaction) && !stageNotice) render();
}

function navigate(nextScreen) {
  if (screen === nextScreen) return;
  const order = ['welcome', 'name', 'goal', 'hatch', 'today', 'tasks', 'pet', 'profile'];
  const direction = order.indexOf(nextScreen) < order.indexOf(screen) ? 'back' : 'forward';
  clearTimeout(navMotionTimer);
  finishCompletionMotion();
  screen = nextScreen;
  render();
  const content = document.querySelector('.screen-content');
  content?.classList.add(`page-enter-${direction}`);
  navMotionTimer = setTimeout(() => content?.classList.remove(`page-enter-${direction}`), 420);
}

function syncPetChoiceControls() {
  const companion = companionById(onboardingPetId);
  const start = document.querySelector('[data-start]');
  if (start) {
    start.disabled = !onboardingName.trim();
    start.textContent = `Continue with ${companion.name}`;
  }
  const eggConfirm = document.querySelector('[data-egg-confirm]');
  if (eggConfirm) {
    const collected = isPetCollected(companion.id);
    eggConfirm.disabled = collected || !onboardingName.trim();
    eggConfirm.textContent = collected ? 'Already in your collection' : `Hatch ${companion.name}`;
  }
}

function switchOnboardingPet(direction) {
  if (petSwitching) return;
  const currentStage = document.querySelector('[data-pet-stage]');
  if (!currentStage) return;
  petSwitching = true;
  currentStage.classList.add(direction > 0 ? 'pet-choice-out-left' : 'pet-choice-out-right');
  setTimeout(() => {
    if (!document.querySelector('[data-pet-stage]')) { petSwitching = false; return; }
    const currentIndex = companions.findIndex(companion => companion.id === onboardingPetId);
    const nextIndex = (currentIndex + direction + companions.length) % companions.length;
    onboardingPetId = companions[nextIndex].id;
    preloadPetAssets(onboardingPetId);
    document.querySelector('[data-pet-stage]').outerHTML = petChoiceStage();
    document.querySelector('[data-pet-dots]').outerHTML = petChoiceDots();
    const nextStage = document.querySelector('[data-pet-stage]');
    nextStage?.classList.add(direction > 0 ? 'pet-choice-in-right' : 'pet-choice-in-left');
    syncPetChoiceControls();
    scheduleMascotLife();
    setTimeout(() => {
      nextStage?.classList.remove('pet-choice-in-right', 'pet-choice-in-left');
      petSwitching = false;
    }, 320);
  }, 150);
}

function closeMenu() {
  const overlay = document.querySelector('.sheet-overlay');
  if (!overlay) { sheetOpen = false; editTaskId = null; renameOpen = false; clearCompletedOpen = false; judgingOpen = false; eggPickerOpen = false; render(); return; }
  overlay.classList.add('closing');
  setTimeout(() => { sheetOpen = false; editTaskId = null; renameOpen = false; clearCompletedOpen = false; judgingOpen = false; eggPickerOpen = false; overlay.remove(); render(); }, 210);
}

function resetHatchProgress() {
  clearTimeout(hatchRevealTimer);
  hatchTaps = 0;
  hatchPointerX = null;
  hatchSwipeArmed = false;
  hatchCooldownUntil = 0;
  hatchRevealReady = false;
}

function completeHatch() {
  const wasPreview = hatchPreviewOnly;
  if (!wasPreview) {
    state.hatched = true;
    state.hatchedAt = today();
    state.growthStage = 0;
    state.growthPoints = 0;
    state.dailyProgress = { date: today(), feedCount: 0, growthAwarded: false };
    save();
  }
  resetHatchProgress();
  hatchPreviewOnly = false;
  screen = wasPreview ? 'pet' : 'today';
  if (!wasPreview && !state.tutorialSeen) {
    tutorialOpen = true;
  }
  render();
}

function tapHatchEgg() {
  if (hatchTaps >= 3 || Date.now() < hatchCooldownUntil) return;
  lastHatchAdvance = Date.now();
  hatchCooldownUntil = lastHatchAdvance + 480;
  hatchSwipeArmed = false;
  hatchTaps += 1;
  const egg = document.querySelector('[data-hatch-egg]');
  const companion = companionById(state.petType);
  egg?.classList.remove('egg-hit');
  void egg?.offsetWidth;
  egg?.classList.add('egg-hit', `cracked-${hatchTaps}`);
  const eggImage = egg?.querySelector('.tendli-egg img');
  if (eggImage) eggImage.src = eggCrackSource(companion.id, hatchTaps);
  const remaining = 3 - hatchTaps;
  const copy = document.querySelector('[data-hatch-copy]');
  const status = document.querySelector('[data-hatch-status]');
  const dots = document.querySelector('[data-hatch-dots]');
  if (copy) copy.textContent = remaining ? `Make ${remaining} more deliberate ${remaining === 1 ? 'swipe' : 'swipes'} across the shell.` : 'Your new friend is here!';
  if (status) status.textContent = remaining ? 'Pause, then swipe again' : 'Say hello!';
  if (dots) dots.innerHTML = [0, 1, 2].map(index => `<i class="${index < hatchTaps ? 'active' : ''}"></i>`).join('');
  if (remaining) {
    setTimeout(() => egg?.classList.remove('egg-hit'), 280);
    return;
  }
  setTimeout(() => {
    egg?.classList.add('opening');
    document.querySelector('.hatch-stage')?.classList.add('revealing');
  }, 210);
  hatchRevealTimer = setTimeout(() => {
    hatchRevealReady = true;
    document.querySelector('[data-hatch-continue]')?.removeAttribute('hidden');
    document.querySelector('[data-hatch-dots]')?.setAttribute('hidden', '');
  }, 1120);
}

function closeTutorial() {
  const overlay = document.querySelector('.tutorial-overlay');
  overlay?.classList.add('closing');
  state.tutorialSeen = true;
  save();
  setTimeout(() => { tutorialOpen = false; overlay?.remove(); render(); }, 180);
}

function showToast(message) {
  clearTimeout(toastTimer);
  toast = message;
  render();
  toastTimer = setTimeout(() => { toast = ''; document.querySelector('.toast')?.remove(); }, 2200);
}

function closeStageNotice() {
  clearTimeout(stageNoticeTimer);
  stageNoticeTimer = null;
  const overlay = document.querySelector('.stage-notice-overlay');
  overlay?.classList.add('closing');
  setTimeout(() => {
    stageNotice = null;
    overlay?.remove();
    render();
  }, 220);
}

function scheduleStageNotice() {
  if (stageNoticeTimer) return;
  stageNoticeTimer = setTimeout(closeStageNotice, 4200);
}

function closeReturnNotice() {
  clearTimeout(returnNoticeTimer);
  returnNoticeTimer = null;
  const notice = document.querySelector('.return-notice');
  notice?.classList.add('closing');
  setTimeout(() => {
    returnNotice = null;
    notice?.remove();
    render();
  }, 180);
}

function scheduleReturnNotice() {
  clearTimeout(returnNoticeTimer);
  returnNoticeTimer = setTimeout(closeReturnNotice, 2600);
}

function bindDuePickers() {
  document.querySelectorAll('[data-due-picker]').forEach(picker => {
    const hidden = picker.querySelector('input[name="dueDate"]');
    const label = picker.querySelector('[data-due-label]');
    const customRow = picker.querySelector('[data-custom-date-row]');
    const customInput = picker.querySelector('[data-custom-date]');
    const commit = (value, close = true) => {
      const normalized = normalizeDateOnly(value);
      hidden.value = normalized || '';
      label.textContent = dueDateLabel(normalized, today());
      customRow.hidden = true;
      if (close) picker.open = false;
    };
    picker.querySelectorAll('[data-due-choice]').forEach(button => button.addEventListener('click', () => {
      const choice = button.dataset.dueChoice;
      if (choice === 'custom') {
        customRow.hidden = false;
        customInput.focus();
        return;
      }
      const value = choice === 'today' ? today() : choice === 'tomorrow' ? addLocalDays(today(), 1) : choice === 'next-week' ? addLocalDays(today(), 7) : null;
      commit(value);
    }));
    picker.querySelector('[data-custom-date-confirm]')?.addEventListener('click', () => {
      if (customInput.value) commit(customInput.value);
    });
    customInput?.addEventListener('keydown', event => {
      if (event.key === 'Enter') {
        event.preventDefault();
        if (customInput.value) commit(customInput.value);
      }
    });
  });
}

function finishOnboarding() {
  const companion = companionById(onboardingPetId);
  state.petName = onboardingName.trim();
  state.petType = companion.id;
  state.onboarded = true;
  state.hatched = false;
  state.growthStage = 0;
  state.growthPoints = 0;
  state.dailyTaskGoal = clampGoal(state.dailyTaskGoal);
  state.pendingDailyTaskGoal = null;
  state.dailyTaskGoalEffectiveDate = null;
  state.dailyProgress = { date: today(), feedCount: 0, growthAwarded: false };
  state.lastFed = null;
  state.hatchedAt = null;
  state.petAway = false;
  state.awayRecoveryCount = 0;
  state.runawayNoticeDismissed = false;
  tutorialOpen = false;
  resetHatchProgress();
  save();
  navigate('hatch');
}

function applyDailyGoal(value) {
  syncDailyState();
  const wasFed = isFed();
  state.dailyTaskGoal = clampGoal(value);
  state.pendingDailyTaskGoal = null;
  state.dailyTaskGoalEffectiveDate = null;
  let didGrow = false;
  if (!wasFed && state.dailyProgress.feedCount >= state.dailyTaskGoal && !state.dailyProgress.growthAwarded) {
    state.dailyProgress.growthAwarded = true;
    state.lastFed = today();
    state.streak += 1;
    goalCelebration = true;
    didGrow = awardGrowthPoint();
  }
  save();
  render();
  if (didGrow) scheduleStageNotice();
}

function bind() {
  bindDuePickers();
  document.querySelectorAll('[data-screen]').forEach(button => button.onclick = () => navigate(button.dataset.screen));
  document.querySelectorAll('[data-add]').forEach(button => button.onclick = () => { sheetOpen = true; render(); setTimeout(() => document.querySelector('#task-title')?.focus(), 40); });
  document.querySelectorAll('[data-close]').forEach(button => button.onclick = closeMenu);
  document.querySelector('[data-next]')?.addEventListener('click', () => navigate('name'));
  document.querySelector('[data-back]')?.addEventListener('click', () => navigate('welcome'));
  document.querySelector('[data-goal-back]')?.addEventListener('click', () => navigate('name'));
  document.querySelector('[data-pet-previous]')?.addEventListener('click', () => switchOnboardingPet(-1));
  document.querySelector('[data-pet-next]')?.addEventListener('click', () => switchOnboardingPet(1));
  const nameInput = document.querySelector('#pet-name');
  if (nameInput) nameInput.oninput = () => { onboardingName = nameInput.value; syncPetChoiceControls(); };
  document.querySelector('[data-start]')?.addEventListener('click', () => {
    if (!nameInput?.value.trim()) return;
    onboardingName = nameInput.value.trim();
    navigate('goal');
  });
  const onboardingGoal = document.querySelector('[data-onboarding-goal]');
  if (onboardingGoal) {
    const showOnboardingGoal = () => {
      const goal = clampGoal(onboardingGoal.value);
      const copy = `${goal} ${goal === 1 ? 'task' : 'tasks'}`;
      state.dailyTaskGoal = goal;
      document.querySelector('[data-onboarding-goal-output]').textContent = copy;
      onboardingGoal.style.setProperty('--goal-progress', `${((goal - 1) / 4) * 100}%`);
      onboardingGoal.setAttribute('aria-valuetext', copy);
    };
    onboardingGoal.addEventListener('input', showOnboardingGoal);
  }
  document.querySelector('[data-onboarding-complete]')?.addEventListener('click', finishOnboarding);
  const hatchEgg = document.querySelector('[data-hatch-egg]');
  if (hatchEgg) {
    const armHatchSwipe = event => {
      if (hatchTaps >= 3 || Date.now() < hatchCooldownUntil) return;
      hatchPointerX = event.clientX;
      hatchSwipeArmed = true;
    };
    hatchEgg.addEventListener('pointerenter', armHatchSwipe);
    hatchEgg.addEventListener('pointerdown', event => {
      armHatchSwipe(event);
      hatchEgg.setPointerCapture?.(event.pointerId);
    });
    hatchEgg.addEventListener('pointermove', event => {
      if (!hatchSwipeArmed || hatchPointerX === null || Date.now() < hatchCooldownUntil) return;
      if (Math.abs(event.clientX - hatchPointerX) < 52) return;
      tapHatchEgg();
    });
    hatchEgg.addEventListener('pointerup', () => { hatchPointerX = null; hatchSwipeArmed = false; });
    hatchEgg.addEventListener('pointerleave', () => { hatchPointerX = null; hatchSwipeArmed = false; });
    hatchEgg.addEventListener('click', () => {
      if (Date.now() >= hatchCooldownUntil) tapHatchEgg();
    });
  }
  document.querySelector('[data-hatch-continue]')?.addEventListener('click', () => {
    if (hatchRevealReady) completeHatch();
  });
  document.querySelector('#task-form')?.addEventListener('submit', event => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const title = String(data.get('title') || '').trim();
    if (!title) { form.elements.title.focus(); return; }
    const description = String(data.get('description') || '').trim();
    const dueDate = normalizeDateOnly(data.get('dueDate'));
    const taskInputs = [{ title, description }];
    const createdAt = new Date().toISOString();
    const newTasks = taskInputs.map(input => ({ id: crypto.randomUUID(), title: input.title, description: input.description, dueDate, createdAt, completedAt: null, done: false, rewarded: false }));
    state.tasks.push(...newTasks);
    freshAddId = newTasks[0].id;
    save();
    form.querySelector('.add-submit').disabled = true;
    document.querySelector('.sheet-overlay')?.classList.add('closing');
    clearTimeout(addMotionTimer);
    setTimeout(() => {
      sheetOpen = false;
      showToast(newTasks.length === 1 ? 'Task added' : `${newTasks.length} tasks added`);
      addMotionTimer = setTimeout(() => {
        const addedId = freshAddId;
        freshAddId = null;
        document.querySelector(`[data-task="${addedId}"]`)?.classList.remove('new-task');
      }, 900);
    }, 210);
  });
  document.querySelectorAll('[data-task]').forEach(row => row.querySelector('.task-check').onclick = () => toggleTask(row.dataset.task));
  document.querySelectorAll('[data-edit-task]').forEach(button => button.onclick = event => {
    event.stopPropagation();
    editTaskId = button.dataset.editTask;
    render();
    setTimeout(() => document.querySelector('#edit-task-title')?.focus(), 40);
  });
  document.querySelector('#edit-task-form')?.addEventListener('submit', event => {
    event.preventDefault();
    const task = state.tasks.find(item => item.id === editTaskId);
    if (!task) return;
    const data = new FormData(event.currentTarget);
    const nextDueDate = normalizeDateOnly(data.get('dueDate'));
    task.title = data.get('title').trim();
    task.description = data.get('description').trim();
    if (nextDueDate !== task.dueDate) task.dueReminderShownFor = null;
    task.dueDate = nextDueDate;
    editTaskId = null;
    save();
    showToast('Task updated');
  });
  document.querySelector('[data-delete-task]')?.addEventListener('click', event => {
    const id = event.currentTarget.dataset.deleteTask;
    state.tasks = state.tasks.filter(task => task.id !== id);
    editTaskId = null;
    save();
    showToast('Task deleted');
  });
  document.querySelectorAll('[data-filter]').forEach(button => button.onclick = () => { taskFilter = button.dataset.filter; render(); });
  document.querySelector('[data-clear-completed]')?.addEventListener('click', () => { clearCompletedOpen = true; render(); });
  document.querySelector('[data-confirm-clear]')?.addEventListener('click', () => {
    const count = state.tasks.filter(task => task.done).length;
    if (!count) { closeMenu(); return; }
    finishCompletionMotion();
    document.querySelector('.sheet-overlay')?.classList.add('closing');
    setTimeout(() => {
      state.tasks = state.tasks.filter(task => !task.done);
      clearCompletedOpen = false;
      save();
      showToast(`${count} completed ${count === 1 ? 'task' : 'tasks'} cleared`);
    }, 210);
  });
  document.querySelectorAll('[data-preview-stage]').forEach(button => button.onclick = () => { judgeStagePreview = Number(button.dataset.previewStage); render(); });
  document.querySelectorAll('[data-judge-pet-switch]').forEach(button => button.onclick = () => {
    switchActivePet(button.dataset.judgePetSwitch);
    render();
  });
  document.querySelector('[data-new-egg]')?.addEventListener('click', () => {
    const nextCompanion = availableCompanions.find(companion => !isPetCollected(companion.id));
    if (!nextCompanion) return;
    petSwitching = false;
    onboardingPetId = nextCompanion.id;
    onboardingName = '';
    eggPickerOpen = true;
    render();
  });
  const newPetNameInput = document.querySelector('#new-pet-name');
  if (newPetNameInput) newPetNameInput.oninput = () => { onboardingName = newPetNameInput.value; syncPetChoiceControls(); };
  document.querySelector('[data-egg-confirm]')?.addEventListener('click', () => {
    const companion = companionById(onboardingPetId);
    if (isPetCollected(companion.id) || !newPetNameInput?.value.trim()) return;
    state.petType = companion.id;
    state.petName = newPetNameInput.value.trim();
    state.hatched = false;
    state.growthStage = 0;
    state.growthPoints = 0;
    state.lastFed = null;
    state.hatchedAt = null;
    state.dailyProgress = { date: today(), feedCount: 0, growthAwarded: false };
    state.petAway = false;
    state.awayRecoveryCount = 0;
    state.runawayNoticeDismissed = false;
    judgeStagePreview = null;
    eggPickerOpen = false;
    hatchPreviewOnly = false;
    resetHatchProgress();
    screen = 'hatch';
    save();
    render();
  });
  document.querySelector('[data-edit-name]')?.addEventListener('click', () => { renameOpen = true; render(); setTimeout(() => document.querySelector('#rename-input')?.focus(), 40); });
  document.querySelector('#rename-form')?.addEventListener('submit', event => {
    event.preventDefault();
    const form = event.currentTarget;
    state.petName = new FormData(form).get('name').trim() || state.petName;
    const collectedPet = state.completedPets.find(entry => typeof entry !== 'string' && entry.petType === state.petType);
    if (collectedPet) collectedPet.name = state.petName;
    save();
    form.querySelector('.add-submit').disabled = true;
    document.querySelector('.sheet-overlay')?.classList.add('closing');
    setTimeout(() => { renameOpen = false; showToast('Pet name saved'); }, 210);
  });
  document.querySelector('[data-reminders]')?.addEventListener('click', event => {
    state.reminders = !state.reminders;
    save();
    event.currentTarget.classList.toggle('on', state.reminders);
    scheduleDueReminder();
  });
  document.querySelector('[data-large-text]')?.addEventListener('click', event => {
    state.largeText = !state.largeText;
    save();
    app.classList.toggle('large-text', state.largeText);
    event.currentTarget.classList.toggle('on', state.largeText);
  });
  document.querySelector('[data-reduced-motion]')?.addEventListener('click', event => {
    state.reducedMotion = !state.reducedMotion;
    save();
    app.classList.toggle('reduced-motion', state.reducedMotion);
    event.currentTarget.classList.toggle('on', state.reducedMotion);
  });
  const goalSlider = document.querySelector('[data-daily-goal]');
  if (goalSlider) {
    const showGoal = () => {
      const goal = clampGoal(goalSlider.value);
      const copy = `${goal} ${goal === 1 ? 'task' : 'tasks'}`;
      document.querySelector('[data-goal-output]').textContent = copy;
      goalSlider.style.setProperty('--goal-progress', `${((goal - 1) / 4) * 100}%`);
      goalSlider.setAttribute('aria-valuetext', copy);
    };
    goalSlider.addEventListener('input', showGoal);
    goalSlider.addEventListener('change', () => applyDailyGoal(goalSlider.value));
  }
  document.querySelector('[data-tutorial-replay]')?.addEventListener('click', () => {
    screen = 'today';
    sheetOpen = false;
    editTaskId = null;
    tutorialOpen = true;
    render();
  });
  document.querySelector('[data-judging-settings]')?.addEventListener('click', () => { judgingOpen = true; render(); });
  document.querySelector('[data-judge-fast]')?.addEventListener('click', event => {
    state.judgeGrowthEveryTask = !state.judgeGrowthEveryTask;
    save();
    event.currentTarget.classList.toggle('on', state.judgeGrowthEveryTask);
  });
  document.querySelector('[data-judge-stages]')?.addEventListener('click', event => {
    state.judgeStageControls = !state.judgeStageControls;
    if (!state.judgeStageControls) judgeStagePreview = null;
    save();
    event.currentTarget.classList.toggle('on', state.judgeStageControls);
  });
  document.querySelector('[data-judge-pet-switching]')?.addEventListener('click', event => {
    state.judgePetSwitching = !state.judgePetSwitching;
    save();
    event.currentTarget.classList.toggle('on', state.judgePetSwitching);
  });
  document.querySelector('[data-preview-hatch]')?.addEventListener('click', () => {
    judgingOpen = false;
    hatchPreviewOnly = true;
    resetHatchProgress();
    screen = 'hatch';
    render();
  });
  document.querySelector('[data-preview-runaway]')?.addEventListener('click', () => {
    state.petAway = true;
    state.awayRecoveryCount = 0;
    state.runawayNoticeDismissed = false;
    runawayPreview = false;
    runawayPreviewDismissed = false;
    judgingOpen = false;
    screen = 'today';
    save();
    render();
  });
  document.querySelector('[data-runaway-continue]')?.addEventListener('click', () => {
    if (runawayPreview) runawayPreviewDismissed = true;
    else {
      state.runawayNoticeDismissed = true;
      save();
    }
    render();
  });
  document.querySelector('[data-stage-notice-close]')?.addEventListener('click', closeStageNotice);
  const tutorial = document.querySelector('.tutorial-overlay');
  if (tutorial) tutorial.onclick = event => {
    if (event.target.closest('[data-tutorial-skip]')) closeTutorial();
  };
  document.querySelector('[data-reset]')?.addEventListener('click', () => { resetOpen = true; render(); });
  document.querySelector('[data-cancel-reset]')?.addEventListener('click', () => { resetOpen = false; render(); });
  document.querySelector('[data-confirm-reset]')?.addEventListener('click', () => { localStorage.removeItem(KEY); localStorage.removeItem('taskpet-demo-v1'); localStorage.removeItem('taskpet-figma-v2'); state = { ...defaults, tasks: [], completedPets: [], dailyProgress: { date: today(), feedCount: 0, growthAwarded: false } }; onboardingPetId = defaults.petType; onboardingName = ''; editTaskId = null; resetHatchProgress(); hatchPreviewOnly = false; growthEvent = null; stageNotice = null; returnNotice = null; clearTimeout(returnNoticeTimer); returnNoticeTimer = null; taskReaction = false; goalCelebration = false; judgeStagePreview = null; screen = 'welcome'; tutorialOpen = false; resetOpen = false; judgingOpen = false; eggPickerOpen = false; render(); });
}

function toggleTask(id) {
  const task = state.tasks.find(item => item.id === id);
  if (!task) return;
  finishCompletionMotion();
  syncDailyState();
  if (task.done) {
    task.done = false;
    task.completedAt = null;
    task.flash = '';
    save();
    render();
    return;
  }
  const wasAway = petIsAway();
  const newlyRewardable = !task.rewarded;
  let returnedHome = false;
  let careResult = { progress: state.dailyProgress, qualified: false, reachedNow: false };
  if (newlyRewardable && wasAway) {
    state.awayRecoveryCount = Math.min(2, Math.max(0, Number(state.awayRecoveryCount) || 0) + 1);
    returnedHome = state.awayRecoveryCount >= 2;
    if (returnedHome) {
      state.petAway = false;
      state.awayRecoveryCount = 0;
      state.runawayNoticeDismissed = false;
      runawayPreview = false;
      runawayPreviewDismissed = false;
      state.streak = 0;
      returnNotice = { petName: state.petName, petType: state.petType, stage: state.growthStage };
      careResult = applyQualifyingCompletion(state.dailyProgress, state.dailyTaskGoal, false);
    }
  } else {
    careResult = applyQualifyingCompletion(state.dailyProgress, state.dailyTaskGoal, !newlyRewardable);
  }
  if (careResult.reachedNow) {
    const container = document.querySelector('.screen-content')?.getBoundingClientRect();
    const source = document.querySelector(`[data-task="${id}"] .task-check`)?.getBoundingClientRect();
    const targetElement = document.querySelector('.compact-pet') || document.querySelector('[data-screen="pet"]');
    const target = targetElement?.getBoundingClientRect();
    if (container && source && target) {
      const sx = source.left + source.width / 2 - container.left;
      const sy = source.top + source.height / 2 - container.top;
      const tx = target.left + target.width / 2 - container.left;
      const ty = target.top + target.height / 2 - container.top;
      const dx = tx - sx;
      const dy = ty - sy;
      feedFlight = { type: 'food', sx, sy, dx, dy, mx: dx * .56, my: dy * .44 - 34 };
    }
  }
  task.done = true;
  task.completedAt = new Date().toISOString();
  freshId = id;
  if (screen === 'tasks' && taskFilter === 'open') departingId = id;
  let didGrow = false;
  let normalGrowthAwarded = false;
  if (newlyRewardable) {
    task.rewarded = true;
    if (wasAway && !returnedHome) task.flash = `${state.awayRecoveryCount} of 2 home`;
    if (returnedHome) task.flash = 'Home!';
    if (careResult.qualified) {
      state.dailyProgress = careResult.progress;
      task.flash = returnedHome ? (careResult.reachedNow ? 'Home & cared!' : 'Home!') : careResult.reachedNow ? 'Cared for!' : `${Math.min(state.dailyProgress.feedCount, state.dailyTaskGoal)} of ${state.dailyTaskGoal}`;
      if (careResult.reachedNow) {
        state.lastFed = today();
        state.streak += 1;
        normalGrowthAwarded = true;
        goalCelebration = true;
        didGrow = awardGrowthPoint();
      }
    } else {
      task.flash = 'Nice!';
      taskReaction = true;
    }
    if (state.judgeGrowthEveryTask && !normalGrowthAwarded) didGrow = awardGrowthPoint() || didGrow;
    if (didGrow) task.flash = `${growthLabels[state.growthStage]}!`;
  }
  save();
  render();
  if (returnedHome) scheduleReturnNotice();
  if (didGrow) scheduleStageNotice();
  if (departingId === id) departureTimer = setTimeout(() => { departingId = null; render(); }, 600);
  completionTimer = setTimeout(finishCompletionMotion, 1400);
}

render();
