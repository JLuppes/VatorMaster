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
import { isLowScreen, mouseOverPhone, onPhone, phone, phoneScreenWidth } from './phoneState.js';
import { gesture, touchMode } from './pointer.js';
import { HUD_H } from './theme.js';

// camera state: the fit to the tower, eased, plus the player's zoom and pan
let fitScale = 20, fitPos = vec2(0, 10), viewZoom = 1, viewPan = vec2();
let dragLast;
let goalScale = 20, goalPos = vec2(0, 10); // what the fit eases to
let openClose = false;      // start zoomed in, once the fit is known

const TOUCH_SCALE = 14.5;   // pixels to a unit that a finger needs, a floor is then 43 tall and a lane 30 wide
const STREET_SHOWN = 1.6;   // units of street left under the lobby when a phone starts zoomed in

// close starts a tower that is small on screen zoomed in at its lobby
export function resetView(close = false)
{
    viewZoom = 1;
    viewPan = vec2();
    openClose = close;
}

// too tall a tower for a small screen starts at its lobby, at a size that a finger can hit
function openAtLobby(scale, pos, center, bottom)
{
    if (scale >= TOUCH_SCALE)
        return;
    viewZoom = min(TOUCH_SCALE / scale, 5);
    const shrink = 1 / viewZoom;
    viewPan = vec2((pos.x - center.x) * (shrink - 1), (pos.y - bottom) * shrink - STREET_SHOWN - pos.y);
}

// a tower that grew, or a screen that turned, leaves a zoomed view where the player put it
function keepView(scale, pos)
{
    const zoom = clamp(viewZoom * goalScale / scale, 1, 5), pan = viewPan.add(goalPos).subtract(pos);
    // what is left of an ease goes on from where it is
    fitScale *= viewZoom / zoom;
    fitPos = fitPos.add(viewPan).subtract(pan);
    viewZoom = zoom;
    viewPan = pan;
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
    const menuSpace = title ? min(mainCanvasSize.x * (isLowScreen() ? .5 : .42), 520) : 0;
    const top = floorY(building.floors) + 3.5, bottom = -5.4;
    const center = vec2((building.left + building.right) / 2, (top + bottom) / 2);
    const size = vec2(building.right - building.left + 5, top - bottom);

    // the engine works out the fit, then the view eases to it
    cameraFit(center, size, 0, {left: menuSpace, right: phoneScreenWidth(), top: hudSpace});
    const targetScale = min(cameraScale, 46), targetPos = cameraPos.copy();
    if (openClose)
        openAtLobby(targetScale, targetPos, center, bottom);
    else if (touchMode && viewZoom > 1 && targetScale !== goalScale)
        keepView(targetScale, targetPos);
    openClose = false;
    goalScale = targetScale;
    goalPos = targetPos;
    fitScale = lerp(fitScale, targetScale, .06);
    fitPos = fitPos.lerp(targetPos, .06);

    const halfExtra = size.scale(.5);
    viewPan = vec2(clamp(viewPan.x, -halfExtra.x, halfExtra.x), clamp(viewPan.y, -halfExtra.y, halfExtra.y));
    setCameraScale(fitScale * viewZoom);
    setCameraPos(fitPos.add(viewPan));
}
