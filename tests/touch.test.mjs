import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addRider, constants, drawPhoneTexts, game, LJS, phone, quietRandom, state } from './helpers.mjs';
import { addFloors } from '../src/building.js';
import { cameraInput, resetView, updateCamera } from '../src/camera.js';
import { currentHint } from '../src/hint.js';
import { phoneInput, phoneLayout } from '../src/phoneState.js';
import { clearFrame, dropGesture, gesture, newGesture, setTouchMode, trackHold, trackTouch } from '../src/pointer.js';
import { towerInput } from '../src/towerInput.js';

const { vec2 } = LJS;
quietRandom();
game.initSave();

// follows a list of [event type, time, ...points], and returns the gesture they made
function follow(...events)
{
    const g = newGesture();
    for (const [type, time, ...points] of events)
        trackTouch(g, 'touch' + type, points, time);
    return g;
}

// the same on the running game, with one frame for each event
function play(...events)
{
    for (const [type, time, ...points] of events)
    {
        trackTouch(gesture, 'touch' + type, points, time);
        trackHold(gesture, time);
        updateCamera();
        phoneInput();
        towerInput();
        cameraInput();
        clearFrame(gesture);
    }
}

function settleCamera()
{
    for (let i = 0; i < 300; ++i)
        updateCamera();
}

// a tower with a finger on it, and where the first cab's lane is on screen at a floor
function startTouch(scenario = constants.SCENARIOS[0])
{
    LJS.mainCanvasSize.set(844, 390);
    setTouchMode(true);
    phoneLayout();
    game.startRun(scenario);
    settleCamera();
    return (floor) => LJS.worldToScreen(vec2(state.cabs[0].pos.x, floor * constants.FLOOR_H + 1));
}

const a = vec2(100, 100), near = vec2(106, 104), far = vec2(100, 160);

test('a finger that lifts where it landed is a tap, even if it wandered a little', () =>
{
    const g = follow(['start', 0, a], ['move', .1, near], ['end', .2]);
    assert.deepEqual([g.tap, g.longTap, g.kind], [near, false, 'none']);
    assert.equal(follow(['start', 0, a], ['end', .5]).longTap, true);
});

test('a finger that moves away drags, and does not tap when it lifts', () =>
{
    const g = follow(['start', 0, a], ['move', .1, far], ['move', .15, vec2(100, 190)]);
    assert.equal(g.kind, 'drag');
    assert.deepEqual([g.moved.x, g.moved.y], [0, 30]);
    trackTouch(g, 'touchmove', [a], .2);
    trackTouch(g, 'touchend', [], .25);
    assert.equal(g.tap, undefined);
});

test('a second finger turns the touch into a pinch, and the last one to lift does nothing', () =>
{
    const g = follow(['start', 0, a], ['start', .05, a, far], ['move', .1, vec2(100, 80), vec2(100, 200)]);
    assert.equal(g.kind, 'pinch');
    assert.equal(g.zoom, 2);
    assert.deepEqual([g.moved.x, g.moved.y], [0, 10]);
    trackTouch(g, 'touchend', [far], .15);
    trackTouch(g, 'touchmove', [a], .2);
    assert.equal(g.kind, 'spent');
    trackTouch(g, 'touchend', [], .25);
    assert.deepEqual([g.tap, g.kind], [undefined, 'none']);
});

test('a touch that the browser takes away, or that began before a menu, does nothing', () =>
{
    assert.equal(follow(['start', 0, a], ['cancel', .1]).tap, undefined);
    const g = follow(['start', 0, a]);
    dropGesture(g);
    trackTouch(g, 'touchend', [], .1);
    assert.equal(g.tap, undefined);
});

test('a finger that stays put becomes a hold', () =>
{
    const g = follow(['start', 1, a]);
    trackHold(g, 1.2);
    assert.equal(g.kind, 'press');
    trackHold(g, 1.4);
    assert.equal(g.kind, 'hold');
});

test('a tap in a shaft queues a stop when it lifts, and the same tap cancels it', () =>
{
    const at = startTouch(), [cab] = state.cabs;
    play(['start', 0, at(3)]);
    assert.deepEqual(cab.stops, []);
    play(['end', .1]);
    assert.deepEqual(cab.stops, [3]);
    play(['start', 1, at(3)], ['end', 1.1]);
    assert.deepEqual(cab.stops, []);
});

test('holding, dragging and pinching never send a cab', () =>
{
    const at = startTouch(), [cab] = state.cabs;
    play(['start', 0, at(3)], ['end', .6]);
    play(['start', 1, at(3)], ['move', 1.1, at(1)], ['end', 1.2]);
    play(['start', 2, at(3)], ['start', 2.05, at(3), at(1)], ['move', 2.1, at(4), at(0)], ['end', 2.2, at(4)], ['end', 2.3]);
    assert.deepEqual(cab.stops, []);
});

test('a pinch zooms about the point between the fingers, and stops at the whole tower', () =>
{
    const at = startTouch();
    resetView(); // the whole tower
    settleCamera();
    const scale = LJS.cameraScale, high = at(4), low = at(2), middle = high.lerp(low, .5);
    const world = LJS.screenToWorld(middle), apart = (k) => [high, low].map((p) => middle.add(p.subtract(middle).scale(k)));
    play(['start', 0, high], ['start', .05, high, low], ['move', .1, ...apart(2)]);
    updateCamera();
    assert.ok(Math.abs(LJS.cameraScale / scale - 2) < .01);
    assert.ok(LJS.screenToWorld(middle).distance(world) < .05, 'the world slid under the fingers');
    play(['move', .2, ...apart(.2)], ['end', .3]);
    updateCamera();
    assert.ok(Math.abs(LJS.cameraScale / scale - 1) < .01);
});

test('dragging a list on the phone scrolls it with the finger, and stops at both ends', () =>
{
    startTouch();
    phone.tab = 'shop';
    drawPhoneTexts();
    const x = phone.x + 100, drag = (from, to) =>
    {
        play(['start', 0, vec2(x, from)], ['move', .1, vec2(x, (from + to) / 2)], ['move', .2, vec2(x, to)], ['end', .3]);
        drawPhoneTexts();
        return phone.scroll.shop;
    };
    assert.ok(Math.abs(drag(300, 100) - 100 / phone.s) < 1e-6);
    assert.equal(drag(100, 380), 0);

    let end = 0;
    for (let i = 0; i < 60; ++i)
        end = drag(380, 0);
    assert.ok(end > 0 && end < phone.contentHeight.shop);
    assert.equal(drag(380, 0), end);
});

test('a finger does nothing while the mouse is in use', () =>
{
    const at = startTouch();
    setTouchMode(false);
    play(['start', 0, at(3)], ['end', .1]);
    assert.deepEqual(state.cabs[0].stops, []);
});

test('a tall tower starts at its lobby, at a size a finger can hit', () =>
{
    for (const scenario of constants.SCENARIOS)
    {
        startTouch(scenario);
        const lobby = LJS.worldToScreen(vec2(0, 0)).y;
        assert.ok(LJS.cameraScale > 14, `${scenario.name} starts at ${LJS.cameraScale}`);
        assert.ok(lobby > 300 && lobby < 390, `the lobby of ${scenario.name} is at ${lobby}`);
    }
});

test('a zoomed view stays where it is when the tower grows', () =>
{
    startTouch();
    const scale = LJS.cameraScale, lobby = LJS.worldToScreen(vec2(0, 0));
    addFloors(3);
    settleCamera();
    assert.ok(Math.abs(LJS.cameraScale - scale) < .01);
    assert.ok(LJS.worldToScreen(vec2(0, 0)).distance(lobby) < .5);

    // also while the view is still easing in from the title
    game.backToAttract();
    settleCamera();
    game.startRun();
    updateCamera();
    addFloors(3);
    settleCamera();
    assert.ok(Math.abs(LJS.cameraScale - scale) < .01, `it settled at ${LJS.cameraScale}`);
});

test('the phone is bigger for a finger on a small screen, and the same for a mouse', () =>
{
    const scale = (touch, width, height) =>
    {
        setTouchMode(touch);
        LJS.mainCanvasSize.set(width, height);
        phoneLayout();
        return +phone.s.toFixed(3);
    };
    assert.deepEqual([scale(false, 667, 375), scale(true, 667, 375)], [.62, .934]);
    assert.deepEqual([scale(false, 844, 390), scale(true, 844, 390)], [.62, 1.083]);
    for (const [width, height] of [[768, 1024], [1024, 768], [1280, 720]])
        assert.equal(scale(true, width, height), scale(false, width, height));
});

test('a tap on a cab\'s letter picks the cab that a tap on a room sends', () =>
{
    startTouch(constants.SCENARIOS[1]);
    phone.tab = 'control';
    const { x, y } = drawPhoneTexts().find(({ text }) => text === 'B');
    play(['start', 0, vec2(phone.x + x * phone.s, phone.y + y * phone.s)], ['end', .1]);
    drawPhoneTexts();
    assert.equal(state.selectedCab, 1);
    const room = LJS.worldToScreen(vec2(state.building.left + 2, 4 * constants.FLOOR_H + 1));
    play(['start', 1, room], ['end', 1.1]);
    assert.deepEqual(state.cabs.map((cab) => cab.stops), [[], [4]]);
});

test('the coaching says tap to a finger and click to a mouse', () =>
{
    startTouch();
    addRider(2, 0);
    LJS.engineStep(300);
    assert.match(currentHint(), /Tap inside the shaft/);
    setTouchMode(false);
    assert.match(currentHint(), /Click inside the shaft/);
});
