/* Shared, side-effect-free Tendli domain helpers. Keep browser and tests on the same rules. */
const TendliCore = (() => {
  /** @typedef {'soli'|'sprout'|'puff'|'ripple'|'maple'} PetId */
  /** @typedef {'idle'|'hungry'|'happy'|'sleepy'|'blink'|'jump'} PetMood */

  const PETS = Object.freeze([
    { id: 'soli', displayName: 'Soli', note: 'A warm, sunny egg', legacyIds: ['tendli'], assetDir: 'soli', eggDir: 'tendli', accent: '#F2A15F' },
    { id: 'maple', displayName: 'Maple', note: 'A soft, cozy egg', legacyIds: [], assetDir: 'maple', eggDir: 'maple', accent: '#E79B8B' },
    { id: 'ripple', displayName: 'Ripple', note: 'A bright, curious egg', legacyIds: [], assetDir: 'ripple', eggDir: 'ripple', accent: '#83CDB8' },
    { id: 'sprout', displayName: 'Sprout', note: 'A calm, growing egg', legacyIds: [], assetDir: 'sprout', eggDir: 'sprout', accent: '#9EBC77' },
    { id: 'puff', displayName: 'Puff', note: 'A soft, dreamy egg', legacyIds: [], assetDir: 'puff', eggDir: 'puff', accent: '#AAA7E7' },
  ]);

  const petById = value => {
    const normalized = String(value || '').toLowerCase();
    return PETS.find(pet => pet.id === normalized || pet.legacyIds.includes(normalized)) || PETS[0];
  };
  const normalizePetId = value => petById(value).id;
  const clampGoal = value => Math.max(1, Math.min(5, Number.parseInt(value, 10) || 1));

  const localDateKey = (value = new Date()) => {
    if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return null;
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  const parseDateOnly = value => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))) return null;
    const [year, month, day] = value.split('-').map(Number);
    const date = new Date(year, month - 1, day, 12, 0, 0, 0);
    return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day ? date : null;
  };

  const normalizeDateOnly = value => {
    if (!value) return null;
    if (/^\d{4}-\d{2}-\d{2}$/.test(String(value))) return parseDateOnly(value) ? String(value) : null;
    return localDateKey(value);
  };

  const addLocalDays = (value, amount) => {
    const date = parseDateOnly(normalizeDateOnly(value));
    if (!date) return null;
    date.setDate(date.getDate() + amount);
    return localDateKey(date);
  };

  const dueDateLabel = (value, todayKey = localDateKey()) => {
    const due = normalizeDateOnly(value);
    if (!due) return 'No due date';
    if (due === todayKey) return 'Today';
    if (due === addLocalDays(todayKey, 1)) return 'Tomorrow';
    const date = parseDateOnly(due);
    return date ? new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }).format(date) : 'No due date';
  };

  const petStageAsset = (petId, stage, mood = 'idle') => {
    const pet = petById(petId);
    const safeStage = Math.max(0, Math.min(2, Number(stage) || 0));
    const safeMood = ['idle', 'hungry', 'happy', 'sleepy', 'blink', 'jump'].includes(mood) ? mood : 'idle';
    return `/assets/growth/${pet.assetDir}/stage-${safeStage}-${safeMood}.png`;
  };
  const petEggAsset = petId => `/assets/growth/${petById(petId).eggDir}/egg.png`;
  const petCrackAsset = (petId, crack) => `/assets/growth/${petById(petId).eggDir}/egg-crack-${Math.max(1, Math.min(3, Number(crack) || 1))}.png`;
  const tutorialSelector = target => /^[a-z0-9-]+$/.test(String(target || '')) ? `[data-tutorial-target="${target}"]` : null;

  const isDailyFed = (progress, goal) => Boolean(progress?.growthAwarded) || Number(progress?.feedCount || 0) >= clampGoal(goal);

  const applyQualifyingCompletion = (progress, goal, alreadyRewarded = false) => {
    const current = {
      date: progress?.date || localDateKey(),
      feedCount: Math.max(0, Number(progress?.feedCount) || 0),
      growthAwarded: Boolean(progress?.growthAwarded),
    };
    if (alreadyRewarded || current.growthAwarded) return { progress: current, qualified: false, reachedNow: false };
    const next = { ...current, feedCount: current.feedCount + 1 };
    const reachedNow = next.feedCount >= clampGoal(goal);
    if (reachedNow) next.growthAwarded = true;
    return { progress: next, qualified: true, reachedNow };
  };

  const migrateState = raw => {
    const migrated = { ...raw };
    migrated.petType = normalizePetId(raw?.petType);
    if (migrated.petType === 'soli' && /^(tendli|tendly)$/i.test(String(raw?.petName || ''))) migrated.petName = 'Soli';
    migrated.dailyTaskGoal = clampGoal(raw?.pendingDailyTaskGoal ?? raw?.dailyTaskGoal);
    migrated.pendingDailyTaskGoal = null;
    migrated.dailyTaskGoalEffectiveDate = null;
    migrated.petAway = Boolean(raw?.petAway);
    migrated.awayRecoveryCount = migrated.petAway ? Math.max(0, Math.min(1, Number.parseInt(raw?.awayRecoveryCount, 10) || 0)) : 0;
    migrated.tasks = Array.isArray(raw?.tasks) ? raw.tasks.map(task => ({
      ...task,
      dueDate: normalizeDateOnly(task.dueDate || task.dueAt),
      dueAt: undefined,
    })) : [];
    const completedPets = Array.isArray(raw?.completedPets) ? raw.completedPets.map(entry => {
      if (typeof entry === 'string') return normalizePetId(entry);
      return { ...entry, petType: normalizePetId(entry.petType) };
    }) : [];
    const completedIds = new Set();
    migrated.completedPets = completedPets.filter(entry => {
      const id = typeof entry === 'string' ? entry : entry.petType;
      if (completedIds.has(id)) return false;
      completedIds.add(id);
      return true;
    });
    return migrated;
  };

  return Object.freeze({ PETS, petById, normalizePetId, clampGoal, localDateKey, parseDateOnly, normalizeDateOnly, addLocalDays, dueDateLabel, petStageAsset, petEggAsset, petCrackAsset, tutorialSelector, isDailyFed, applyQualifyingCompletion, migrateState });
})();

if (typeof module !== 'undefined' && module.exports) module.exports = TendliCore;
