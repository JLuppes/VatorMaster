import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LJS } from './helpers.mjs';
import { setEffects } from '../src/atmosphere.js';
import { addSlowTime } from '../src/effectsFallback.js';
import { effectsOn, effectsPixelRatio, sunPosition } from '../src/sky.js';

test('turning the effects off caps the canvas at one pixel to a CSS pixel', () =>
{
    const ratios = [1, 1.25, 2, 3];
    assert.deepEqual(ratios.map((ratio) => effectsPixelRatio(true, ratio)), [1, 1.25, 2, 2]);
    assert.deepEqual(ratios.map((ratio) => effectsPixelRatio(false, ratio)), [1, 1, 1, 1]);
});

test('a phone gets fewer pixels with the effects on, and more with them off', () =>
{
    const ratios = [1, 1.25, 2, 3];
    assert.deepEqual(ratios.map((ratio) => effectsPixelRatio(true, ratio, true)), [1, 1.25, 1.5, 1.5]);
    assert.deepEqual(ratios.map((ratio) => effectsPixelRatio(false, ratio, true)), [1, 1.25, 2, 2]);
});

test('slow frames add up, and one good stretch starts the count over', () =>
{
    const total = (...rates) => rates.reduce((sum, fps) => addSlowTime(sum, fps, .5), 0);
    assert.equal(total(30, 35, 39), 1.5);
    assert.equal(total(30, 35, 60, 20), .5);
});

test('turning the effects back on restores everything that turning them off changed', () =>
{
    globalThis.devicePixelRatio = 1.5;
    new LJS.LightSystemPlugin();
    new LJS.PostProcessPlugin();
    const settings = () => [effectsOn(), LJS.postProcess.enabled, LJS.getCanvasPixelRatio()];

    setEffects(false);
    assert.deepEqual(settings(), [false, false, 1]);
    setEffects(true);
    assert.deepEqual(settings(), [true, true, 1.5]);
});

test('the sun crosses the sky by day and the moon rises after dark', () =>
{
    const spots = [[7, .112, .464], [12.55, .38, .84], [18, .643, .476], [19, .691, .355], [19.6, .128, .502], [21.5, .28, .782]];
    for (const [hour, x, y] of spots)
    {
        const sun = sunPosition(hour);
        assert.ok(Math.abs(sun.x - x) < .001 && Math.abs(sun.y - y) < .001, `at ${hour} it was at ${sun.x}, ${sun.y}`);
    }
});
