/*
    Vator Master - fingers
    Whether the player is using a finger or a mouse, and what the fingers are doing. The mouse is
    read straight from the engine, where a press acts at once. A finger has to be watched until it
    lifts or moves, as the first finger of a pinch or a drag looks just like a tap.
*/

import { isTouchDevice, mainCanvas, mainCanvasSize, vec2 } from 'littlejsengine';

export let touchMode = false;   // the last pointer used was a finger, everything made for touch goes by this
export let handheld = false;    // a phone or tablet, not a laptop that also has a touch screen

const SLOP = 10;                // pixels a finger can wander and still be a tap
const HOLD_TIME = .35;          // seconds until a finger that stays put is asking about what is under it

///////////////////////////////////////////////////////////////////////////////
// Working out the gesture, without a page so that tests can run it

export const newGesture = ()=>
({
    kind: 'none',       // press, hold, drag, pinch, or spent when the rest of it means nothing
    from: vec2(),       // where it began, in screen pixels, between the fingers for a pinch
    pos: vec2(),        // where it is now
    since: 0,           // when it began, in seconds
    spread: 0,          // how far apart the fingers of a pinch are
    fingers: 0,

    // since the last frame
    tap: undefined,     // where a finger lifted without having moved
    longTap: false,     // it was down long enough to be a hold
    moved: vec2(),
    zoom: 1,
});

export const gesture = newGesture();

function begin(g, kind, pos, time)
{
    g.kind = kind;
    g.from = g.pos = pos;
    g.since = time;
}

// a touch event: its type, where the fingers still down are, and when it came
export function trackTouch(g, type, points, time)
{
    const fingers = points.length, changed = fingers !== g.fingers;
    g.fingers = fingers;
    if (type === 'touchcancel')
        g.kind = fingers ? 'spent' : 'none';
    else if (!fingers)
    {
        if (g.kind === 'press' || g.kind === 'hold')
        {
            g.tap = g.pos;
            g.longTap = time - g.since >= HOLD_TIME;
        }
        g.kind = 'none';
    }
    else if (type === 'touchstart' && fingers === 1)
        begin(g, 'press', points[0], time);
    else if (g.kind === 'spent')
        return;
    else if (fingers > 1)
    {
        const [a, b] = points, middle = a.lerp(b, .5), spread = Math.max(a.distance(b), 1);
        if (g.kind !== 'pinch')
            begin(g, 'pinch', middle, time);
        else if (!changed)
        {
            g.zoom *= spread / g.spread;
            g.moved = g.moved.add(middle.subtract(g.pos));
        }
        g.pos = middle;
        g.spread = spread;
    }
    else if (g.kind === 'pinch')
        g.kind = 'spent'; // the finger left over is not a drag
    else
    {
        if (g.kind === 'drag')
            g.moved = g.moved.add(points[0].subtract(g.pos));
        else if (points[0].distance(g.from) > SLOP)
            g.kind = 'drag';
        g.pos = points[0];
    }
}

// once a frame before the gesture is read
export function trackHold(g, time)
{
    if (g.kind === 'press' && time - g.since >= HOLD_TIME)
        g.kind = 'hold';
}

// once a frame after it is read
export function clearFrame(g)
{
    g.tap = undefined;
    g.longTap = false;
    g.moved = vec2();
    g.zoom = 1;
}

// fingers already down when a menu opens do nothing after it closes
export function dropGesture(g)
{
    clearFrame(g);
    if (g.kind !== 'none')
        g.kind = 'spent';
}

///////////////////////////////////////////////////////////////////////////////
// The page's events

const seconds = (event)=> event.timeStamp / 1000;
export const secondsNow = ()=> performance.now() / 1000;

function touchPoints(event)
{
    const rect = mainCanvas.getBoundingClientRect(), scale = mainCanvasSize.x / rect.width;
    return [...event.touches].map(t=> vec2(t.clientX - rect.left, t.clientY - rect.top).scale(scale));
}

export function setTouchMode(on)
{
    if (on !== touchMode)
        dropGesture(gesture);
    touchMode = on;
}

// a phone, by its short side, and not a tablet, which is roomy enough either way up
export const isPhone = ()=> handheld && Math.min(screen.width, screen.height) < 600;

export function initPointer()
{
    // a laptop's main pointer is its mouse or trackpad, even with a touch screen
    handheld = touchMode = isTouchDevice && matchMedia('(pointer: coarse)').matches;
    document.documentElement.classList.toggle('handheld', handheld); // for the menus' CSS in index.html

    // seen on the way down, as the menus keep their events to themselves, and before the engine reads a click
    const early = {capture: true, passive: true};
    addEventListener('touchstart', ()=> setTouchMode(true), early);
    addEventListener('wheel', ()=> setTouchMode(false), early);
    for (const type of ['pointerdown', 'pointermove'])
        addEventListener(type, (event)=>
        {
            // A press by a mouse or pen, or a mouse that moved. The browser also repeats a resting mouse's position
            // when the page changes, which is not the player's hand.
            const {pointerType, movementX, movementY} = event;
            if (type === 'pointerdown' ? pointerType !== 'touch' : pointerType === 'mouse' && (movementX || movementY))
                setTouchMode(false);
        }, early);

    // the menus stop these on the way up, so only fingers that landed on the game are followed
    for (const type of ['touchstart', 'touchmove', 'touchend', 'touchcancel'])
        document.addEventListener(type, (event)=> trackTouch(gesture, type, touchPoints(event), seconds(event)));
}

// true while a finger rests on the screen without having moved
export const fingerRests = ()=> gesture.kind === 'press' || gesture.kind === 'hold';
