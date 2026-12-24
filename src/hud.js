/*
    Vator Master - the HUD
    The clock and coaching over the sky, the paused banner, and the note beside the mouse.
*/

import {
    abs, mainCanvasSize, mainContext, max, min, mousePos, mousePosScreen, paused, percent, vec2,
} from 'littlejsengine';
import { crowd, gameSpeed, gameState, run, stats } from './state.js';
import { CAB_H, DAY_END_HOUR, DAY_START_HOUR, RUSH_HOURS, TENANT_TYPES } from './constants.js';
import { floorLabel, roomColumns } from './building.js';
import { currentHour, formatClock, rushLabel } from './clock.js';
import { currentHint } from './hint.js';
import { mouseOverPhone, onPhone, phone, phoneScreenWidth } from './phoneState.js';
import { gesture, touchMode } from './pointer.js';
import { uiHeading, uiRound, uiText, uiWrap } from './phoneUi.js';
import { mouseTarget } from './towerInput.js';
import { HUD_H, HUD_W, MENU_BUTTON, RADIUS, UI, UI_FONT } from './theme.js';
import { isPlaying, playMenuSound, showMenu } from './lib/menus.js';

const FINGER_GAP = 60; // pixels between a finger and the note about what is under it

// the clock moves over for the menu button, which a keyboard has Esc for
const clockX = ()=> touchMode ? MENU_BUTTON.x + MENU_BUTTON.w + 6 : 10;

function drawMenuButton(ctx)
{
    const {x, y, w, h} = MENU_BUTTON;
    uiRound(ctx, x, y, w, h, RADIUS.card, UI.overlay);
    for (const line of [-8, 0, 8])
        uiRound(ctx, x + w / 2 - 10, y + h / 2 + line - 1.5, 20, 3, 1.5, UI.text);
}

// called before the tower reads the tap, as the clock and the menu button can be over it
export function hudTouch()
{
    const {tap} = gesture;
    if (!touchMode || !tap || onPhone(tap) || tap.y > (MENU_BUTTON.y + HUD_H + 4) * phone.s)
        return;
    if (tap.x < clockX() * phone.s)
    {
        playMenuSound('activate');
        showMenu('pause');
    }
    if (tap.x < (clockX() + HUD_W) * phone.s)
        gesture.tap = undefined;
}

export function drawHud()
{
    if (gameState === 'title')
        return;
    const ctx = mainContext, hour = currentHour(), scale = phone.s;
    const width = (mainCanvasSize.x - phoneScreenWidth()) / scale, height = mainCanvasSize.y / scale;

    ctx.save();
    ctx.scale(scale, scale);

    // the clock, top left over the sky
    const panelX = clockX(), panelW = min(width - panelX - 10, HUD_W);
    touchMode && drawMenuButton(ctx);
    uiRound(ctx, panelX, 8, panelW, HUD_H, RADIUS.card, UI.overlay);
    uiHeading(ctx, `DAY ${run.day}`, panelX + 14, 24, UI.gold);
    uiText(ctx, formatClock(hour), panelX + 14, 45, 19, UI.text, 'left', 'bold');

    const rush = rushLabel(hour), rushing = rush.includes('RUSH');
    const barX = panelX + 116, barW = panelW - 130;
    uiHeading(ctx, rush, barX, 24, rushing ? UI.bad : UI.soft);

    // the day as a bar, with the rush hours marked and the part already gone filled in
    const dayX = (at)=> barX + barW * percent(at, DAY_START_HOUR, DAY_END_HOUR);
    uiRound(ctx, barX, 41, barW, 8, 4, UI.line);
    for (const [from, to] of RUSH_HOURS)
        uiRound(ctx, dayX(from), 41, dayX(to) - dayX(from), 8, 4, hour >= from && hour < to ? UI.bad : 'rgba(255,141,120,.45)');
    uiRound(ctx, dayX(hour) - 2.5, 36, 5, 18, 2.5, UI.screen);
    uiRound(ctx, dayX(hour) - 1.5, 37, 3, 16, 1.5, UI.text);

    // coaching for the first days
    const tip = currentHint();
    if (tip && isPlaying() && !paused)
    {
        const lines = uiWrap(ctx, tip, min(width - 48, 400), 14, 'bold');
        ctx.font = `bold 14px ${UI_FONT}`;
        const tipW = lines.reduce((most, line)=> Math.max(most, ctx.measureText(line).width), 0) + 28;
        const tipH = lines.length * 19 + 15;
        uiRound(ctx, 10, 72, tipW, tipH, RADIUS.card, UI.overlay);
        uiRound(ctx, 10, 80, 4, tipH - 16, 2, UI.gold);
        lines.forEach((line, i)=> uiText(ctx, line, 26, 90 + i * 19, 14, UI.text, 'left', 'bold'));
    }

    // paused banner
    if (gameState === 'day' && gameSpeed === 0 && !paused)
    {
        const cx = width / 2, cy = height / 2;
        uiRound(ctx, cx - 105, cy - 36, 210, 72, RADIUS.card, UI.overlay);
        uiText(ctx, 'Paused', cx, cy - 9, 24, UI.gold, 'center', 'bold');
        uiText(ctx, touchMode ? 'Tap 1x to resume' : 'Space to resume', cx, cy + 17, 13, UI.soft, 'center');
    }
    ctx.restore();
}

export function drawTooltip()
{
    if (paused || !isPlaying() || mouseOverPhone() || touchMode && gesture.kind !== 'hold')
        return;

    // the nearest person under the mouse, or a cab's riders
    let best, bestDistance = 1;
    for (const person of crowd)
    {
        if (person.state === 'ride')
            continue;
        const distance = person.pos.add(vec2(0, .6)).distance(mousePos);
        if (distance < bestDistance)
            best = person, bestDistance = distance;
    }

    let title, detail;
    if (best)
    {
        title = `${best.name} to floor ${floorLabel(best.dest)}`;
        detail = `${best.vip ? 'VIP, ' : ''}${TENANT_TYPES[best.tenantType].label}`;
        if (best.state === 'queue')
            detail += `, waited ${best.waited.toFixed(0)}s`;
    }
    else
    {
        const target = mouseTarget();
        if (target.cab && abs(mousePos.y - target.cab.pos.y - CAB_H / 2) < CAB_H / 2)
        {
            const floors = [...new Set(target.cab.riders.map(r=> floorLabel(r.dest)))];
            title = `Cab ${target.cab.letter}`;
            detail = `${target.cab.riders.length}/${stats.capacity} riders${floors.length ? ', going to ' + floors.join(' ') : ''}`;
        }
        else if (target.floor && !target.cab)
        {
            // whose room this is
            const column = roomColumns().find(c=> mousePos.x > c.x && mousePos.x < c.x + c.w);
            const room = column?.cells[target.floor];
            if (room)
            {
                title = room.name || 'For lease';
                detail = room.type ? `${TENANT_TYPES[room.type].label}, floor ${target.floor}` : `Floor ${target.floor}`;
            }
        }
    }
    if (!title)
        return;

    const ctx = mainContext, scale = phone.s;
    ctx.save();
    ctx.scale(scale, scale);
    ctx.font = `bold 13px ${UI_FONT}`;
    const titleW = ctx.measureText(title).width;
    ctx.font = `12px ${UI_FONT}`;
    const w = Math.max(titleW, ctx.measureText(detail).width) + 24, h = 42;
    let x = mousePosScreen.x / scale + 14, y = mousePosScreen.y / scale + 14;
    if (touchMode)
    {
        // over the finger, or beside it near the top of the screen
        const above = y - 14 - FINGER_GAP / scale - h, beside = above < 4;
        x = max(4, x - 14 + (beside ? FINGER_GAP / scale : -w / 2));
        y = max(4, above);
    }
    x = min(x, (mainCanvasSize.x - phoneScreenWidth()) / scale - w - 4);
    y = min(y, mainCanvasSize.y / scale - h - 4);
    uiRound(ctx, x, y, w, h, RADIUS.control, UI.overlay);
    uiText(ctx, title, x + 12, y + 14, 13, UI.text, 'left', 'bold');
    uiText(ctx, detail, x + 12, y + 30, 12, UI.soft);
    ctx.restore();
}
