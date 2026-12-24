import { test } from 'node:test';
import assert from 'node:assert/strict';
import { constants, game, LJS, playDay, seedRandom, state } from './helpers.mjs';

for (const scenario of constants.SCENARIOS)
    test(`${scenario.name} starts as described and plays a full day`, () =>
    {
        game.startRun(scenario);
        const { run, building } = state;
        assert.equal(run.day, scenario.day ?? 1);
        assert.equal(run.money, scenario.money ?? constants.START_MONEY);
        assert.equal(building.floors, scenario.floors ?? constants.START_TENANTS.length + 1);
        assert.equal(building.shafts.length, scenario.shafts ?? 1);
        assert.equal(state.cabs.length, scenario.cabs ?? 1);

        playDay(() =>
        {
            for (const cab of state.cabs)
            {
                assert.ok(cab.riders.length + cab.boarding <= state.stats.capacity, 'a cab is over capacity');
                assert.ok(cab.pos.y > -.5 && cab.pos.y < state.building.floors * constants.FLOOR_H, 'a cab left the shaft');
            }
        });
        assert.equal(state.gameState, 'night');
        assert.ok(run.report.trips > 0, 'nobody was delivered');
        assert.ok(Number.isFinite(run.money) && run.rating >= 1 && run.rating <= 5);
        assert.equal(run.report.net, run.report.income - run.report.bills);
        assert.equal(state.crowd.length, 0);

        game.startNextDay();
        assert.equal(state.gameState, 'day');
        assert.equal(run.day, (scenario.day ?? 1) + 1);
    });

test('the same seed plays the same day', () =>
{
    const play = () =>
    {
        LJS.engineObjectsDestroy(); // effects left over from the last day use random numbers too
        seedRandom(7);
        game.startRun(constants.SCENARIOS[4]);
        playDay();
        const { report, money, rating, feed, news } = state.run;
        return structuredClone({ report, money, rating, feed, news });
    };
    const first = play();
    assert.ok(first.report.trips > 0);
    assert.deepEqual(play(), first);
});
