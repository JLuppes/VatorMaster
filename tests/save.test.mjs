import { test } from 'node:test';
import assert from 'node:assert/strict';
import { game, store } from './helpers.mjs';
import { getBestScore, getSaveData, submitBestScore } from '../src/lib/menus.js';

// The save is read from storage once per page load, so the unreadable save comes first,
// and the later cases put the bad value where a loaded save would have it.
test('an unreadable save falls back to no record', () =>
{
    store.set('VatorMaster', '{not json');
    game.initSave();
    assert.equal(getBestScore(), 0);
});

test('a missing best score is no record, and a real one is kept', () =>
{
    assert.equal(getSaveData().bestScore, undefined);
    game.initSave();
    assert.equal(getBestScore(), 0);

    assert.equal(submitBestScore(12), true);
    game.initSave();
    assert.equal(getBestScore(), 12);
    assert.equal(JSON.parse(store.get('VatorMaster')).bestScore, 12);
});

test('a malformed best score starts over at zero', () =>
{
    for (const bad of [-5, 2.5, 1e300, null, 'lots', [3], { days: 3 }])
    {
        getSaveData().bestScore = bad;
        game.initSave();
        assert.equal(getBestScore(), 0, JSON.stringify(bad));
        assert.equal(submitBestScore(1), true);
    }
});
