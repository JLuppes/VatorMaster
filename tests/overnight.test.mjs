import { test } from 'node:test';
import assert from 'node:assert/strict';
import { constants, game, quietRandom, state } from './helpers.mjs';

const [DAY_ONE, TWO_CABS] = constants.SCENARIOS, SKYLINE = constants.SCENARIOS.at(-1);
quietRandom();
game.initSave();

const roomColumns = () => state.building.columns.filter((column) => column.kind === 'room');

// ends each day at once, with books the board likes, until the night after this day
function skipToNight(day)
{
    while (true)
    {
        Object.assign(state.run, { rating: 5, money: 1e5 });
        game.finishDay();
        assert.equal(state.gameState, 'night');
        if (state.run.day >= day)
            return;
        game.startNextDay();
    }
}

test('the second night adds a floor, with a queue in every shaft and a line of news', () =>
{
    game.startRun(DAY_ONE);
    skipToNight(1);
    const { building, run } = state, { floors } = building;
    assert.deepEqual(run.news, []);

    game.startNextDay();
    skipToNight(2);
    assert.equal(building.floors, floors + 1);
    for (const shaft of building.shafts)
        assert.equal(shaft.queues.length, floors + 1);
    for (const column of roomColumns())
        assert.ok(column.cells[floors].type);
    assert.equal(run.news.length, 1);
    assert.match(run.news[0], new RegExp(`^Floor ${floors} opened`));
});

test('the third night brings the VIPs and a penthouse at the top', () =>
{
    game.startRun(DAY_ONE);
    skipToNight(2);
    assert.equal(state.run.vipsArrived, false);
    game.startNextDay();
    skipToNight(3);
    assert.equal(state.run.vipsArrived, true);
    assert.ok(roomColumns().some((column) => column.cells.at(-1).type === 'penthouse'));
});

test('the eighth night widens the tower by a room on each side', () =>
{
    game.startRun(DAY_ONE);
    skipToNight(7);
    const { building } = state, before = building.columns.length, { left, right } = building;
    game.startNextDay();
    skipToNight(8);
    assert.equal(building.columns.length, before + 2);
    assert.equal(building.columns[0].kind, 'room');
    assert.equal(building.columns.at(-1).kind, 'room');
    assert.equal(building.left, left - constants.ROOM_W);
    assert.equal(building.right, right + constants.ROOM_W);
    for (const column of roomColumns())
        assert.equal(column.cells.length, building.floors);
});

test('the tower stops growing at its tallest', () =>
{
    game.startRun(SKYLINE);
    skipToNight(SKYLINE.day + 9);
    assert.equal(state.building.floors, constants.MAX_FLOORS);
    for (const column of roomColumns())
        assert.equal(column.cells.length, constants.MAX_FLOORS);
});

test('a tenant with enough bad reviews moves out, and counts start over', () =>
{
    game.startRun(DAY_ONE);
    const [, bad, few, passable] = roomColumns()[0].cells;
    Object.assign(bad,      { reviews: 5, starSum: 5 * 1.8 });
    Object.assign(few,      { reviews: 4, starSum: 4 });
    Object.assign(passable, { reviews: 5, starSum: 5 * 2 });
    const { name } = bad, stayed = [few.name, passable.name];
    skipToNight(1);
    assert.equal(bad.type, undefined);
    assert.ok(state.run.news.some((line) => line.startsWith(`${name} on floor 1 moved out`)));
    assert.deepEqual([few.name, passable.name], stayed);
    for (const room of [bad, few, passable])
        assert.deepEqual([room.reviews, room.starSum], [0, 0]);
});

test('a vacant room only fills when the building has a good name', () =>
{
    for (const [rating, fills] of [[2.79, false], [2.8, true]])
    {
        game.startRun(DAY_ONE);
        const room = roomColumns()[0].cells[2];
        room.type = undefined;
        state.run.rating = rating;
        game.finishDay();
        assert.equal(!!room.type, fills, `rating ${rating}`);
        assert.equal(state.run.news.length, fills ? 1 : 0);
    }
});

test('cabs are rebuilt in the lobby of the same lanes with their settings kept', () =>
{
    game.startRun(TWO_CABS);
    const before = [...state.cabs];
    Object.assign(before[0].config, { mode: 'auto', zone: 'low' });
    before[1].config.zone = 'high';
    before[1].pos.y = constants.FLOOR_H;
    skipToNight(1);
    assert.equal(state.cabs.length, 2);
    state.cabs.forEach((cab, i) =>
    {
        assert.notEqual(cab, before[i]);
        assert.equal(cab.pos.x, before[i].pos.x);
        assert.equal(cab.pos.y, 0);
    });
    assert.deepEqual(state.cabs.map((cab) => cab.config), [{ mode: 'auto', zone: 'low' }, { mode: 'manual', zone: 'high' }]);
});
