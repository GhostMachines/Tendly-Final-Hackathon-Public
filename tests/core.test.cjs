const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const core = require('../src/core.js');

test('defines exactly five stable, complete pet configurations', () => {
  assert.deepEqual(core.PETS.map(pet => pet.id), ['soli', 'maple', 'ripple', 'sprout', 'puff']);
  for (const pet of core.PETS) {
    assert.ok(pet.displayName);
    for (let stage = 0; stage < 3; stage += 1) {
      for (const mood of ['idle', 'hungry', 'happy', 'sleepy', 'blink', 'jump']) {
        const asset = core.petStageAsset(pet.id, stage, mood);
        assert.match(asset, new RegExp(`/growth/${pet.assetDir}/stage-${stage}-${mood}\\.png$`));
        assert.equal(fs.existsSync(path.join(__dirname, '../src', asset)), true, `${asset} should exist`);
      }
    }
    assert.equal(fs.existsSync(path.join(__dirname, '../src', core.petEggAsset(pet.id))), true);
    for (let crack = 1; crack <= 3; crack += 1) assert.equal(fs.existsSync(path.join(__dirname, '../src', core.petCrackAsset(pet.id, crack))), true);
  }
});

test('migrates the legacy yellow pet and old completion data to Soli', () => {
  const state = core.migrateState({
    petType: 'tendli',
    petName: 'Tendly',
    dailyTaskGoal: 3,
    tasks: [],
    completedPets: ['tendli', { petType: 'maple', name: 'Momo' }],
  });
  assert.equal(state.petType, 'soli');
  assert.equal(state.petName, 'Soli');
  assert.equal(state.completedPets[0], 'soli');
  assert.equal(state.completedPets[1].petType, 'maple');
});

test('normalizes persisted runaway recovery without bringing the pet back', () => {
  const state = core.migrateState({ petType: 'soli', petAway: true, awayRecoveryCount: 1, tasks: [], completedPets: [] });
  assert.equal(state.petAway, true);
  assert.equal(state.awayRecoveryCount, 1);
});

test('daily feeding threshold triggers exactly once', () => {
  let progress = { date: '2026-07-21', feedCount: 0, growthAwarded: false };
  let result = core.applyQualifyingCompletion(progress, 3);
  assert.equal(result.reachedNow, false);
  progress = result.progress;
  result = core.applyQualifyingCompletion(progress, 3);
  assert.equal(result.reachedNow, false);
  progress = result.progress;
  result = core.applyQualifyingCompletion(progress, 3);
  assert.equal(result.reachedNow, true);
  assert.equal(core.isDailyFed(result.progress, 3), true);
  const duplicate = core.applyQualifyingCompletion(result.progress, 3);
  assert.equal(duplicate.qualified, false);
  assert.equal(duplicate.reachedNow, false);
});

test('daily goals are clamped to the supported 1–5 range', () => {
  assert.equal(core.clampGoal(0), 1);
  assert.equal(core.clampGoal(3), 3);
  assert.equal(core.clampGoal(10), 5);
});

test('an already rewarded task cannot advance feeding', () => {
  const progress = { date: '2026-07-21', feedCount: 1, growthAwarded: false };
  const result = core.applyQualifyingCompletion(progress, 3, true);
  assert.deepEqual(result.progress, progress);
  assert.equal(result.qualified, false);
});

test('quick due-date choices remain local date-only values', () => {
  const today = '2026-07-21';
  assert.equal(core.addLocalDays(today, 1), '2026-07-22');
  assert.equal(core.addLocalDays(today, 7), '2026-07-28');
  assert.equal(core.normalizeDateOnly('2026-07-27'), '2026-07-27');
  const parsed = core.parseDateOnly('2026-07-27');
  assert.equal(parsed.getFullYear(), 2026);
  assert.equal(parsed.getMonth(), 6);
  assert.equal(parsed.getDate(), 27);
  assert.equal(core.dueDateLabel(today, today), 'Today');
  assert.equal(core.dueDateLabel('2026-07-22', today), 'Tomorrow');
});

test('legacy due timestamps migrate to a local date and date-only values never shift', () => {
  const state = core.migrateState({ petType: 'soli', tasks: [{ id: 'a', dueAt: '2026-07-27T18:00:00.000Z' }], completedPets: [] });
  assert.match(state.tasks[0].dueDate, /^2026-07-2[78]$/);
  assert.equal(core.normalizeDateOnly('2026-07-27'), '2026-07-27');
});

test('tutorial targets resolve only through stable data attributes', () => {
  assert.equal(core.tutorialSelector('add-task'), '[data-tutorial-target="add-task"]');
  assert.equal(core.tutorialSelector('task-title'), '[data-tutorial-target="task-title"]');
  assert.equal(core.tutorialSelector('.fragile selector'), null);
});
