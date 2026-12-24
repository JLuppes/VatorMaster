import { test } from 'node:test';
import assert from 'node:assert/strict';
import { constants, game, progress, state } from './helpers.mjs';

const upgrade = (id) => constants.UPGRADES.find((up) => up.id === id);
const rider = (changes) => ({
    name: 'Test R.', tenantType: Object.keys(constants.TENANT_TYPES)[0], origin: 0, dest: 3,
    waited: 0, rideTime: 1, patience: 30, jolts: 0, peakCrowd: 1, vip: false, ...changes,
});

test('buying an upgrade costs money and changes the stats', () =>
{
    game.startRun(constants.SCENARIOS[0]);
    const cables = upgrade('cables'), cost = progress.upgradeCost(cables), before = state.stats.speed;
    state.run.money = cost - 1;
    assert.equal(progress.buyUpgrade(cables), false);
    assert.equal(state.stats.speed, before);
    state.run.money = cost;
    assert.equal(progress.buyUpgrade(cables), true);
    assert.equal(state.run.money, 0);
    assert.ok(state.stats.speed > before);
});

test('locked upgrades appear once their requirement is owned', () =>
{
    game.startRun(constants.SCENARIOS[0]);
    assert.equal(progress.upgradeVisible(upgrade('dispatch')), false);
    state.run.levels.buttons = 1;
    assert.equal(progress.upgradeVisible(upgrade('dispatch')), true);
});

test('a cab bought by day is installed that night', () =>
{
    game.startRun(constants.SCENARIOS[0]);
    state.run.money = 1e5;
    assert.equal(progress.buyUpgrade(upgrade('addCab')), true);
    assert.equal(state.cabs.length, 1);
    game.finishDay();
    assert.equal(state.cabs.length, 2);
});

test('a quick trip pays and rates well, giving up pays nothing', () =>
{
    game.startRun(constants.SCENARIOS[0]);
    const { run } = state, money = run.money, rating = run.rating;
    progress.submitReview(rider(), false, true);
    assert.equal(run.feed[0].stars, 5);
    assert.ok(run.money > money && run.rating > rating);

    const paid = run.money;
    progress.submitReview(rider(), true, true);
    assert.equal(run.feed[0].stars, 1);
    assert.equal(run.money, paid);
    assert.equal(run.today.quits, 1);
});

test('three bad nights get you fired, and a good one clears a warning', () =>
{
    game.startRun(constants.SCENARIOS[0]);
    const { run } = state;
    run.rating = 1;
    progress.makeDayReport();
    assert.equal(run.strikes, 1);
    assert.equal(run.report.fired, false);

    run.rating = 5;
    run.money = 1e5;
    progress.makeDayReport();
    assert.equal(run.strikes, 0);

    run.money = -1e6;
    for (let night = 0; night < constants.MAX_STRIKES; ++night)
        progress.makeDayReport();
    assert.equal(run.report.fired, true);
});
