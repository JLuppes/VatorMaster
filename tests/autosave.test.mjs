import { test } from 'node:test';
import assert from 'node:assert/strict';
import { constants, game, playDay, progress, state, store } from './helpers.mjs';
import { getSaveData } from '../src/lib/menus.js';
import { getSavedRun } from '../src/savedRun.js';

game.initSave();
const stored = () => JSON.parse(store.get('VatorMaster')).run;
const books = () => JSON.parse(JSON.stringify({
    ...state.run, report: undefined, news: undefined, scenario: state.run.scenario.id,
    stats: state.stats, floors: state.building.floors, left: state.building.left, right: state.building.right,
    columns: state.building.columns.map((c) => c.kind === 'shaft' ?
        [c.x, c.shaft.id, c.shaft.x, c.shaft.cabCount] :
        [c.x, c.cells.map((r) => [r.type ?? null, r.name, r.seed, r.floor, r.starSum, r.reviews])]),
    cabs: state.cabs.map((cab) => [cab.index, cab.pos.x, cab.pos.y, cab.config]),
}));

for (const scenario of constants.SCENARIOS)
    test(`${scenario.name} continues from the start of the next day`, () =>
    {
        game.startRun(scenario);
        playDay();
        assert.equal(state.gameState, 'night');
        state.cabs[0].config.zone = 'low';
        state.run.dwell = 2;
        progress.computeStats();
        game.startNextDay();
        const before = books();

        // play on so the live run moves away from the save, then load what is in storage
        playDay();
        getSaveData().run = stored();
        game.continueRun();
        assert.deepEqual(books(), before);
        assert.equal(state.gameState, 'day');
        assert.equal(state.crowd.length, 0);

        // and it is playable
        playDay();
        assert.equal(state.gameState, 'night');
        assert.ok(state.run.report.trips > 0);
    });

test('a cab bought at night is in the next save', () =>
{
    game.startRun(constants.SCENARIOS[0]);
    game.finishDay();
    state.run.money = 1e5;
    progress.buyUpgrade(constants.UPGRADES.find((up) => up.id === 'addCab'));
    game.startNextDay();
    getSaveData().run = stored();
    game.continueRun();
    assert.equal(state.cabs.length, 2);
});

test('no saved run means nothing to continue', () =>
{
    getSaveData().run = undefined;
    assert.equal(getSavedRun(), undefined);
    getSaveData().run = null;
    assert.equal(getSavedRun(), undefined);
});

test('a damaged saved run is ignored', () =>
{
    game.startRun(constants.SCENARIOS[5]);
    const good = JSON.stringify(stored());
    getSaveData().run = JSON.parse(good);
    assert.ok(getSavedRun());

    const damage = {
        'not an object':      () => 'lots',
        'a list':             () => [],
        'other version':      (s) => { s.version = 99; },
        'unknown level':      (s) => { s.scenario = 'nowhere'; },
        'no money':           (s) => { s.money = null; },
        'rating too high':    (s) => { s.rating = 50; },
        'already fired':      (s) => { s.strikes = 3; },
        'day before start':   (s) => { s.day = 1; },
        'unknown upgrade':    (s) => { s.levels.jetpack = 1; },
        'level too high':     (s) => { s.levels.cables = 9; },
        'inherited upgrade':  (s) => { s.levels.toString = 1; },
        'unknown policy':     (s) => { s.policy = 7; },
        'too many floors':    (s) => { s.floors = 1e6; },
        'missing floor':      (s) => { s.columns[0].cells.pop(); },
        'unknown tenant':     (s) => { s.columns[0].cells[1].type = 'constructor'; },
        'no shafts':          (s) => { s.columns = s.columns.filter((c) => c.kind === 'room'); },
        'no rooms':           (s) => { s.columns = s.columns.filter((c) => c.kind === 'shaft'); },
        'shaft too wide':     (s) => { s.columns.find((c) => c.kind === 'shaft').cabCount = 40; },
        'missing cab config': (s) => { s.cabConfigs.pop(); },
        'broken review':      (s) => { s.feed = [{ name: 'A' }]; },
    };
    for (const [name, change] of Object.entries(damage))
    {
        const save = JSON.parse(good);
        getSaveData().run = change(save) ?? save;
        assert.equal(getSavedRun(), undefined, name);
    }
    for (const key of Object.keys(JSON.parse(good)))
    {
        const save = JSON.parse(good);
        delete save[key];
        getSaveData().run = save;
        assert.equal(getSavedRun(), undefined, `without ${key}`);
    }
});
