import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addRider, constants, game, LJS, quietRandom, setLevels, state } from './helpers.mjs';

quietRandom();
game.initSave();

const near = (actual, expected, message) =>
    assert.ok(Math.abs(actual - expected) < 1e-9, `${message}: ${actual} is not ${expected}`);

test('a rider who runs out of patience takes the stairs and leaves one star', () =>
{
    game.startRun(constants.SCENARIOS[0]);
    const { run } = state, { money, rating } = run;
    const rider = addRider(2, 0), queue = rider.shaft.queues[2];
    LJS.engineStep(60);
    assert.deepEqual(queue, [rider]);

    LJS.engineStep(Math.floor((rider.patience - rider.waited) * 60) - 2);
    assert.equal(rider.state, 'queue', 'gave up early');
    LJS.engineStep(4);
    assert.equal(rider.state, 'quit');
    assert.equal(queue.length, 0);
    assert.equal(run.today.quits, 1);
    assert.equal(run.today.trips, 0);
    assert.equal(run.feed.length, 1);
    assert.equal(run.feed[0].stars, 1);
    assert.equal(run.feed[0].pay, 0);
    assert.equal(run.money, money);
    assert.ok(run.rating < rating);

    LJS.engineStep(300);
    assert.equal(state.crowd.length, 0);
});

test('the lobby upgrade makes people more patient', () =>
{
    game.startRun(constants.SCENARIOS[0]);
    const usual = addRider(1, 0).patience;
    [1, 1.2, 1.45].forEach((factor, lobby) =>
    {
        setLevels({ lobby });
        near(addRider(1, 0).patience, usual * factor, `lobby ${lobby}`);
    });
});

test('each policy changes the patience of VIPs and regulars', () =>
{
    game.startRun(constants.SCENARIOS[0]);
    const regular = addRider(1, 0).patience, vip = addRider(1, 0, { vip: true }).patience;
    assert.ok(vip < regular);
    constants.POLICIES.forEach((policy, i) =>
    {
        state.run.policy = i;
        near(addRider(1, 0).patience, regular * policy.regPatience, `${policy.name} regular`);
        near(addRider(1, 0, { vip: true }).patience, vip * policy.vipPatience, `${policy.name} VIP`);
    });
});

test('everyone stranded at closing time counts as a quit, once', () =>
{
    game.startRun(constants.SCENARIOS[0]);
    const riding = addRider(0, 4), quitter = addRider(2, 0), waiting = addRider(3, 0);
    LJS.engineStep(180);
    quitter.patience = 0;
    LJS.engineStep(1);
    const walking = addRider(1, 0);
    assert.deepEqual([riding, quitter, waiting, walking].map((p) => p.state), ['ride', 'quit', 'queue', 'walk']);
    assert.equal(state.run.today.quits, 1);

    game.finishDay();
    assert.equal(state.run.report.quits, 4);
    assert.equal(state.run.report.trips, 0);
    assert.equal(state.run.feed.length, 4);
    assert.equal(state.crowd.length, 0);
    assert.ok(state.building.shafts[0].queues.every((queue) => !queue.length));
});
