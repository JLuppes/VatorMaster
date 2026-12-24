/*
    Vator Master - drawing helpers
    Colors by hex code, and the boxes and fades that everything in the world is drawn from.
*/

import { Color, drawRect, drawTile, PI, vec2 } from 'littlejsengine';
import { icons } from './state.js';

// colors are made once and kept
export const colorCache = new Map;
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
