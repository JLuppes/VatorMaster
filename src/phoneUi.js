/*
    Vator Master - UI drawing
    Text, cards, stars, buttons and icons for the 2D canvas, used by the phone and the HUD. The
    buttons are immediate mode: drawing one also says whether it was clicked.
    Not built on uiSystem: see docs/adr/0001-phone-and-hud-not-on-uisystem.md.
*/

import { clamp, PI } from 'littlejsengine';
import { sfx } from './state.js';
import { fingerRests, touchMode } from './pointer.js';
import { phone, PHONE_W, phoneMouse, phoneTakeClick } from './phoneState.js';
import { RADIUS, UI, UI_FONT } from './theme.js';

export function uiRound(ctx, x, y, w, h, r, fill, stroke, strokeWidth = 1)
{
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    if (fill)
    {
        ctx.fillStyle = fill;
        ctx.fill();
    }
    if (stroke)
    {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = strokeWidth;
        ctx.stroke();
    }
}

export function uiText(ctx, text, x, y, size, color, align = 'left', weight = '')
{
    ctx.font = `${weight} ${size}px ${UI_FONT}`;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x, y);
}

// a small spaced heading over a group
export function uiHeading(ctx, text, x, y, color = UI.faint)
{
    ctx.letterSpacing = '1px';
    uiText(ctx, text, x, y, 11, color, 'left', 'bold');
    ctx.letterSpacing = '0px';
}

export const uiCard = (ctx, y, h, fill = UI.card, stroke)=> uiRound(ctx, 14, y, PHONE_W - 28, h, RADIUS.card, fill, stroke);

const uiWrapCache = new Map;
export function uiWrap(ctx, text, width, size, weight = '')
{
    const key = `${size}|${width}|${weight}|${text}`;
    let lines = uiWrapCache.get(key);
    if (lines)
        return lines;

    ctx.font = `${weight} ${size}px ${UI_FONT}`;
    lines = [];
    let line = '';
    for (const word of text.split(' '))
    {
        const attempt = line ? line + ' ' + word : word;
        if (ctx.measureText(attempt).width > width && line)
        {
            lines.push(line);
            line = word;
        }
        else
            line = attempt;
    }
    line && lines.push(line);
    uiWrapCache.size > 800 && uiWrapCache.clear();
    uiWrapCache.set(key, lines);
    return lines;
}

export function uiParagraph(ctx, text, x, y, width, size, color, lineHeight = size * 1.28, weight = '')
{
    const lines = uiWrap(ctx, text, width, size, weight);
    lines.forEach((line, i)=> uiText(ctx, line, x, y + i * lineHeight, size, color, 'left', weight));
    return lines.length * lineHeight;
}

function uiStarPath(ctx, cx, cy, r)
{
    ctx.beginPath();
    for (let i = 0; i < 10; ++i)
    {
        const angle = -PI / 2 + i * PI / 5, radius = i % 2 ? r * .45 : r;
        ctx.lineTo(cx + radius * Math.cos(angle), cy + radius * Math.sin(angle));
    }
    ctx.closePath();
}

// five stars, filled to a fraction
export function uiStars(ctx, x, y, size, value, onColor = UI.gold, offColor = UI.line)
{
    const gap = size * 1.12;
    for (let i = 0; i < 5; ++i)
    {
        const cx = x + size / 2 + i * gap, fill = clamp(value - i);
        uiStarPath(ctx, cx, y, size / 2);
        ctx.fillStyle = offColor;
        ctx.fill();
        if (fill > 0)
        {
            ctx.save();
            ctx.beginPath();
            ctx.rect(cx - size / 2, y - size / 2, size * fill, size);
            ctx.clip();
            uiStarPath(ctx, cx, y, size / 2);
            ctx.fillStyle = onColor;
            ctx.fill();
            ctx.restore();
        }
    }
}

///////////////////////////////////////////////////////////////////////////////
// Things to press

// true if the mouse or a resting finger is on this part of the phone, and it is not scrolled out of sight
export function uiHover(x, y, w, h)
{
    if (touchMode && !fingerRests())
        return false;
    const m = phoneMouse(), clip = phone.clip;
    return m.x >= x && m.x <= x + w && m.y >= y && m.y <= y + h && (!clip || m.y >= clip.y && m.y <= clip.y + clip.h);
}

// progress shows how close a button is to being affordable
export function uiButton(ctx, x, y, w, h, label, {enabled = true, size = 13, progress = 0} = {})
{
    if (enabled)
        uiRound(ctx, x, y, w, h, RADIUS.control, uiHover(x, y, w, h) ? UI.goldHigh : UI.gold);
    else
    {
        uiRound(ctx, x, y, w, h, RADIUS.control, UI.cardHigh);
        if (progress > 0)
        {
            ctx.save();
            ctx.beginPath();
            ctx.roundRect(x, y, w, h, RADIUS.control);
            ctx.clip();
            ctx.fillStyle = UI.gold;
            ctx.fillRect(x, y + h - 3, w * progress, 3);
            ctx.restore();
        }
    }
    uiText(ctx, label, x + w / 2, y + h / 2 + 1, size, enabled ? UI.onGold : UI.faint, 'center', 'bold');
    if (!enabled || !phoneTakeClick(x, y, w, h))
        return false;
    sfx.click.play(undefined, .4);
    return true;
}

// a row of buttons with one chosen, returns the index if a different one was clicked
// reach is how far above and below the row a click still counts
export function uiSegments(ctx, x, y, w, h, labels, current, enabled = true, reach = 0)
{
    const each = w / labels.length;
    uiRound(ctx, x, y, w, h, RADIUS.control, UI.body);
    let picked = -1;
    labels.forEach((label, i)=>
    {
        const on = i === current, bx = x + i * each;
        if (on)
            uiRound(ctx, bx + 2, y + 2, each - 4, h - 4, RADIUS.control - 2, enabled ? UI.goldTint : UI.cardHigh, enabled ? UI.gold : undefined);
        else if (enabled && uiHover(bx, y, each, h))
            uiRound(ctx, bx + 2, y + 2, each - 4, h - 4, RADIUS.control - 2, UI.cardHigh);
        const color = !enabled ? UI.faint : on ? UI.gold : UI.soft;
        if (label === 'pause')
        {
            ctx.fillStyle = color;
            ctx.fillRect(bx + each / 2 - 4, y + h / 2 - 4, 3, 8);
            ctx.fillRect(bx + each / 2 + 1, y + h / 2 - 4, 3, 8);
        }
        else
            uiText(ctx, label, bx + each / 2, y + h / 2 + 1, 11, color, 'center', 'bold');
        if (enabled && !on && phoneTakeClick(bx, y - reach, each, h + reach * 2))
        {
            picked = i;
            sfx.click.play(undefined, .4);
        }
    });
    return picked;
}

// little line pictures for the tabs, about 16 across, centered on x, y
export function uiTabIcon(ctx, id, x, y, color)
{
    ctx.strokeStyle = ctx.fillStyle = color;
    ctx.lineWidth = 1.8;
    ctx.lineCap = ctx.lineJoin = 'round';
    const line = (...points)=>
    {
        ctx.beginPath();
        for (let i = 0; i < points.length; i += 2)
            ctx.lineTo(x + points[i], y + points[i + 1]);
        ctx.stroke();
    };
    if (id === 'feed')
    {
        // a speech bubble with a star in it
        ctx.beginPath();
        ctx.roundRect(x - 9, y - 8, 18, 13, 4);
        ctx.stroke();
        line(-4, 5, -4, 9, 0, 5);
        uiStarPath(ctx, x, y - 1.5, 4);
        ctx.fill();
    }
    else if (id === 'shop')
    {
        // an arrow going up from a floor
        line(-6, -1, 0, -7, 6, -1);
        line(0, -7, 0, 4);
        line(-7, 8, 7, 8);
    }
    else if (id === 'control')
    {
        // sliders
        [[-6, 3], [0, -4], [6, 1]].forEach(([dy, knob])=>
        {
            line(-8, dy, 8, dy);
            ctx.beginPath();
            ctx.arc(x + knob, y + dy, 2.6, 0, PI * 2);
            ctx.fill();
        });
    }
    else
    {
        // a page of figures
        ctx.beginPath();
        ctx.roundRect(x - 7, y - 8, 14, 16, 2.5);
        ctx.stroke();
        line(-3, -3, 3, -3);
        line(-3, 0.5, 3, .5);
        line(-3, 4, 1, 4);
    }
}
