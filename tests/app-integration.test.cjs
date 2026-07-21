const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function boot(savedState = {}) {
  const storage = new Map([['tendli-demo-v1', JSON.stringify(savedState)]]);
  const app = {
    innerHTML: '',
    classList: { toggle() {}, add() {}, remove() {} },
    getBoundingClientRect: () => ({ left: 0, top: 0, right: 390, bottom: 844, width: 390, height: 844 }),
  };
  const document = {
    visibilityState: 'visible',
    querySelector: selector => selector === '#app' ? app : null,
    querySelectorAll: () => [],
    addEventListener() {},
    createElement() {
      return {
        _text: '',
        set textContent(value) { this._text = String(value); this.innerHTML = this._text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;'); },
        get textContent() { return this._text; },
        innerHTML: '',
      };
    },
  };
  class Observer { observe() {} disconnect() {} }
  class FakeImage { decode() { return Promise.resolve(); } }
  const context = vm.createContext({
    console,
    document,
    window: { addEventListener() {} },
    localStorage: { getItem: key => storage.get(key) || null, setItem: (key, value) => storage.set(key, value), removeItem: key => storage.delete(key) },
    Image: FakeImage,
    MutationObserver: Observer,
    ResizeObserver: Observer,
    requestAnimationFrame: callback => { callback(); return 1; },
    cancelAnimationFrame() {},
    setTimeout: () => 1,
    clearTimeout() {},
    performance,
    crypto,
    URL,
    location: { href: 'http://tendli.local/' },
    Intl,
    Date,
    Math,
    Map,
    Set,
    Promise,
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../src/core.js'), 'utf8'), context);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../src/app.js'), 'utf8'), context);
  return { context, app, storage };
}

test('legacy state renders with Soli, five available pets, date-only UI, and a 1–5 goal slider', () => {
  const { context, app } = boot({
    onboarded: true,
    hatched: true,
    tutorialSeen: true,
    petType: 'tendli',
    petName: 'Tendly',
    tasks: [{ id: 'legacy', title: 'Old task', dueAt: '2026-07-27T18:00:00.000Z' }],
    completedPets: [],
    dailyTaskGoal: 1,
    dailyProgress: { date: new Date().toLocaleDateString('en-CA'), feedCount: 0, growthAwarded: false },
  });
  const migrated = JSON.parse(vm.runInContext('JSON.stringify({ petType: state.petType, petName: state.petName, dueDate: state.tasks[0].dueDate })', context));
  assert.equal(migrated.petType, 'soli');
  assert.equal(migrated.petName, 'Soli');
  assert.match(migrated.dueDate, /^\d{4}-\d{2}-\d{2}$/);
  vm.runInContext("screen = 'pet'; render()", context);
  assert.match(app.innerHTML, /5\/5|0\/5/);
  assert.match(app.innerHTML, /is a baby/);
  assert.doesNotMatch(app.innerHTML, /is baby/);
  assert.doesNotMatch(app.innerHTML, /Coming soon/);
  vm.runInContext("screen = 'profile'; render()", context);
  assert.match(app.innerHTML, /max="5"/);
  assert.match(app.innerHTML, /Daily feeding goal/);
  assert.match(vm.runInContext("dueDatePicker(null)", context), /No due date/);
  assert.match(vm.runInContext("dueDatePicker(null)", context), /data-due-choice="next-week"/);
});

test('three-task goal feeds once and rewarded tasks cannot replay it', () => {
  const today = new Date().toLocaleDateString('en-CA');
  const { context } = boot({
    onboarded: true,
    hatched: true,
    tutorialSeen: true,
    petType: 'soli',
    petName: 'Milo',
    tasks: [1, 2, 3].map(number => ({ id: String(number), title: `Task ${number}`, done: false, rewarded: false, createdAt: new Date().toISOString() })),
    completedPets: [],
    dailyTaskGoal: 3,
    dailyProgress: { date: today, feedCount: 0, growthAwarded: false },
  });
  vm.runInContext("toggleTask('1'); toggleTask('2')", context);
  assert.equal(vm.runInContext('isFed()', context), false);
  vm.runInContext("toggleTask('3')", context);
  const fed = JSON.parse(vm.runInContext('JSON.stringify({ fed: isFed(), streak: state.streak, progress: state.dailyProgress })', context));
  assert.equal(fed.fed, true);
  assert.equal(fed.streak, 1);
  assert.equal(fed.progress.feedCount, 3);
  vm.runInContext("toggleTask('1'); toggleTask('1')", context);
  const replayed = JSON.parse(vm.runInContext('JSON.stringify({ streak: state.streak, progress: state.dailyProgress })', context));
  assert.equal(replayed.streak, 1);
  assert.equal(replayed.progress.feedCount, 3);
});

test('goals of 1 and 5 use the same threshold logic', () => {
  const core = require('../src/core.js');
  for (const goal of [1, 5]) {
    let progress = { date: '2026-07-21', feedCount: 0, growthAwarded: false };
    for (let count = 1; count <= goal; count += 1) {
      const result = core.applyQualifyingCompletion(progress, goal);
      assert.equal(result.reachedNow, count === goal);
      progress = result.progress;
    }
    assert.equal(core.isDailyFed(progress, goal), true);
  }
});

test('raising the goal after care is complete does not unfeed or replay rewards', () => {
  const today = new Date().toLocaleDateString('en-CA');
  const { context } = boot({
    onboarded: true,
    hatched: true,
    tutorialSeen: true,
    petType: 'soli',
    petName: 'Milo',
    tasks: [],
    completedPets: [],
    streak: 4,
    dailyTaskGoal: 1,
    dailyProgress: { date: today, feedCount: 1, growthAwarded: true },
  });
  vm.runInContext('applyDailyGoal(5)', context);
  const result = JSON.parse(vm.runInContext('JSON.stringify({ fed: isFed(), streak: state.streak, goal: state.dailyTaskGoal })', context));
  assert.deepEqual(result, { fed: true, streak: 4, goal: 5 });
});

test('onboarding asks for a persisted 1–5 daily goal and the walkthrough is static text', () => {
  const { context, app } = boot({ tasks: [], completedPets: [], dailyTaskGoal: 3 });
  vm.runInContext("onboardingName = 'Milo'; screen = 'goal'; render()", context);
  assert.match(app.innerHTML, /Set a daily goal/);
  assert.match(app.innerHTML, /max="5"/);
  vm.runInContext("state.onboarded = true; state.hatched = true; state.tutorialSeen = false; screen = 'today'; tutorialOpen = true; render()", context);
  assert.match(app.innerHTML, /One goal\. One happy friend\./);
  assert.doesNotMatch(app.innerHTML, /tutorial-spotlight/);
});

test('a runaway pet and recovery count persist until two new tasks are completed', () => {
  const today = new Date().toLocaleDateString('en-CA');
  const saved = {
    onboarded: true,
    hatched: true,
    tutorialSeen: true,
    petType: 'soli',
    petName: 'Milo',
    petAway: true,
    awayRecoveryCount: 0,
    tasks: [1, 2].map(number => ({ id: String(number), title: `Task ${number}`, done: false, rewarded: false, createdAt: new Date().toISOString() })),
    completedPets: [],
    dailyTaskGoal: 1,
    dailyProgress: { date: today, feedCount: 0, growthAwarded: false },
  };
  const firstBoot = boot(saved);
  assert.equal(vm.runInContext('state.petAway', firstBoot.context), true);
  vm.runInContext("toggleTask('1')", firstBoot.context);
  const afterOne = JSON.parse(vm.runInContext('JSON.stringify({ away: state.petAway, count: state.awayRecoveryCount, fed: isFed() })', firstBoot.context));
  assert.deepEqual(afterOne, { away: true, count: 1, fed: false });
  const persisted = JSON.parse(firstBoot.storage.get('tendli-demo-v1'));
  const reloaded = boot(persisted);
  assert.equal(vm.runInContext('state.petAway', reloaded.context), true);
  assert.equal(vm.runInContext('state.awayRecoveryCount', reloaded.context), 1);
  vm.runInContext("toggleTask('2')", reloaded.context);
  const afterTwo = JSON.parse(vm.runInContext('JSON.stringify({ away: state.petAway, count: state.awayRecoveryCount, fed: isFed() })', reloaded.context));
  assert.deepEqual(afterTwo, { away: false, count: 0, fed: true });
  assert.match(reloaded.app.innerHTML, /Milo has returned!/);
});

test('task creation consistently omits the disabled GPT-5.6 breakdown feature', () => {
  const { context } = boot({ onboarded: true, hatched: true, tutorialSeen: true, tasks: [], completedPets: [] });
  const sheet = vm.runInContext('addSheet()', context);
  assert.doesNotMatch(sheet, /Break down with GPT-5\.6/);
  const client = fs.readFileSync(path.join(__dirname, '../src/app.js'), 'utf8');
  assert.doesNotMatch(client, /\/api\/openai-status/);
  assert.doesNotMatch(client, /\/api\/break-down-task/);
  assert.doesNotMatch(client, /OPENAI_API_KEY/);
});

test('judge pet switching updates and persists the active pet', () => {
  const initial = { onboarded: true, hatched: true, tutorialSeen: true, petType: 'soli', petName: 'Pip', judgePetSwitching: true, tasks: [], completedPets: [] };
  const { context, app, storage } = boot(initial);
  vm.runInContext("screen = 'pet'; render()", context);
  assert.equal((app.innerHTML.match(/data-judge-pet-switch=/g) || []).length, 5);
  vm.runInContext("switchActivePet('puff'); render()", context);
  assert.match(app.innerHTML, /Puff's journey/);
  assert.equal(vm.runInContext('state.petType', context), 'puff');
  const saved = JSON.parse(storage.get('tendli-demo-v1'));
  assert.equal(saved.petType, 'puff');
  assert.equal(saved.petName, 'Puff');
  const reloaded = boot(saved);
  assert.equal(vm.runInContext('state.petType', reloaded.context), 'puff');
  assert.match(vm.runInContext("screen = 'pet'; render(); app.innerHTML", reloaded.context), /Puff's journey/);
});
