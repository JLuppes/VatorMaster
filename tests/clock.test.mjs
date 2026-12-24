import { test } from 'node:test';
import assert from 'node:assert/strict';
import { constants, game, state } from './helpers.mjs';
import { rushLabel } from '../src/clock.js';

test('the clock names each part of the day', () =>
{
    game.startRun(constants.SCENARIOS[0]);
    const labels = [[7, 'MORNING RUSH'], [7.4, 'MORNING RUSH'], [9.99, 'MORNING RUSH'], [10, 'STEADY'], [11.49, 'STEADY'],
        [11.5, 'LUNCH RUSH'], [13.99, 'LUNCH RUSH'], [14, 'STEADY'], [16.49, 'STEADY'], [16.5, 'EVENING RUSH'],
        [18.9, 'EVENING RUSH'], [19, 'CLOSING UP']];
    for (const [hour, label] of labels)
        assert.equal(rushLabel(hour), label, `at ${hour}`);

    state.setGameState('night');
    assert.equal(rushLabel(8), 'CLOSED');
});
