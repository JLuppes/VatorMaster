/*
    Vator Master - input on the tower
    Which floor and cab the mouse is on, the clicks and keys that send cabs, and the highlight
    under the mouse.
*/

import {
    abs, Color, keyWasPressed, min, mousePos, mouseWasPressed, paused, screenToWorld,
} from 'littlejsengine';
import { building, cabs, gameState, selectedCab, setSelectedCab } from './state.js';
import { FLOOR_H, LANE_W, ROOM_H } from './constants.js';
import { floorY } from './building.js';
import { box, hexColor } from './draw.js';
import { mouseOverPhone, onPhone } from './phoneState.js';
import { fingerRests, gesture, touchMode } from './pointer.js';
import { drawFloorNumber } from './towerView.js';
import { UI } from './theme.js';

// which floor and cab the mouse is on, if any
export const mouseTarget = ()=> mouseOverPhone() ? {} : targetAt(mousePos);

function targetAt(m)
{
    if (m.x < building.left - 2 || m.x > building.right || m.y < 0 || m.y >= floorY(building.floors))
        return {};
    const floor = Math.floor(m.y / FLOOR_H);
    for (const cab of cabs)
        if (abs(m.x - cab.pos.x) < LANE_W / 2)
            return {floor, cab};
    return {floor};
}

export function towerInput()
{
    const target = mouseTarget();

    if (touchMode)
    {
        // a longer press only asks what is there
        if (gesture.tap && !gesture.longTap && !onPhone(gesture.from))
            sendCab(targetAt(screenToWorld(gesture.tap)));
    }
    else if (mouseWasPressed(0) && !mouseOverPhone())
        sendCab(target);

    // number keys send that cab to the hovered floor
    for (let i = 0; i < min(cabs.length, 9); ++i)
        if (keyWasPressed(`Digit${i + 1}`) && target.floor !== undefined && gameState === 'day')
        {
            setSelectedCab(i);
            cabs[i].command(target.floor);
        }
    if (keyWasPressed('Tab'))
        setSelectedCab((selectedCab + 1) % cabs.length);
}

function sendCab(target)
{
    if (target.floor === undefined || gameState !== 'day')
        return;
    const cab = target.cab || cabs[selectedCab];
    setSelectedCab(cab.index);
    cab.command(target.floor);
}

// the row under the mouse, or under a finger until it lifts or moves
export function drawTargetHighlight()
{
    if (gameState === 'day' && !paused && (!touchMode || fingerRests()))
    {
        const target = mouseTarget();
        if (target.floor !== undefined)
        {
            const y = floorY(target.floor);
            box(building.left, y, building.right - building.left, ROOM_H, new Color(1, 1, 1, .1));
            const cab = target.cab || cabs[selectedCab];
            const x = cab.pos.x;
            box(x - LANE_W / 2, y, LANE_W, ROOM_H, cab.cabColor.scale(1, .3));
            drawFloorNumber(target.floor, hexColor(UI.gold));
        }
    }
}
