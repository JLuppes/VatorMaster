/*
    Vator Master - the tower
    Draws the cutaway view: the rooms, slabs, walls, roof and shafts, and the light that keeps
    them readable at night. roomView.js draws each room.
*/

import {
    cameraScale, clamp, Color, drawRect, drawText, drawTile, lerp, max, PI, time, timeReal, vec2,
} from 'littlejsengine';
import { building, cabs, icons, stats } from './state.js';
import { CAB_H, CAB_W, FLOOR_H, LANE_W, ROOM_W, SLAB } from './constants.js';
import { floorLabel, floorY, laneX, longestWait } from './building.js';
import { box, hexColor, isFarView, isOnScreenBox, label, shade } from './draw.js';
import { drawRoom, drawRoomFar, roomDarkness } from './roomView.js';
import { duskAmount, mood, outdoor } from './sky.js';

const POCHE = '#252b3a';        // cut walls and slabs, one dark ink like a section drawing
const FLOOR_NUMBER_PIXELS = 10; // the smallest a floor number gets on screen

export function drawTower()
{
    const left = building.left, right = building.right;
    const top = floorY(building.floors);
    const light = {hour: mood.hour, night: mood.night, ...mood.sky, walls: new Map, farWalls: new Map}; // see roomColors
    const poche = hexColor(POCHE);

    drawRoof(left, right, top);

    // every floor's rooms
    const draw = isFarView() ? drawRoomFar : drawRoom;
    building.columns.forEach((column, i)=>
    {
        // a room left of a shaft keeps its last few steps free for the queue and the hall fixtures
        const landing = building.columns[i + 1]?.kind === 'shaft';
        if (column.kind === 'room')
            for (let floor = 0; floor < building.floors; ++floor)
                if (isOnScreenBox(column.x, floorY(floor), column.w, FLOOR_H))
                    draw(column.cells[floor], column.x, floorY(floor), light, landing);
    });

    // the low sun warms the side it sets on
    const dusk = duskAmount(mood.hour);
    if (dusk > 0)
        drawTile(vec2((left + right) / 2, top / 2), vec2(top, right - left), icons.fade, new Color(1, .5, .2, .34 * dusk), PI / 2);

    // floor slabs stop at the shafts, a soft shadow under each gives the rooms some depth
    for (const column of building.columns)
        if (column.kind === 'room')
        {
            for (let floor = 0; floor <= building.floors; ++floor)
            {
                const y = floorY(floor);
                if (!isOnScreenBox(column.x, y - 1, column.w, 2))
                    continue;
                if (floor)
                    shade(column.x, y - SLAB - .7, column.w, .7, hexColor('#14142950'));
                box(column.x, y - SLAB, column.w, SLAB, poche);
            }
            box(column.x - .07, 0, .14, top, poche);
            box(column.x + column.w - .07, 0, .14, top, poche);
        }

    for (const shaft of building.shafts)
        drawShaft(shaft, top);

    // stone outer walls, with a course at every floor
    for (const x of [left - .5, right])
    {
        box(x, 0, .5, top, outdoor('#b9aa92').lerp(hexColor('#ff9b5c'), x < 0 ? 0 : dusk * .8));
        box(x < 0 ? left - .1 : right, 0, .1, top, poche);
        for (let floor = 0; floor <= building.floors; ++floor)
            box(x - .06, floorY(floor) - SLAB, .62, SLAB, outdoor('#d2c4aa'));
    }

    // text is slow to draw, and a number grows past its floor when the view is small
    const reach = max(1, FLOOR_NUMBER_PIXELS / cameraScale);
    for (let floor = 0; floor < building.floors; ++floor)
        if (isOnScreenBox(left - 1.35 - reach, floorY(floor) + 1.35 - reach, reach * 2, reach * 2))
            drawFloorNumber(floor, hexColor('#fff'));
}

export function drawFloorNumber(floor, color)
{
    label(floorLabel(floor), building.left - 1.35, floorY(floor) + 1.35, 1, color, FLOOR_NUMBER_PIXELS);
}

function drawRoof(left, right, top)
{
    // cornice and parapet
    box(left - .7, top - .05, right - left + 1.4, .3, outdoor('#d2c4aa'));
    box(left - .5, top + .25, right - left + 1, .35, outdoor('#a39479'));

    // a machine room over each shaft, its wheels turn with the cabs
    for (const shaft of building.shafts)
    {
        const x = shaft.x - shaft.w / 2 - .1, w = shaft.w + .2;
        box(x, top + .5, w, 1.7, outdoor('#6c7384'));
        box(x - .15, top + 2.2, w + .3, .2, outdoor('#4a5060'));
        box(x + .15, top + .62, w - .3, 1.42, hexColor(POCHE));
        for (const cab of shaft.cabs)
        {
            const wheel = vec2(cab.pos.x, top + 1.33);
            drawTile(wheel, vec2(1.15), icons.ring, hexColor('#c9a86b'));
            for (let spoke = 0; spoke < 2; ++spoke)
                drawRect(wheel, vec2(.95, .1), hexColor('#c9a86b'), cab.pos.y / .57 + spoke * PI / 2);
        }
    }

    // an antenna with a warning light
    box(left + 1.2, top + .5, .12, 3.2, outdoor('#4a5060'));
    box(left + .9, top + 2.4, .72, .08, outdoor('#4a5060'));
    const blink = max(0, Math.sin(time * 3));
    drawTile(vec2(left + 1.26, top + 3.8), vec2(.24), icons.circle, hexColor('#c9402f'));
    drawTile(vec2(left + 1.26, top + 3.8), vec2(1.4), icons.glow, new Color(1, .35, .28, .8 * blink));
}

///////////////////////////////////////////////////////////////////////////////
// Shafts and their queues

function drawShaft(shaft, top)
{
    const left = shaft.x - shaft.w / 2, far = isFarView();
    box(left, 0, shaft.w, top, hexColor('#1a1f2d'));

    // rails, one pair a lane, and a lighter strip down the middle of each
    for (let lane = 0; lane < shaft.cabCount; ++lane)
    {
        const x = laneX(shaft, lane);
        box(x - CAB_W / 2, 0, CAB_W, top, hexColor('#20263680'));
        box(x - LANE_W / 2 + .06, 0, .06, top, hexColor('#424b62'));
        box(x + LANE_W / 2 - .12, 0, .06, top, hexColor('#424b62'));
    }

    // the hall fixtures on the walls at each floor
    for (let floor = 0; floor < building.floors; ++floor)
    {
        const y = floorY(floor);
        if (!isOnScreenBox(left - 3, y, shaft.w + 6, FLOOR_H))
            continue;
        const queue = shaft.queues[floor];
        const waiting = queue.length;

        // a sill across the shaft, and the door frames around the opening
        box(left, y - .1, shaft.w, .1, hexColor('#343c51'));
        box(left - .16, y, .16, 2.7, hexColor('#a9906a'));
        box(left + shaft.w, y, .16, 2.7, hexColor('#a9906a'));

        if (far)
        {
            waiting && drawQueueCount(queue, left - .3, y);
            continue;
        }

        // hall lanterns light up once bought, a call arrow once signs are bought
        if (stats.arrows && waiting)
        {
            const anyUp = queue.some(p=> p.dest > floor), anyDown = queue.some(p=> p.dest < floor);
            const lampY = y + 2.3;
            const on = hexColor('#ffd166'), off = new Color(1, 1, 1, .14);
            box(left - .82, lampY - .44, .54, .84, hexColor('#1e2330'));
            drawTile(vec2(left - .55, lampY + .18), vec2(.36), icons.arrow, anyUp ? on : off);
            drawTile(vec2(left - .55, lampY - .2), vec2(.36), icons.arrow, anyDown ? on : off, PI);
        }

        // the wait time board
        if (stats.display)
        {
            box(shaft.x - .75, y + 2.5, 1.5, .44, hexColor('#0d1118'));
            if (waiting)
                drawText(`${Math.round(longestWait(queue))}s`, vec2(shaft.x, y + 2.71), .42, hexColor('#ff9f7b'));
        }

        // mirrors and benches
        if (floor && stats.mirrors)
        {
            box(left - 1.62, y + .95, .6, 1.3, hexColor('#a9906a'));
            box(left - 1.55, y + 1.02, .46, 1.16, hexColor('#93b4c6'));
            shade(left - 1.55, y + 1.02, .46, 1.16, hexColor('#e2eff3'));
        }
        if (floor && stats.benches)
        {
            box(left + shaft.w + .8, y + .42, 1.6, .16, hexColor('#6e4d32'));
            box(left + shaft.w + .95, y, .12, .42, hexColor('#3e3f48'));
            box(left + shaft.w + 2.1, y, .12, .42, hexColor('#3e3f48'));
        }
    }
}

// how many are waiting, on a badge that grows with the line and turns from white to red as the
// most impatient person runs out, the last of them shake
function drawQueueCount(queue, x, y)
{
    const worst = queue.reduce((most, p)=> max(most, p.waited / p.patience), 0);
    const color = worst > .75 ? '#ff6a50' : worst > .45 ? '#ffd166' : '#f7f1e3';
    const size = max(1.25 + clamp(queue.length / 14) * 1.15, 13 / cameraScale);
    const width = size * (queue.length > 9 ? 1.55 : 1.15);
    const shake = worst > .75 ? Math.sin(timeReal * 30) * .08 : 0;
    const pos = vec2(x - width / 2 + shake, y + max(size / 2 + .1, 1.35));
    if (worst > .75)
        drawTile(pos, vec2(width * 2.4, size * 2.4), icons.glow, new Color(1, .3, .2, .55));
    drawTile(pos, vec2(width + .3, size + .3), icons.roundSquare, hexColor('#141822'));
    drawTile(pos, vec2(width, size), icons.roundSquare, hexColor(color));
    drawText('' + queue.length, pos.add(vec2(0, -size * .04)), size * .82, hexColor('#1d1a12'), 0, undefined, 'center', undefined, 'bold');
}

///////////////////////////////////////////////////////////////////////////////
// Light

// what each tenant's evening looks like through the cutaway
const ROOM_LIGHT = {startup: '#d9ccff', gym: '#dffbe8', office: '#eaf2ff', boutique: '#ffdfee', penthouse: '#ffd9a0', lawFirm: '#ffd2a0'};

// Occupied rooms, shafts and cabs stay readable at night, everything else falls into the dark
export function lightTower()
{
    const missing = mood.sky.light, amount = clamp(mood.lamps * 1.2);
    const top = floorY(building.floors);
    const lightBox = (x, y, w, h, tint, strength)=>
    {
        const color = new Color((1 - missing.r) * strength + (tint.r - .75) * .3 * amount, (1 - missing.g) * strength +
            (tint.g - .75) * .3 * amount, (1 - missing.b) * strength + (tint.b - .75) * .3 * amount, 1);
        box(x, y, w, h, color.clamp());
    };

    for (const column of building.columns)
    {
        if (column.kind === 'shaft')
        {
            lightBox(column.x, 0, column.w, top, hexColor('#e8ecff'), .85);
            continue;
        }
        for (let floor = 0; floor < building.floors; ++floor)
        {
            const room = column.cells[floor], y = floorY(floor);
            if (!isOnScreenBox(column.x, y, ROOM_W, FLOOR_H))
                continue;
            const vacant = floor && !room.type;
            const strength = vacant ? .15 : floor ? lerp(.9, .3, roomDarkness(room, mood.hour)) : .9;
            lightBox(column.x, y, ROOM_W, FLOOR_H, hexColor(ROOM_LIGHT[room.type] || '#ffe2b0'), strength);
        }
    }

    // each cab carries its own light through the shaft
    for (const cab of cabs)
        drawTile(vec2(cab.pos.x, cab.pos.y + CAB_H / 2), vec2(6, 7), icons.glow,
            new Color(1, .8, .4, .45 * mood.spill));

    // light falls out of the lobby doors
    for (const x of [building.left - .6, building.right + .6])
        drawTile(vec2(x, .6), vec2(7, 4), icons.glow, new Color(1, .75, .35, .7 * mood.spill));
}
