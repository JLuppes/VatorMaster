/*
    Vator Master - the camera
    Fits the tower between the clock and the phone, with the player's zoom and pan on top.
*/

import {
    cameraFit, cameraPos, cameraScale, clamp, keyDirection, lerp, mainCanvasSize, min, mouseIsDown,
    mousePos, mousePosScreen, mouseWheel, screenToWorld, setCameraPos, setCameraScale, vec2,
} from 'littlejsengine';
import { building, gameState } from './state.js';
import { floorY } from './building.js';
import { mouseOverPhone, onPhone, phone, phoneScreenWidth } from './phoneState.js';
import { gesture, touchMode } from './pointer.js';
import { HUD_H } from './theme.js';

// camera state: the fit to the tower, eased, plus the player's zoom and pan
let fitScale = 20, fitPos = vec2(0, 10), viewZoom = 1, viewPan = vec2();
let dragLast;

export function resetView()
{
    viewZoom = 1;
    viewPan = vec2();
}

// move the view by a distance on screen, so the world follows the hand
function panBy(pixels)
{
    viewPan = viewPan.subtract(pixels.scale(1 / cameraScale).multiply(vec2(1, -1)));
}

// a pinch zooms about the point between the fingers, which also carry the view with them
function touchCamera()
{
    if (onPhone(gesture.from))
        return;
    if (gesture.zoom !== 1)
    {
        const zoom = clamp(viewZoom * gesture.zoom, 1, 5), middle = screenToWorld(gesture.pos);
        viewPan = viewPan.add(middle.subtract(cameraPos).scale(1 - viewZoom / zoom));
        viewZoom = zoom;
    }
    if (viewZoom > 1)
        panBy(gesture.moved);
    else
        viewPan = vec2();
}

// called right after towerInput
export function cameraInput()
{
    // zoom at the mouse, and pan once zoomed in
    if (touchMode)
        touchCamera();
    else if (mouseWheel && !mouseOverPhone())
    {
        const before = mousePos.copy();
        viewZoom = clamp(viewZoom * (mouseWheel < 0 ? 1.15 : 1 / 1.15), 1, 5);
        if (viewZoom === 1)
            viewPan = vec2();
        else
            viewPan = viewPan.add(before.subtract(cameraPos).scale(mouseWheel < 0 ? .13 : -.15));
    }
    if (viewZoom > 1)
    {
        viewPan = viewPan.add(keyDirection().scale(.5 / viewZoom));
        if (mouseIsDown(2))
        {
            if (dragLast)
                panBy(mousePosScreen.subtract(dragLast));
            dragLast = mousePosScreen.copy();
        }
        else
            dragLast = undefined;
    }
}

export function updateCamera()
{
    // pixels kept clear for the clock over the tower, or for the title menu beside it
    const title = gameState === 'title';
    const hudSpace = title ? 10 : HUD_H * phone.s + 18;
    const menuSpace = title ? min(mainCanvasSize.x * .42, 520) : 0;
    const top = floorY(building.floors) + 3.5, bottom = -5.4;
    const center = vec2((building.left + building.right) / 2, (top + bottom) / 2);
    const size = vec2(building.right - building.left + 5, top - bottom);

    // the engine works out the fit, then the view eases to it
    cameraFit(center, size, 0, {left: menuSpace, right: phoneScreenWidth(), top: hudSpace});
    const targetScale = min(cameraScale, 46), targetPos = cameraPos.copy();
    fitScale = lerp(fitScale, targetScale, .06);
    fitPos = fitPos.lerp(targetPos, .06);

    const halfExtra = size.scale(.5);
    viewPan = vec2(clamp(viewPan.x, -halfExtra.x, halfExtra.x), clamp(viewPan.y, -halfExtra.y, halfExtra.y));
    setCameraScale(fitScale * viewZoom);
    setCameraPos(fitPos.add(viewPan));
}
