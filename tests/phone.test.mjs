import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addRider, constants, game, LJS, phone, quietRandom, setLevels, state, tapPhone } from './helpers.mjs';

const [DAY_ONE] = constants.SCENARIOS, AUTOMATION = constants.SCENARIOS.find(({ id }) => id === 'automation');
quietRandom();
game.initSave();

test('the tabs switch, and opening the feed clears the unread count', () =>
{
    game.startRun(DAY_ONE);
    for (const [label, tab] of [['Upgrades', 'shop'], ['Control', 'control']])
    {
        tapPhone(label);
        assert.equal(phone.tab, tab);
    }
    addRider(2, 0).patience = 0;
    LJS.engineStep(60);
    assert.equal(phone.unread, 1);
    tapPhone('Feed');
    assert.equal(phone.tab, 'feed');
    assert.equal(phone.unread, 0);
});

test('the speed buttons set the game speed', () =>
{
    game.startRun(DAY_ONE);
    for (const speed of [2, 3, 1])
    {
        tapPhone(`${speed}x`);
        assert.equal(state.gameSpeed, speed);
    }
});

test('a price button buys the upgrade, if there is enough money', () =>
{
    game.startRun(DAY_ONE);
    const { cost } = constants.UPGRADES.find(({ id }) => id === 'brakes').levels[0];
    tapPhone('Upgrades');
    state.run.money = cost - 1;
    tapPhone(`$${cost}`);
    assert.equal(state.run.levels.brakes, undefined);

    state.run.money = cost + 1;
    tapPhone(`$${cost}`);
    assert.equal(state.run.levels.brakes, 1);
    assert.equal(state.run.money, 1);
});

test('a cab can only be set to auto with dispatch', () =>
{
    game.startRun(DAY_ONE);
    tapPhone('Control');
    tapPhone('Auto (locked)');
    assert.equal(state.cabs[0].config.mode, 'manual');
    setLevels({ buttons: 1, dispatch: 1 });
    tapPhone('Auto');
    assert.equal(state.cabs[0].config.mode, 'auto');
    tapPhone('Manual');
    assert.equal(state.cabs[0].config.mode, 'manual');
});

test('the zone and algorithm rows set their values', () =>
{
    game.startRun(AUTOMATION);
    const { run, stats } = state;
    tapPhone('Control');
    for (const [label, zone] of [['Low', 'low'], ['High', 'high'], ['All', 'all']])
    {
        tapPhone(label);
        assert.equal(state.cabs[0].config.zone, zone);
    }
    const rows = {
        priority: ['Nearest', 'Longest wait', 'VIP first'],
        parking:  ['Stay put', 'Lobby', 'Middle'],
        dwell:    ['Short', 'Normal', 'Long'],
    };
    for (const [key, labels] of Object.entries(rows))
        for (const value of [2, 1, 0])
        {
            tapPhone(labels[value]);
            assert.equal(run[key], value, labels[value]);
        }
    const short = stats.minDwell;
    tapPhone('Long');
    assert.ok(stats.minDwell > short, 'the doors do not hold for longer');
});

test('switching policy costs money, and is refused without it', () =>
{
    game.startRun(AUTOMATION);
    const { run } = state;
    tapPhone('Control');
    run.money = constants.POLICY_SWITCH_COST - 1;
    tapPhone('Concierge');
    assert.equal(run.policy, 0);
    assert.equal(run.money, constants.POLICY_SWITCH_COST - 1);

    run.money = constants.POLICY_SWITCH_COST;
    tapPhone('Concierge');
    assert.equal(run.policy, 1);
    assert.equal(run.money, 0);
});

test('the night button opens the next day', () =>
{
    game.startRun(DAY_ONE);
    game.finishDay();
    tapPhone('OPEN DAY 2');
    assert.equal(state.run.day, 2);
    assert.equal(state.gameState, 'day');
});
