import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addRider, constants, game, LJS, quietRandom, setLevels, state, stopsMade } from './helpers.mjs';

const [DAY_ONE, TWO_CABS] = constants.SCENARIOS;
const DISPATCH = { buttons: 1, dispatch: 1 };
quietRandom();
game.initSave();

function start(levels = {}, scenario = DAY_ONE)
{
    game.startRun(scenario);
    setLevels(levels);
    return state.cabs;
}

// a cab waiting at a floor with its doors shut
function sendTo(cab, floor)
{
    cab.command(floor);
    assert.deepEqual(stopsMade(cab, 660), [floor]);
    assert.equal(cab.state, 'idle');
}

test('without Cab Buttons a cab makes its stops in click order', () =>
{
    const [cab] = start();
    for (const floor of [3, 1, 2])
        cab.command(floor);
    assert.deepEqual(stopsMade(cab, 1500), [3, 1, 2]);
});

test('with Cab Buttons a cab sorts its stops into one sweep', () =>
{
    const [cab] = start({ buttons: 1 });
    for (const floor of [5, 1, 3])
        cab.command(floor);
    assert.deepEqual(stopsMade(cab, 1500), [1, 3, 5]);
});

test('riders press their own floor once there are Cab Buttons', () =>
{
    for (const buttons of [0, 1])
    {
        const [cab] = start({ buttons });
        const rider = addRider(0, 4);
        assert.deepEqual(stopsMade(cab, 900), buttons ? [0, 4] : [0]);
        assert.equal(cab.riders.includes(rider), !buttons);
        assert.equal(state.run.today.trips, buttons);
    }
});

test('clicking a stop again cancels it', () =>
{
    const [cab] = start();
    for (const floor of [3, 1, 3])
        cab.command(floor);
    assert.deepEqual(stopsMade(cab, 900), [1]);
});

test('a cab cancelled between floors settles at one with its doors shut', () =>
{
    const [cab] = start();
    cab.command(5);
    LJS.engineStep(60);
    assert.equal(cab.atFloor, false);
    cab.command(5);
    assert.deepEqual(stopsMade(cab, 300), []);
    assert.equal(cab.state, 'idle');
    assert.equal(cab.doorOpen, 0);
    assert.equal(cab.atFloor, true);
    assert.ok(cab.floorNow < 5, 'it went on to the cancelled floor');
});

test('clicking the floor a cab is at opens the doors and queues nothing', () =>
{
    const [cab] = start();
    cab.command(0);
    assert.deepEqual(cab.stops, []);
    assert.deepEqual(stopsMade(cab, 60), [0]);
    assert.equal(cab.state, 'open');
    cab.command(0);
    assert.deepEqual(cab.stops, []);
});

test('with lanterns people only board a cab going their way', () =>
{
    for (const lanterns of [0, 1])
    {
        const [cab] = start({ lanterns });
        const down = addRider(2, 0), up = addRider(2, 5);
        cab.command(2);
        cab.command(5);
        assert.deepEqual(stopsMade(cab, 900), [2, 5]);
        assert.equal(down.state, lanterns ? 'queue' : 'ride');
        assert.equal(state.run.today.trips, 1, 'the rider going up was not delivered');
        assert.equal(state.crowd.includes(up), false);
    }
});

test('an auto cab answers a call and delivers it alone', () =>
{
    const [cab] = start(DISPATCH);
    cab.config.mode = 'auto';
    addRider(3, 0);
    assert.deepEqual(stopsMade(cab, 1200), [3, 0]);
    assert.equal(state.run.today.trips, 1);
});

test('an auto cab drops a call when the rider gives up', () =>
{
    const [cab] = start(DISPATCH);
    cab.config.mode = 'auto';
    const rider = addRider(5, 0);
    LJS.engineStep(60);
    assert.deepEqual(cab.stops, [5]);
    rider.patience = 0;
    assert.deepEqual(stopsMade(cab, 600), []);
    assert.deepEqual(cab.stops, []);
    assert.equal(state.run.today.quits, 1);
});

test('group control keeps two cabs from taking the same call', () =>
{
    for (const group of [0, 1])
    {
        const cabs = start({ ...DISPATCH, group }, TWO_CABS);
        for (const cab of cabs)
            cab.config.mode = 'auto';
        addRider(3, 0);
        let framesShared = 0;
        for (let i = 0; i < 1200; ++i)
        {
            LJS.engineStep(1);
            cabs.every((cab) => cab.stops.includes(3)) && ++framesShared;
        }
        assert.equal(framesShared > 0, !group);
        assert.equal(state.run.today.trips, 1);
    }
});

test('a low cab leaves the high floors to the high cab', () =>
{
    const [low, high] = start({ ...DISPATCH, tuning: 1 }, TWO_CABS);
    low.config.mode = high.config.mode = 'auto';
    low.config.zone = 'low';
    high.config.zone = 'high';
    addRider(5, 0);
    for (let i = 0; i < 1500; ++i)
    {
        LJS.engineStep(1);
        assert.equal(low.pos.y, 0, 'the low cab moved');
    }
    assert.equal(state.run.today.trips, 1);
});

test('a high cab leaves the low floors alone but still takes the lobby', () =>
{
    const [cab] = start({ ...DISPATCH, tuning: 1 });
    cab.config.mode = 'auto';
    cab.config.zone = 'high';
    sendTo(cab, 5);
    const ignored = addRider(2, 0);
    assert.deepEqual(stopsMade(cab, 300), []);
    assert.equal(ignored.state, 'queue');
    addRider(0, 5);
    assert.equal(stopsMade(cab, 600)[0], 0);
});

test('call priority decides which call an auto cab takes first', () =>
{
    const firstStop = (priority, vip) =>
    {
        const [cab] = start({ ...DISPATCH, tuning: 1 });
        state.run.priority = priority;
        addRider(5, 0, { vip });
        LJS.engineStep(120);
        addRider(1, 0);
        LJS.engineStep(60);
        cab.config.mode = 'auto'; // only now, so it chooses between both calls
        return stopsMade(cab, 600)[0];
    };
    assert.equal(firstStop(0, true), 1, 'nearest');
    assert.equal(firstStop(1, false), 5, 'longest wait');
    assert.equal(firstStop(2, true), 5, 'VIP first');
    assert.equal(firstStop(2, false), 1, 'VIP first, without a VIP');
});

test('an idle auto cab parks where it is told', () =>
{
    ['stay put', 'lobby', 'middle'].forEach((name, parking) =>
    {
        const [cab] = start({ ...DISPATCH, tuning: 1 });
        cab.config.mode = 'auto';
        sendTo(cab, 5);
        state.run.parking = parking;
        assert.deepEqual(stopsMade(cab, 720), []);
        assert.equal(cab.floorNow, [5, 0, state.building.floors >> 1][parking], name);
        assert.equal(cab.state, 'idle');
    });
});
