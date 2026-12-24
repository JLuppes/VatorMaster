/*
    Vator Master - the rooms
    Draws one room of the cutaway tower: near or far, let or vacant, and the lobby.
*/

import {
    abs, Color, drawText, drawTile, hsl, percent, RandomGenerator, vec2,
} from 'littlejsengine';
import { building, icons } from './state.js';
import { FLOOR_H, ROOM_W, TENANT_TYPES } from './constants.js';
import { box, hexColor, label, shade } from './draw.js';
import { effectsOn } from './sky.js';

export const SLAB = .24;               // floor thickness, it hangs down from the floor line
const ROOM_H = FLOOR_H - SLAB;  // what shows of a room between two slabs

///////////////////////////////////////////////////////////////////////////////
// Wall colors

// Rooms with the same kind of tenant have the same walls, so drawTower gives each frame's light two empty
// maps, and the first room of each kind fills in its colors for the rest. Never change a color in place.
export function roomColors(type, light)
{
    let colors = light.walls.get(type);
    if (!colors)
    {
        // walls are muted a little so that people, cabs and lamps are the brightest things
        const wall = hexColor(TENANT_TYPES[type].wall).lerp(hexColor('#8a7f86'), .2).lerp(hexColor('#ffbe6b'), light.night * .24);
        light.walls.set(type, colors = {
            wall,
            skirting: wall.scale(.7, 1),
            floor: wall.scale(.5, 1),
            frame: wall.lerp(hexColor('#fffaf0'), .55),
            paneTop: light.top.lerp(wall, .22),
            paneLow: light.low.lerp(wall, .22),
        });
    }
    return colors;
}

// the same for the far view, where the kind is a tenant type, 'vacant' or 'lobby'
export function farRoomColors(kind, light)
{
    let colors = light.farWalls.get(kind);
    if (!colors)
    {
        const muted = hexColor('#6d6c7c');
        const wall = kind === 'lobby' ? hexColor('#cdbd9e') : kind === 'vacant' ? muted : hexColor(TENANT_TYPES[kind].wall).lerp(muted, .45);
        light.farWalls.set(kind, colors = {
            wall,
            lit: wall.lerp(hexColor('#ffbe6b'), light.night * .4 * (kind === 'vacant' ? 0 : 1)),
            floor: wall.scale(.62, 1),
            pane: light.top.lerp(light.low, .5).lerp(wall, .6),
        });
    }
    return colors;
}

///////////////////////////////////////////////////////////////////////////////
// Rooms

// From far away a room is one quiet band of its tenant's color with its window strip, so the
// cabs and the queues are what stands out. The furniture comes back when zoomed in.
export function drawRoomFar(room, x, y, light)
{
    const darkness = room.floor ? roomDarkness(room, light.hour) : 0;
    const colors = farRoomColors(room.floor ? room.type || 'vacant' : 'lobby', light);
    box(x, y, ROOM_W, ROOM_H, colors.lit);
    box(x, y, ROOM_W, .5, colors.floor);
    if (room.type && room.type !== 'lawFirm')
    {
        box(x + .7, y + 1.15, ROOM_W - 1.4, 1.1, colors.pane);
        for (let i = 1; i < 3; ++i)
            box(x + .7 + i * (ROOM_W - 1.4) / 3 - .15, y + 1.15, .3, 1.1, colors.wall);
    }
    drawRoomDark(x, y, darkness);
    if (room.reviews >= 3 && room.starSum / room.reviews < 2.5)
        label('!', x + ROOM_W - .9, y + 1.6, .9, hexColor('#ff6a55'), 11);
}

// rooms nobody sleeps in go dark after closing, each in its own time
export function roomDarkness(room, hour)
{
    const seed = room.seed % 97 / 97;
    if (hour < 19 || room.type === 'penthouse' || room.type === 'apartment' && seed < .7 || seed > .88)
        return 0;
    return percent(hour, 19.1 + seed, 19.25 + seed);
}

// a room with its lights out, darker without the light system there to help
function drawRoomDark(x, y, darkness)
{
    if (darkness)
        box(x, y, ROOM_W, ROOM_H, new Color(.07, .09, .2, (effectsOn() ? .4 : .72) * darkness));
}

// a room up close: its walls and windows, then the furniture of whoever rents it
export function drawRoom(room, x, y, light, landing)
{
    if (!room.floor)
        return drawLobbyRoom(room, x, y, light.night);

    if (!room.type)
        return drawVacantRoom(x, y);

    const colors = roomColors(room.type, light);
    box(x, y, ROOM_W, ROOM_H, colors.wall);
    shade(x, y, ROOM_W, ROOM_H, hexColor('#1a183038'), true);
    box(x, y, ROOM_W, .42, colors.skirting);
    box(x, y, ROOM_W, .14, colors.floor);

    const random = new RandomGenerator(room.seed);
    if (room.type !== 'lawFirm') // the bookshelves cover that wall
        drawRoomWindows(x, y, colors, landing);
    ROOM_FURNITURE[room.type](x, y, light.night, landing, random, room.type);
    drawRoomDark(x, y, roomDarkness(room, light.hour));

    // a mark over a room whose people are upset
    if (room.reviews >= 3 && room.starSum / room.reviews < 2.5)
        label('!', x + ROOM_W - .45, y + 2.2, .9, hexColor('#ff6a55'), 11);
}

function drawVacantRoom(x, y)
{
    box(x, y, ROOM_W, ROOM_H, hexColor('#5d616b'));
    box(x, y, ROOM_W, .14, hexColor('#4a4d56'));
    box(x + 1.9, y + 1, 3.2, 1.1, hexColor('#efe8d6'));
    drawText('FOR LEASE', vec2(x + 3.5, y + 1.55), .46, hexColor('#aa3a2a'));
}

// back windows show the sky
function drawRoomWindows(x, y, colors, landing)
{
    for (let wx = .7; wx < (landing ? 4 : ROOM_W - 1); wx += 2.15)
    {
        box(x + wx - .07, y + 1.1, 1.44, 1.3, colors.frame);
        box(x + wx, y + 1.17, 1.3, 1.16, colors.paneLow);
        shade(x + wx, y + 1.17, 1.3, 1.16, colors.paneTop);
        box(x + wx + .62, y + 1.17, .06, 1.16, colors.frame);
    }
}

///////////////////////////////////////////////////////////////////////////////
// Furniture for each kind of tenant, simple shapes seeded so each room stays the same

// bed, lamp, table
function drawApartment(x, y, night, landing, random)
{
    const spread = hsl(random.float(), .45, .55);
    box(x + .5, y + .14, 2.2, .5, hexColor('#6e4d32'));
    box(x + .6, y + .5, 2, .3, spread);
    box(x + .55, y + .5, .5, .4, hexColor('#f4f1ea'));
    const table = x + (landing ? 3.3 : 4.9);
    box(table, y + .14, 1.3, .6, hexColor('#856045'));
    box(table + .5, y + .74, .12, .6, hexColor('#333'));
    drawTile(vec2(table + .56, y + 1.45), vec2(.5), icons.circle, hexColor('#ffe08a'));
    drawTile(vec2(table + .56, y + 1.45), vec2(1.2 + night), icons.glow, new Color(1, .9, .6, .15 + night * .3));
}

// a row of desks with glowing screens
function drawDesks(x, y, night, landing, random, type)
{
    for (let d = 0; d < (landing ? 2 : 3); ++d)
    {
        const dx = x + .7 + d * 2.1;
        box(dx, y + .14, 1.5, .58, hexColor(type === 'office' ? '#6b7582' : '#e9edf2'));
        box(dx + .45, y + .72, .6, .42, hexColor('#1f2530'));
        box(dx + .5, y + .76, .5, .33, hexColor(type === 'office' ? '#9ad6ff' : '#c6f2bd'));
    }
}

// counter, stools, tables and an awning
function drawCafe(x, y, night, landing)
{
    box(x + .3, y + .14, 2.2, .8, hexColor('#7a4f30'));
    box(x + .3, y + .9, 2.2, .12, hexColor('#efe6cf'));
    drawTile(vec2(x + 1.4, y + 1.25), vec2(.5), icons.circle, hexColor('#c84e35'));
    for (let t = 0; t < (landing ? 1 : 2); ++t)
    {
        const tx = x + 3.7 + t * 1.7;
        box(tx - .35, y + .66, .9, .1, hexColor('#5c3b23'));
        box(tx + .04, y + .14, .12, .54, hexColor('#5c3b23'));
    }
    for (let s = 0; s < 7; ++s)
        box(x + s, y + 2.42, .5, .34, hexColor(s % 2 ? '#f4f1ea' : '#c84e35')),
        box(x + s + .5, y + 2.42, .5, .34, hexColor(s % 2 ? '#c84e35' : '#f4f1ea'));
}

// weights and a treadmill
function drawGym(x, y)
{
    for (let d = 0; d < 2; ++d)
    {
        const dx = x + .8 + d * 1.9;
        box(dx, y + .14, 1.4, .22, hexColor('#30343e'));
        box(dx + 1.1, y + .36, .14, .72, hexColor('#30343e'));
        box(dx + .85, y + 1.05, .4, .1, hexColor('#30343e'));
    }
    box(x + 4.9, y + .5, 1.3, .1, hexColor('#30343e'));
    drawTile(vec2(x + 4.9, y + .55), vec2(.44), icons.circle, hexColor('#c0392b'));
    drawTile(vec2(x + 6.2, y + .55), vec2(.44), icons.circle, hexColor('#c0392b'));
}

// clothes rail and mannequins
function drawBoutique(x, y, night, landing, random)
{
    box(x + .6, y + 1.45, 2.8, .06, hexColor('#cfb36a'));
    for (let c = 0; c < 7; ++c)
        box(x + .75 + c * .38, y + .62, .3, .84, hsl(random.float(), .55, .6));
    for (let m = 0; m < (landing ? 1 : 2); ++m)
    {
        const mx = x + 4.4 + m * 1.2;
        box(mx, y + .14, .1, .5, hexColor('#cdb8a5'));
        box(mx - .16, y + .62, .42, .68, hsl(random.float(), .5, .55));
        drawTile(vec2(mx + .05, y + 1.44), vec2(.28), icons.circle, hexColor('#e9dccb'));
    }
}

// bookshelves and a big desk
function drawLawFirm(x, y, night, landing, random)
{
    const books = 22, bookW = 6.38 / books;
    for (let s = 0; s < 3; ++s)
    {
        const sy = y + .72 + s * .6;
        box(x + .3, sy, ROOM_W - .6, .07, hexColor('#4d3524'));
        for (let b = 0; b < books; ++b)
            box(x + .4 + b * bookW, sy + .07, bookW - .05, random.float(.28, .44), hsl(random.float(0, .15), .42, random.float(.24, .42)));
    }
    box(x + 2.2, y + .14, 2.6, .6, hexColor('#3f2a1c'));
}

// a chandelier, art and a grand piano
function drawPenthouse(x, y)
{
    box(x + 3.44, y + 2.35, .12, .41, hexColor('#e3c878'));
    for (let c = -2; c <= 2; ++c)
        drawTile(vec2(x + 3.5 + c * .3, y + 2.3 - abs(c) * -.06), vec2(.17), icons.circle, hexColor('#ffe9a8'));
    drawTile(vec2(x + 3.5, y + 2.3), vec2(2.4), icons.glow, new Color(1, .9, .6, .25));
    box(x + .6, y + .14, 1.8, .54, hexColor('#15131e'));
    box(x + .6, y + .68, .9, .22, hexColor('#15131e'));
    box(x + 4.8, y + .14, 1.7, .42, hexColor('#a64d79'));
    box(x + 4.8, y + .56, .3, .3, hexColor('#a64d79'));
}

const ROOM_FURNITURE =
{
    apartment: drawApartment,
    office:    drawDesks,
    startup:   drawDesks,
    cafe:      drawCafe,
    gym:       drawGym,
    boutique:  drawBoutique,
    lawFirm:   drawLawFirm,
    penthouse: drawPenthouse,
};

///////////////////////////////////////////////////////////////////////////////
function drawLobbyRoom(room, x, y, night)
{
    // marble walls with brass lines, the grandest room in the tower
    const wall = hexColor('#cdbd9e').lerp(hexColor('#ffca7a'), night * .25);
    box(x, y, ROOM_W, ROOM_H, wall);
    shade(x, y, ROOM_W, ROOM_H, hexColor('#1a183038'), true);
    box(x, y + 2.3, ROOM_W, .06, hexColor('#a9824a'));
    for (let i = 1; i < 5; ++i)
        box(x + i * 1.4 - .03, y + .25, .05, 2.05, wall.scale(.84, 1));
    box(x, y, ROOM_W, .25, hexColor('#6b5a45'));

    // checked marble floor
    for (let i = 0; i < 14; ++i)
        box(x + i * .5, y, .5, .1, hexColor(i % 2 ? '#efe7d3' : '#a89878'));

    const column = room.column;
    const outer = column === building.columns[0] || column === building.columns[building.columns.length - 1];
    if (outer)
    {
        // glass entrance at the outer wall
        const isLeft = column === building.columns[0];
        const doorX = isLeft ? x + .1 : x + ROOM_W - 1.7;
        box(doorX, y + .1, 1.6, 2.4, hexColor('#93bccb').lerp(hexColor('#6b5170'), night * .8));
        shade(doorX, y + .1, 1.6, 2.4, hexColor('#cfe6ea').lerp(hexColor('#39406b'), night * .8));
        box(doorX + .75, y + .1, .1, 2.4, hexColor('#6f5a3c'));
        box(doorX, y + 2.44, 1.6, .16, hexColor('#6f5a3c'));
    }

    // a plant and a reception desk
    const plantX = x + (outer && column === building.columns[0] ? 2.5 : 1);
    box(plantX, y + .12, .5, .5, hexColor('#a85f36'));
    drawTile(vec2(plantX + .25, y + 1.05), vec2(1, 1.05), icons.circle, hexColor('#3d7350'));
    drawTile(vec2(plantX + .38, y + 1.22), vec2(.6), icons.circle, hexColor('#5a9a60'));
    if (outer)
    {
        const deskX = x + (column === building.columns[0] ? 4.2 : 2.6);
        box(deskX, y + .12, 1.7, .8, hexColor('#8a5b38'));
        box(deskX, y + .88, 1.7, .1, hexColor('#efe7d3'));
    }

    // a hanging lamp
    box(x + ROOM_W / 2 - .03, y + 2.3, .06, .46, hexColor('#a9824a'));
    drawTile(vec2(x + ROOM_W / 2, y + 2.2), vec2(3.4, 2.4), icons.glow, new Color(1, .88, .6, .2 + night * .3));
    drawTile(vec2(x + ROOM_W / 2, y + 2.2), vec2(.42), icons.circle, hexColor('#fff0c4'));
}
