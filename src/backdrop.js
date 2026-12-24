/*
    Vator Master - the city around the tower
    Sky, sun and moon, clouds, two rows of skyline, and the street. The layout of all of it
    is worked out once from fixed seeds, then drawn each frame in the light of the hour.
*/

import {
    cameraPos, Color, drawRectGradient, drawTile, getCameraSize, hsl, lerp, mod, percent,
    PI, RandomGenerator, time, vec2, WHITE,
} from 'littlejsengine';
import { building, gameState, icons } from './state.js';
import { box, hexColor } from './building.js';

///////////////////////////////////////////////////////////////////////////////
// Hour of the day to light

export const SKY_KEYS =
[
    {h: 0,    top: '#0b1030', low: '#1f2850'},
    {h: 5.5,  top: '#101a42', low: '#2d2f5e'},
    {h: 7,    top: '#4a79b8', low: '#f9c79c'},
    {h: 9,    top: '#4a98d6', low: '#cfeaf2'},
    {h: 16,   top: '#4a98d6', low: '#d6ecee'},
    {h: 18.5, top: '#5c5fa8', low: '#f9ab74'},
    {h: 20,   top: '#1a2056', low: '#74477c'},
    {h: 21.5, top: '#0d1338', low: '#2b2f62'},
    {h: 24,   top: '#0b1030', low: '#1f2850'},
];

export function skyColors(hour)
{
    let i = 0;
    while (i < SKY_KEYS.length - 2 && hour >= SKY_KEYS[i + 1].h)
        ++i;
    const a = SKY_KEYS[i], b = SKY_KEYS[i + 1];
    const t = percent(hour, a.h, b.h);
    return {
        top: hexColor(a.top).lerp(hexColor(b.top), t),
        low: hexColor(a.low).lerp(hexColor(b.low), t),
    };
}

// 0 in full daylight, 1 at full night
export const nightAmount = (hour)=> hour < 12 ? percent(hour, 7.5, 5.5) : percent(hour, 18, 20);

// colors of things outdoors, tinted by the light once per frame however often they are used
const NIGHT_LIGHT = new Color(.34, .38, .62);
let outdoorLight = WHITE;
const outdoorColors = new Map;
export function outdoor(hex)
{
    let color = outdoorColors.get(hex);
    if (!color)
        outdoorColors.set(hex, color = hexColor(hex).multiply(outdoorLight));
    return color;
}

export function setOutdoorLight(night)
{
    outdoorLight = WHITE.lerp(NIGHT_LIGHT, night);
    outdoorColors.clear();
}

///////////////////////////////////////////////////////////////////////////////
// The layout, made once

function makeSkyline(seed, widths, heights, gaps, windowChance)
{
    const random = new RandomGenerator(seed), blocks = [];
    for (let x = -150; x < 150;)
    {
        const w = random.float(...widths), h = random.float(...heights);
        const block = {x, w, h, roof: random.int(4), windows: []};
        for (let wy = 1.6; wy < h - 1; wy += 1.7)
            for (let wx = .8; wx < w - .9; wx += 1.15)
                random.bool(windowChance) && block.windows.push({x: wx, y: wy, lit: random.float()});
        blocks.push(block);
        x += w + random.float(...gaps);
    }
    return blocks;
}

const farSkyline  = makeSkyline(18, [3, 6.5], [8, 20], [-.4, 1.2], 0);
const nearSkyline = makeSkyline(31, [4.5, 8], [5, 16], [.1, 1.4], .62);

const starRandom = new RandomGenerator(77);
const stars = Array.from({length: 80}, ()=> ({pos: vec2(starRandom.float(-70, 70), starRandom.float(14, 100)), size: starRandom.float(.08, .2)}));

const cloudRandom = new RandomGenerator(5);
const clouds = Array.from({length: 9}, ()=> ({x: cloudRandom.float(0, 160), y: cloudRandom.float(16, 75), size: cloudRandom.float(2, 4.5), speed: cloudRandom.float(.15, .5)}));

const carRandom = new RandomGenerator(9);
const cars = Array.from({length: 7}, (_, i)=> ({x: carRandom.float(0, 240), speed: carRandom.float(3, 6), dir: i % 2 ? 1 : -1, color: hsl(carRandom.float(), .42, .5), van: i % 3 === 2}));

const treeRandom = new RandomGenerator(12);
const trees = [];
for (let x = -140; x < 140; x += 9)
    trees.push({x: x + treeRandom.float(-1, 1), size: treeRandom.float(1.9, 2.8)});

///////////////////////////////////////////////////////////////////////////////
// Drawing

export function drawBackdrop(hour)
{
    const view = getCameraSize(), sky = skyColors(hour), night = nightAmount(hour);
    const left = cameraPos.x - view.x / 2, right = cameraPos.x + view.x / 2;
    setOutdoorLight(night);

    drawRectGradient(cameraPos, view.scale(1.15), sky.top, sky.low);
    drawSky(hour, view, night);

    // two rows of city, paler with distance
    const farColor = sky.low.lerp(hexColor('#4a5878'), .2 + night * .12);
    drawSkyline(farSkyline, cameraPos.x * .6, left, right, farColor);
    const nearColor = sky.low.lerp(hexColor('#39466a'), .58 + night * .1);
    drawSkyline(nearSkyline, cameraPos.x * .35, left, right, nearColor, night);

    // haze where the city meets the street
    drawRectGradient(vec2(cameraPos.x, 4), vec2(view.x * 1.1, 8), sky.low.scale(1, 0), sky.low.scale(1, .5));

    drawStreet(left, right, night);
}

function drawSky(hour, view, night)
{
    if (night > 0)
        for (const [i, star] of stars.entries())
            drawTile(star.pos, vec2(star.size), icons.circle, new Color(1, 1, 1, night * (.45 + .4 * Math.sin(time * 1.5 + i))));

    // the sun and moon are far away, so they keep their place in the view
    const unit = view.y / 38;
    const sunT = percent(hour, 5.5, 20);
    if (sunT > 0 && sunT < 1)
    {
        const height = Math.sin(sunT * PI);
        const sun = vec2(cameraPos.x + lerp(-.45, .4, sunT) * view.x, lerp(1, cameraPos.y + view.y * .3, height));
        drawTile(sun, vec2(16 * unit), icons.glow, new Color(1, .88, .6, .55));
        drawTile(sun, vec2(3.2 * unit), icons.circle, new Color(1, lerp(.78, .96, height), lerp(.5, .8, height)));
    }
    if (night > 0)
    {
        const place = gameState === 'title' ? vec2(.44, .37) : vec2(-.4, .2);
        const moon = cameraPos.add(place.multiply(view));
        drawTile(moon, vec2(9 * unit), icons.glow, new Color(.75, .8, 1, .3 * night));
        drawTile(moon, vec2(2.4 * unit), icons.circle, new Color(.97, .95, .88, night));
        drawTile(moon.add(vec2(-.35, .3).scale(unit)), vec2(.6 * unit), icons.circle, new Color(.85, .83, .8, night));
        drawTile(moon.add(vec2(.4, -.35).scale(unit)), vec2(.4 * unit), icons.circle, new Color(.85, .83, .8, night));
    }

    // one solid color each, so the puffs of a cloud do not show through each other
    const sky = skyColors(hour);
    const cloudColor = sky.low.lerp(WHITE, .75).lerp(sky.top.lerp(sky.low, .45), night * .9), cloudShade = cloudColor.lerp(sky.top, .16);
    for (const {x: startX, y, size, speed} of clouds)
    {
        const x = mod(startX + time * speed, 160) - 80;
        const puff = (dx, dy, w, h, color)=> drawTile(vec2(x + dx * size, y + dy * size), vec2(w * size, h * size), icons.circle, color);
        puff(0, -.06, 2.3, .5, cloudShade);
        puff(-.5, .1, .9, .62, cloudColor);
        puff(.02, .22, 1.05, .9, cloudColor);
        puff(.58, .08, .8, .55, cloudColor);
        puff(0, .02, 2.1, .4, cloudColor);
    }
}

function drawSkyline(blocks, shift, left, right, color, night)
{
    const dark = color.lerp(hexColor('#1c2440'), .2);
    const unlit = color.lerp(WHITE, .13), warm = new Color(1, .84, .52, .85), cool = new Color(.78, .88, 1, .6);
    for (const block of blocks)
    {
        const {w, h, roof} = block, x = block.x + shift;
        if (x > right || x + w < left)
            continue;

        box(x, 0, w, h, color);
        if (roof === 1)
            box(x + w * .2, h, w * .6, 1.3, color);
        else if (roof === 2)
            box(x + w * .5, h, .14, 3, color);
        else if (roof === 3)
        {
            // a water tank on legs
            box(x + w * .3, h, .1, .7, color);
            box(x + w * .3 + 1, h, .1, .7, color);
            box(x + w * .3 - .15, h + .6, 1.4, 1.1, color);
        }
        if (night === undefined)
            continue;

        box(x + w - .5, 0, .5, h, dark); // the side away from the light
        for (const window of block.windows)
            window.x < w - 1.1 && box(x + window.x, window.y, .5, .8,
                window.lit < night * .55 ? (window.lit < .1 ? cool : warm) : unlit);
    }
}

function drawStreet(left, right, night)
{
    const width = right - left + 2, x0 = left - 1;

    // pavement on both sides with curbs, the near side runs on past the bottom of the view
    box(x0, -1.1, width, 1.1, outdoor('#a9a59c'));
    box(x0, -.12, width, .12, outdoor('#c4bfb3'));
    box(x0, -1.25, width, .2, outdoor('#77746f'));
    box(x0, -4.8, width, 3.55, outdoor('#474b56'));
    box(x0, -60, width, 55.2, outdoor('#8f8c86'));
    box(x0, -5, width, .2, outdoor('#c4bfb3'));
    for (let x = Math.floor(left / 3) * 3; x < right; x += 3)
        box(x, -1.1, .05, 1, outdoor('#918d85'));
    for (let x = Math.floor(left / 5) * 5; x < right; x += 5)
        box(x, -3.08, 2.2, .12, outdoor('#d9d2b0'));

    // trees and lamps, except where the tower stands
    const besideTower = (x, margin)=> x < building.left - margin || x > building.right + margin;
    const treesInView = trees.filter(({x})=> x > left - 3 && x < right + 3 && besideTower(x, 3.4));
    for (const {x, size} of treesInView)
    {
        drawTile(vec2(x, -.05), vec2(size * 1.2, .35), icons.circle, new Color(.1, .12, .2, .3));
        box(x - .13, 0, .26, 1.7, outdoor('#5b4636'));
    }
    for (const {x, size} of treesInView)
    {
        drawTile(vec2(x, size * .55 + 1.1), vec2(size * 1.15, size), icons.circle, outdoor('#35694a'));
        drawTile(vec2(x - size * .24, size * .5 + 1.25), vec2(size * .72), icons.circle, outdoor('#447d54'));
        drawTile(vec2(x + size * .14, size * .78 + 1.2), vec2(size * .74), icons.circle, outdoor('#5a9a60'));
    }
    for (let x = -135.5; x < 140; x += 18)
    {
        if (x < left - 5 || x > right + 5 || !besideTower(x, 2.4))
            continue;
        box(x - .07, 0, .14, 4, outdoor('#3a3f4c'));
        box(x - .17, 0, .34, .5, outdoor('#3a3f4c'));
        box(x - .07, 3.9, 1, .12, outdoor('#3a3f4c'));
        box(x + .55, 3.74, .6, .18, night > .2 ? hexColor('#ffe9b0') : outdoor('#d8d6cc'));
        if (night > 0)
        {
            drawTile(vec2(x + .85, 3.7), vec2(5), icons.glow, new Color(1, .84, .5, .55 * night));
            drawTile(vec2(x + .85, -.5), vec2(8, 1.7), icons.glow, new Color(1, .84, .5, .5 * night));
        }
    }

    // the far lane drives right, the near lane left
    for (const farLane of [true, false])
        for (const car of cars)
            if (car.dir > 0 === farLane)
                drawCar(car, left, right, night);
}

function drawCar({x: startX, speed, dir, color, van}, left, right, night)
{
    const x = mod(startX + dir * time * speed, 240) - 120, y = dir > 0 ? -2.55 : -4.25;
    if (x < left - 6 || x > right + 6)
        return;
    const body = color.multiply(outdoorLight), glass = outdoor('#bfe0ea');
    const part = (dx, dy, w, h, c)=> box(dir > 0 ? x + dx : x - dx - w, y + dy, w, h, c);

    drawTile(vec2(x, y + .02), vec2(3.3, .4), icons.circle, new Color(.05, .06, .12, .35));
    part(-1.4, .22, 2.8, .52, body);
    part(-1.4, .22, 2.8, .14, body.scale(.72, 1));
    if (van)
    {
        part(-1.4, .7, 2.1, .72, body);
        part(.05, .8, .55, .42, glass);
    }
    else
    {
        part(-.85, .7, 1.5, .5, body);
        part(-.72, .74, .58, .36, glass);
        part(-.04, .74, .58, .36, glass);
    }
    for (const dx of [-.85, .85])
    {
        drawTile(vec2(x + dx, y + .22), vec2(.58), icons.circle, outdoor('#1d2029'));
        drawTile(vec2(x + dx, y + .22), vec2(.24), icons.circle, outdoor('#a4a8b2'));
    }
    part(-1.44, .5, .12, .16, hexColor('#e5533d'));
    part(1.32, .48, .12, .18, hexColor('#fff1c4'));
    if (night > 0)
        drawTile(vec2(x + dir * 2.7, y + .4), vec2(3.6, 1.1), icons.glow, new Color(1, .9, .72, .5 * night));
}
