/*
    Vator Master - input on the tower
    Which floor and cab the mouse is on, the clicks and keys that send cabs, and the highlight
    under the mouse.
*/

import { abs, Color, keyWasPressed, min, mousePos, mouseWasPressed, paused } from 'littlejsengine';
import { building, cabs, gameState, selectedCab, setSelectedCab } from './state.js';
import { FLOOR_H, LANE_W } from './constants.js';
import { floorY } from './building.js';
import { box, hexColor } from './draw.js';
import { mouseOverPhone } from './phoneState.js';
import { drawFloorNumber } from './towerView.js';
import { UI } from './theme.js';

// which floor and cab the mouse is on, if any
export function mouseTarget()
{
    const m = mousePos;
    if (mouseOverPhone() || m.x < building.left - 2 || m.x > building.right || m.y < 0 || m.y >= floorY(building.floors))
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

    if (mouseWasPressed(0) && !mouseOverPhone() && target.floor !== undefined && gameState === 'day')
    {
        const cab = target.cab || cabs[selectedCab];
        setSelectedCab(cab.index);
        cab.command(target.floor);
    }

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

// the row under the mouse
export function drawTargetHighlight()
{
    if (gameState === 'day' && !paused)
    {
        const target = mouseTarget();
        if (target.floor !== undefined)
        {
            const y = floorY(target.floor);
            box(building.left, y, building.right - building.left, FLOOR_H - .24, new Color(1, 1, 1, .1));
            const cab = target.cab || cabs[selectedCab];
            const x = cab.pos.x;
            box(x - LANE_W / 2, y, LANE_W, FLOOR_H - .24, cab.cabColor.scale(1, .3));
            drawFloorNumber(target.floor, hexColor(UI.gold));
        }
    }
}
