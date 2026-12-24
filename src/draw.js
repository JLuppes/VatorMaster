/*
    Vator Master - drawing helpers
    Colors by hex code, the boxes, fades and labels that everything in the world is drawn from,
    and what the camera can see of it.
*/

import {
    cameraPos, cameraScale, Color, drawRect, drawText, drawTile, EngineObject, getCameraSize,
    isOverlapping, max, PI, vec2,
} from 'littlejsengine';
import { icons } from './state.js';

// colors are made once and kept
const colorCache = new Map;
export function hexColor(hex)
{
    let color = colorCache.get(hex);
    if (!color)
        colorCache.set(hex, color = new Color().setHex(hex));
    return color;
}

// draw a rect given its left edge and bottom
export function box(x, y, w, h, color)
{
    drawRect(vec2(x + w / 2, y + h / 2), vec2(w, h), color);
}

// a color that fades out downward, or upward when flipped, from its left edge and bottom like box
// it is a sprite because the engine's gradients leave the sprite batch, which is slow in every room
export function shade(x, y, w, h, color, flip)
{
    drawTile(vec2(x + w / 2, y + h / 2), vec2(w, h), icons.fade, color, flip ? PI : 0);
}

// outlined text in the world that never gets smaller on screen than minPixels
export function label(text, x, y, size, color, minPixels = 0)
{
    size = max(size, minPixels / cameraScale);
    drawText(text, vec2(x, y), size, color, size * .16, hexColor('#141822'), 'center', undefined, 'bold');
}

// a part of the world with its own place in the draw order
export class WorldLayer extends EngineObject
{
    constructor(renderOrder, draw, light)
    {
        super();
        this.renderOrder = renderOrder;
        this.draw = draw;
        this.light = light;
    }

    render()      { this.draw(); }
    renderLight() { this.light?.(); }
}

///////////////////////////////////////////////////////////////////////////////
// What the camera sees

// below this many pixels to a unit the small writing on people and rooms is unreadable,
// so each queue gets one count instead
const FAR_VIEW_SCALE = 14;
export const isFarView = ()=> cameraScale < FAR_VIEW_SCALE;

export function isOnScreenBox(x, y, w, h)
{
    return isOverlapping(vec2(x + w / 2, y + h / 2), vec2(w, h), cameraPos, getCameraSize());
}
