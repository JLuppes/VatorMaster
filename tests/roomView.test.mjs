import { test } from 'node:test';
import assert from 'node:assert/strict';
import { constants } from './helpers.mjs';
import { hexColor } from '../src/draw.js';
import { farRoomColors, roomColors } from '../src/roomView.js';

const { TENANT_TYPES } = constants;
const lightAt = (night, top, low) =>
    ({ night, top: hexColor(top), low: hexColor(low), walls: new Map, farWalls: new Map });
const noon = () => lightAt(0, '#3f8fdc', '#c4e8f7');
const dusk = () => lightAt(.5, '#53509c', '#f6915f');

test('every kind of room gets the wall colors for the light it is in', () =>
{
    const light = dusk(), { night, top, low } = light;
    const lamp = hexColor('#ffbe6b'), muted = hexColor('#6d6c7c');
    for (const type of Object.keys(TENANT_TYPES))
    {
        const tenantWall = hexColor(TENANT_TYPES[type].wall);
        const wall = tenantWall.lerp(hexColor('#8a7f86'), .2).lerp(lamp, night * .24);
        assert.deepEqual(roomColors(type, light), {
            wall, skirting: wall.scale(.7, 1), floor: wall.scale(.5, 1), frame: wall.lerp(hexColor('#fffaf0'), .55),
            paneTop: top.lerp(wall, .22), paneLow: low.lerp(wall, .22),
        }, type);
        assert.deepEqual(farRoomColors(type, light).wall, tenantWall.lerp(muted, .45), type);
    }

    // lamps warm the lobby after dark, but nobody lights a vacant room
    const lobby = farRoomColors('lobby', light), vacant = farRoomColors('vacant', light);
    assert.deepEqual(lobby.lit, hexColor('#cdbd9e').lerp(lamp, night * .4));
    assert.deepEqual(vacant.lit, muted);
});

test('rooms share their colors within a frame, and the next light gets new ones', () =>
{
    const now = noon(), later = dusk();
    for (const colorsOf of [roomColors, farRoomColors])
    {
        assert.equal(colorsOf('cafe', now), colorsOf('cafe', now));
        assert.notDeepEqual(colorsOf('cafe', now), colorsOf('office', now));
        assert.notDeepEqual(colorsOf('cafe', now), colorsOf('cafe', later));
    }
});
