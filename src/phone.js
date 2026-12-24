/*
    Vator Master - the phone
    The UpRate app every resident uses, and the player's main screen: the review feed,
    the shop, cab controls and the nightly report. It is drawn on the 2D canvas above
    everything, as an immediate mode UI. Layout numbers are in phone units, 300 wide.
*/

import {
    abs, clamp, lerp, mainCanvasSize, mainContext, max, min, mousePosScreen, mouseWasPressed,
    mouseWheel, PI, timeDelta, vec2,
} from 'littlejsengine';
import { cabs, gameSpeed, gameState, run, sfx, stats, upgradeLevel } from './state.js';
import {
    CAB_COLORS, MAX_STRIKES, POLICIES, POLICY_SWITCH_COST, ratingFloorForDay, UPGRADE_CATS,
    UPGRADES,
} from './constants.js';
import {
    buyUpgrade, computeStats, currentPolicy, upgradeBlocked, upgradeCost, upgradeNextLevel,
    upgradeVisible,
} from './progress.js';
import { setGameSpeed } from './clock.js';
import { markShopOpened } from './hint.js';
import { RADIUS, UI, UI_FONT } from './theme.js';

export const PHONE_W = 300;

export const phone =
{
    tab: 'feed',
    scroll: {feed: 0, shop: 0, control: 0, report: 0},
    contentHeight: {},
    x: 0, y: 0, s: 1, h: 700,    // on screen rect, s is screen pixels per phone unit
    click: undefined,            // screen position of a click waiting to be handled
    unread: 0,
    flash: 0,
};

export function phoneLayout()
{
    phone.s = clamp(mainCanvasSize.y / 700, .62, 1.5);
    phone.s = min(phone.s, mainCanvasSize.x * .36 / PHONE_W);
    phone.h = (mainCanvasSize.y - 16) / phone.s;
    phone.x = mainCanvasSize.x - PHONE_W * phone.s - 8;
    phone.y = 8;
}

// the title screen has the whole window to itself
export const phoneShows = ()=> gameState !== 'title';
export const phoneScreenWidth = ()=> phoneShows() ? PHONE_W * phone.s + 16 : 0;
export const mouseOverPhone = ()=> mousePosScreen.x >= phone.x - 4;

// mouse in phone units
export const phoneMouse = ()=> vec2((mousePosScreen.x - phone.x) / phone.s, (mousePosScreen.y - phone.y) / phone.s);

// called while the game updates, as clicks and the wheel only last for one update
export function phoneInput()
{
    if (mouseWasPressed(0) && mouseOverPhone())
        phone.click = phoneMouse();
    if (mouseWheel && mouseOverPhone())
    {
        const tab = phone.tab;
        phone.scroll[tab] = max(0, (phone.scroll[tab] || 0) + mouseWheel * 46);
    }
    phone.flash = max(0, phone.flash - timeDelta * 2);
}

export function phoneNotifyReview(review)
{
    if (phone.tab !== 'feed')
        ++phone.unread;
    phone.flash = review.vip ? 1 : phone.flash;
    phone.scroll.feed = phone.scroll.feed > 0 ? phone.scroll.feed + 50 : 0; // keep reading where you were
}

export function phoneTakeClick(x, y, w, h)
{
    const c = phone.click;
    if (!c || c.x < x || c.x > x + w || c.y < y || c.y > y + h)
        return false;
    if (phone.clip && (c.y < phone.clip.y || c.y > phone.clip.y + phone.clip.h))
        return false;
    phone.click = undefined;
    return true;
}

///////////////////////////////////////////////////////////////////////////////
// Canvas helpers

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

export const uiWrapCache = new Map;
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

export function uiStarPath(ctx, cx, cy, r)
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

// true if the mouse is on this part of the phone, and it is not scrolled out of sight
function uiHover(x, y, w, h)
{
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
export function uiSegments(ctx, x, y, w, h, labels, current, enabled = true)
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
        if (enabled && !on && phoneTakeClick(bx, y, each, h))
        {
            picked = i;
            sfx.click.play(undefined, .4);
        }
    });
    return picked;
}

// little line pictures for the tabs, about 16 across, centered on x, y
function uiTabIcon(ctx, id, x, y, color)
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

///////////////////////////////////////////////////////////////////////////////
// The whole phone

// openNextDay runs when the night's button is pressed
export function drawPhone(openNextDay, ctx = mainContext)
{
    phoneLayout();
    if (!phoneShows())
        return;
    ctx.save();
    ctx.translate(phone.x, phone.y);
    ctx.scale(phone.s, phone.s);

    const W = PHONE_W, H = phone.h;

    // case and screen, the screen warms for a moment when a VIP review comes in
    uiRound(ctx, 0, 0, W, H, 26, UI.body, UI.line, 1.5);
    uiRound(ctx, 6, 6, W - 12, H - 12, 20, phone.flash > 0 ? mixHex(phone.flash) : UI.screen);

    uiText(ctx, 'UpRate', 20, 25, 17, UI.gold, 'left', 'bold');
    const picked = uiSegments(ctx, W - 148, 13, 130, 24, ['pause', '1x', '2x', '3x'], gameSpeed);
    picked >= 0 && setGameSpeed(picked);

    // the two numbers a run lives by: the rating and the money
    const need = ratingFloorForDay(run.day), low = run.rating < need;
    uiText(ctx, run.rating.toFixed(2), 20, 65, 30, low ? UI.bad : UI.text, 'left', 'bold');
    uiStars(ctx, 98, 57, 14, run.rating);
    uiText(ctx, `board wants ${need.toFixed(1)}+`, 98, 76, 11.5, low ? UI.bad : UI.faint);
    uiText(ctx, `$${Math.round(run.money).toLocaleString()}`, W - 20, 58, 22, run.money < 0 ? UI.bad : UI.good, 'right', 'bold');
    uiText(ctx, 'to spend', W - 20, 76, 11.5, UI.faint, 'right');

    // tabs at the bottom
    const tabsY = H - 62;
    const tabs = gameState === 'night' ?
        [['report', 'Report'], ['shop', 'Upgrades'], ['control', 'Control']] :
        [['feed', 'Feed'], ['shop', 'Upgrades'], ['control', 'Control']];
    if (gameState !== 'night' && phone.tab === 'report')
        phone.tab = 'feed';
    if (gameState === 'night' && phone.tab === 'feed')
        phone.tab = 'report';

    // the night's big button sits above the tabs
    const nightBar = gameState === 'night' ? 56 : 0;
    const contentTop = 94, contentBottom = tabsY - nightBar;
    drawTabContent(ctx, contentTop, contentBottom, W);
    uiRound(ctx, 6, contentTop - 1, W - 12, 1, 0, UI.line);
    uiRound(ctx, 6, contentBottom, W - 12, 1, 0, UI.line);

    if (nightBar)
    {
        const fired = run.report && run.report.fired;
        if (uiButton(ctx, 14, contentBottom + 10, W - 28, 40, `OPEN DAY ${run.day + 1}`, {size: 16, enabled: !fired}))
            openNextDay();
    }

    const tabW = (W - 28) / 3;
    tabs.forEach(([id, label], i)=>
    {
        const x = 14 + i * tabW, middle = x + tabW / 2, on = phone.tab === id;
        if (on || uiHover(x, tabsY + 5, tabW, 48))
            uiRound(ctx, x + 2, tabsY + 5, tabW - 4, 46, RADIUS.card, on ? UI.goldTint : UI.card);
        const color = on ? UI.gold : UI.soft;
        uiTabIcon(ctx, id, middle, tabsY + 20, color);
        uiText(ctx, label, middle, tabsY + 41, 11.5, color, 'center', 'bold');

        // a count of things worth a look
        const badge = id === 'feed' ? phone.unread : id === 'shop' ? affordableCount() : 0;
        if (badge && !on)
        {
            uiRound(ctx, middle + 7, tabsY + 7, badge > 9 ? 22 : 16, 16, 8, UI.alert);
            uiText(ctx, badge > 99 ? '99' : '' + badge, middle + (badge > 9 ? 18 : 15), tabsY + 15.5, 10.5, '#fff', 'center', 'bold');
        }
        if (phoneTakeClick(x, tabsY + 2, tabW, 52))
        {
            phone.tab = id;
            if (id === 'feed')
                phone.unread = 0;
            markShopOpened(id);
            sfx.click.play(undefined, .4);
        }
    });

    ctx.restore();
    phone.click = undefined; // a click on nothing is used up
}

export function mixHex(amount)
{
    const mix = (a, b)=> Math.round(lerp(a, b, amount));
    return `rgb(${mix(23, 92)},${mix(27, 74)},${mix(39, 18)})`;
}

export function affordableCount()
{
    if (gameState === 'title')
        return 0;
    return UPGRADES.filter(up=> upgradeVisible(up) && !upgradeBlocked(up) && run.money >= upgradeCost(up)).length;
}

export function drawTabContent(ctx, top, bottom, W)
{
    ctx.save();
    ctx.beginPath();
    ctx.rect(8, top, W - 16, bottom - top);
    ctx.clip();
    phone.clip = {y: top, h: bottom - top};

    const tab = phone.tab;
    const maxScroll = max(0, (phone.contentHeight[tab] || 0) - (bottom - top));
    phone.scroll[tab] = clamp(phone.scroll[tab] || 0, 0, maxScroll);
    const y = top + 10 - phone.scroll[tab];

    let height = 0;
    if (tab === 'feed')
        height = drawFeed(ctx, y, W, top, bottom);
    else if (tab === 'shop')
        height = drawShop(ctx, y, W, top, bottom);
    else if (tab === 'control')
        height = drawControl(ctx, y, W);
    else if (tab === 'report')
        height = drawReport(ctx, y, W);
    phone.contentHeight[tab] = height + 16;

    ctx.restore();
    phone.clip = undefined;

    // a scroll bar when the list is long
    if (maxScroll > 0)
    {
        const barH = max(24, (bottom - top) * (bottom - top) / phone.contentHeight[tab]);
        const barY = top + (bottom - top - barH) * phone.scroll[tab] / maxScroll;
        uiRound(ctx, W - 11, barY, 3, barH, 2, UI.line);
    }
}

///////////////////////////////////////////////////////////////////////////////
// FEED tab

// quiet colors for the reviewers' pictures, picked by name so each person keeps theirs
const AVATAR_COLORS = ['#5f86a8', '#a86f62', '#6b9170', '#8f78a6', '#a88a55', '#5a8f94'];
const avatarColor = (name)=> AVATAR_COLORS[(name.charCodeAt(0) * 7 + name.charCodeAt(name.length - 2)) % AVATAR_COLORS.length];

export function drawFeed(ctx, y, W, top, bottom)
{
    // today so far
    const today = run.today, reviews = today.trips + today.quits;
    const columns =
    [
        ['trips',     today.trips, UI.text],
        ['stairs',    today.quits, today.quits ? UI.bad : UI.text],
        ['avg stars', reviews ? (today.starSum / reviews).toFixed(1) : '-', UI.text],
        ['earned',    `$${today.income.toLocaleString()}`, UI.good],
    ];
    columns.forEach(([label, value, color], i)=>
    {
        const x = 14 + (W - 28) * (i + .5) / columns.length;
        uiText(ctx, '' + value, x, y + 10, 17, color, 'center', 'bold');
        uiText(ctx, label, x, y + 28, 11, UI.faint, 'center');
    });

    let rowY = y + 44;
    if (!run.feed.length)
    {
        uiCard(ctx, rowY, 84);
        uiText(ctx, 'No reviews yet', 26, rowY + 18, 13.5, UI.text, 'left', 'bold');
        uiParagraph(ctx, 'Everyone rates their trip here when they step off. Every review pays you, and better stars pay more.', 26, rowY + 37, W - 52, 12, UI.soft, 15);
    }

    const textX = 54;
    for (const review of run.feed)
    {
        const lines = uiWrap(ctx, review.text, W - textX - 26, 12.5);
        const rowH = 35 + lines.length * 15;
        if (rowY + rowH > top && rowY < bottom)
        {
            const upset = review.stars < 2.5;
            uiCard(ctx, rowY, rowH - 5, review.vip ? UI.goldTint : upset ? UI.badTint : UI.card, review.vip ? UI.gold : undefined);

            uiRound(ctx, 22, rowY + 9, 25, 25, 12.5, avatarColor(review.name));
            uiText(ctx, review.name[0], 34.5, rowY + 22.5, 13, '#fff', 'center', 'bold');

            uiText(ctx, review.name, textX, rowY + 15, 12.5, UI.text, 'left', 'bold');
            const nameW = ctx.measureText(review.name).width;
            if (review.vip)
            {
                uiRound(ctx, textX + nameW + 5, rowY + 8, 26, 14, RADIUS.chip, UI.gold);
                uiText(ctx, 'VIP', textX + nameW + 18, rowY + 15.5, 10, UI.onGold, 'center', 'bold');
            }
            uiStars(ctx, W - 126, rowY + 14, 11.5, review.stars);
            uiText(ctx, `$${review.pay || 0}`, W - 23, rowY + 15, 12.5, review.pay ? UI.good : UI.bad, 'right', 'bold');
            lines.forEach((line, i)=> uiText(ctx, line, textX, rowY + 31.5 + i * 15, 12.5, UI.soft));
        }
        rowY += rowH;
    }
    return rowY - y;
}

///////////////////////////////////////////////////////////////////////////////
// UPGRADES tab, what it does on the left and its price on the right

export function drawShop(ctx, y, W, top, bottom)
{
    const buttonW = 84, buttonX = W - 24 - buttonW;
    let rowY = y;
    for (const cat of UPGRADE_CATS)
    {
        const items = UPGRADES.filter(up=> up.cat === cat.id && upgradeVisible(up));
        if (!items.length)
            continue;

        uiHeading(ctx, cat.label, 18, rowY + 6);
        rowY += 20;
        for (const up of items)
        {
            const level = upgradeNextLevel(up), cost = upgradeCost(up), blocked = upgradeBlocked(up);
            const descLines = uiWrap(ctx, level.desc, buttonX - 34, 11.5);
            const rowH = max(60, 40 + descLines.length * 14);
            if (rowY + rowH > top && rowY < bottom)
            {
                uiCard(ctx, rowY, rowH - 6);
                uiText(ctx, level.name, 24, rowY + 16, 13.5, UI.text, 'left', 'bold');
                descLines.forEach((line, i)=> uiText(ctx, line, 24, rowY + 33 + i * 14, 11.5, UI.soft));

                const afford = run.money >= cost;
                if (uiButton(ctx, buttonX, rowY + 8, buttonW, 28, blocked || `$${cost.toLocaleString()}`,
                    {enabled: afford && !blocked, size: blocked ? 11 : 14, progress: blocked ? 0 : clamp(run.money / cost)}))
                    buyUpgrade(up);

                // under the price: levels owned, or when the builders come
                const waiting = run.pending.filter(id=> id === up.id).length;
                if (up.repeat && gameState !== 'night' && (waiting || !blocked))
                    uiText(ctx, waiting ? `${waiting} tonight` : 'built tonight', buttonX + buttonW / 2, rowY + 45, 11, waiting ? UI.good : UI.faint, 'center');
                else if (!up.repeat && up.levels.length > 1)
                    up.levels.forEach((_, i)=>
                        uiRound(ctx, buttonX + buttonW / 2 + (i - up.levels.length / 2) * 13 + 1, rowY + 43, 11, 4, 2, i < upgradeLevel(up.id) ? UI.gold : UI.line));
            }
            rowY += rowH;
        }
        rowY += 10;
    }
    return rowY - y;
}

///////////////////////////////////////////////////////////////////////////////
// CONTROL tab

export function drawControl(ctx, y, W)
{
    let rowY = y;
    const section = (label)=>
    {
        uiHeading(ctx, label, 18, rowY + 6);
        rowY += 20;
    };

    section('CABS');
    for (const cab of cabs)
    {
        uiCard(ctx, rowY, stats.tuning ? 66 : 38);
        uiRound(ctx, 22, rowY + 8, 22, 22, RADIUS.control - 2, CAB_COLORS[cab.index % CAB_COLORS.length]);
        uiText(ctx, cab.letter, 33, rowY + 20, 14, UI.onGold, 'center', 'bold');

        const modes = ['manual', 'auto'];
        const picked = uiSegments(ctx, 52, rowY + 7, W - 76, 24, ['Manual', stats.dispatch ? 'Auto' : 'Auto (locked)'], modes.indexOf(cab.config.mode), stats.dispatch);
        if (picked >= 0)
            cab.config.mode = modes[picked];
        if (stats.tuning)
        {
            uiText(ctx, 'Zone', 24, rowY + 50, 11, UI.faint);
            const zones = ['all', 'low', 'high'];
            const zone = uiSegments(ctx, 62, rowY + 38, W - 86, 22, ['All', 'Low', 'High'], zones.indexOf(cab.config.zone));
            if (zone >= 0)
                cab.config.zone = zones[zone];
        }
        rowY += stats.tuning ? 72 : 44;
    }
    if (!stats.dispatch)
    {
        rowY += uiParagraph(ctx, 'Manual mode: click a shaft to queue a stop for that cab. Buy Cab Buttons, then Auto Dispatch, to hand this over to the machines.', 20, rowY + 6, W - 40, 11.5, UI.faint) + 6;
    }

    if (stats.tuning)
    {
        rowY += 10;
        section('ALGORITHM');
        const tuningRow = (label, options, current, apply)=>
        {
            uiText(ctx, label, 18, rowY + 9, 12, UI.text);
            const picked = uiSegments(ctx, 14, rowY + 20, W - 28, 24, options, current);
            picked >= 0 && apply(picked);
            rowY += 52;
        };
        tuningRow('Call priority', ['Nearest', 'Longest wait', 'VIP first'], run.priority, (i)=> run.priority = i);
        tuningRow('Idle cabs park at', ['Stay put', 'Lobby', 'Middle'], run.parking, (i)=> run.parking = i);
        tuningRow('Door hold', ['Short', 'Normal', 'Long'], run.dwell, (i)=>
        {
            run.dwell = i;
            computeStats();
        });
    }

    rowY += 10;
    section('CLIENTELE POLICY');
    const policy = currentPolicy();
    if (!run.vipsArrived)
        rowY += uiParagraph(ctx, 'No high-value tenants yet. Once they move in you can choose who this building is really for.', 20, rowY + 6, W - 40, 11.5, UI.faint) + 6;
    else
    {
        const picked = uiSegments(ctx, 14, rowY, W - 28, 26, POLICIES.map(p=> p.name), run.policy, run.money >= POLICY_SWITCH_COST);
        if (picked >= 0)
        {
            run.money -= POLICY_SWITCH_COST;
            run.policy = picked;
        }
        rowY += 34;
        rowY += uiParagraph(ctx, policy.desc, 20, rowY + 6, W - 40, 11.5, UI.soft);
        rowY += uiParagraph(ctx, `Switching costs $${POLICY_SWITCH_COST}.`, 20, rowY + 10, W - 40, 10.5, UI.faint) + 8;
    }
    return rowY - y;
}

///////////////////////////////////////////////////////////////////////////////
// REPORT tab, at night

export function drawReport(ctx, y, W)
{
    const report = run.report;
    if (!report)
        return 0;
    let rowY = y;

    // the result first: what the day made, then what the board thinks
    const money = (amount)=> `${amount < 0 ? '-' : '+'}$${abs(amount).toLocaleString()}`;
    uiText(ctx, `Day ${report.day} report`, 18, rowY + 8, 15, UI.text, 'left', 'bold');
    uiText(ctx, 'net today', W - 20, rowY + 8, 11.5, UI.faint, 'right');
    uiText(ctx, money(report.net), W - 20, rowY + 33, 28, report.net < 0 ? UI.bad : UI.good, 'right', 'bold');
    uiText(ctx, `${money(report.income)} payouts`, 18, rowY + 27, 12, UI.soft);
    uiText(ctx, `${money(-report.bills)} upkeep`, 18, rowY + 43, 12, UI.soft);
    rowY += 60;

    const verdict = report.fired ? 'The board has fired you.' :
        report.broke ? 'In the red! The board issues a warning.' :
        report.lowRating ? `Below ${report.floorRating.toFixed(1)} stars! The board issues a warning.` :
        report.goodDay ? 'The board is delighted.' : 'The board is satisfied.';
    const bad = report.struck;
    const verdictLines = uiWrap(ctx, verdict, W - 52, 13, 'bold');
    const verdictH = 34 + verdictLines.length * 17;
    uiCard(ctx, rowY, verdictH, bad ? UI.badTint : UI.goodTint, bad ? UI.bad : UI.good);
    verdictLines.forEach((line, i)=> uiText(ctx, line, 26, rowY + 16 + i * 17, 13, bad ? UI.bad : UI.good, 'left', 'bold'));
    const warnY = rowY + verdictH - 14;
    uiText(ctx, run.strikes ? `Warnings: ${run.strikes} of ${MAX_STRIKES}` : 'No warnings', 26, warnY, 11.5, UI.soft);
    for (let i = 0; i < MAX_STRIKES; ++i)
        uiRound(ctx, W - 26 - (MAX_STRIKES - i) * 16 + 4, warnY - 6, 12, 12, 6, i < run.strikes ? UI.alert : UI.line);
    rowY += verdictH + 8;

    const row = (label, value, color = UI.text)=>
    {
        uiText(ctx, label, 18, rowY + 9, 12.5, UI.soft);
        uiText(ctx, value, W - 20, rowY + 9, 13, color, 'right', 'bold');
        rowY += 20;
    };
    row('Trips completed', '' + report.trips);
    row('Took the stairs', '' + report.quits, report.quits ? UI.bad : UI.text);
    row('Average wait', `${report.avgWait.toFixed(0)}s`);
    row('Average stars', report.avgStars.toFixed(2));
    if (report.vipTrips)
        row(`VIP trips (${report.vipTrips})`, `${report.vipStars.toFixed(2)} stars`, UI.gold);
    rowY += 12;

    // tomorrow
    uiHeading(ctx, 'BUILDING NEWS', 18, rowY + 6);
    rowY += 18;
    const news = run.news.length ? run.news : ['A quiet night. Everyone is staying put.'];
    for (const item of news)
    {
        uiRound(ctx, 18, rowY + 6, 4, 4, 2, UI.gold);
        rowY += uiParagraph(ctx, item, 30, rowY + 8, W - 50, 12.5, UI.text, 15.5) + 5;
    }

    const quote = (heading, review)=>
    {
        rowY += 8;
        uiHeading(ctx, heading, 18, rowY + 6);
        rowY += 18;
        uiStars(ctx, 18, rowY + 7, 12, review.stars);
        uiText(ctx, review.name, 92, rowY + 8, 12, UI.text, 'left', 'bold');
        rowY += uiParagraph(ctx, `"${review.text}"`, 18, rowY + 25, W - 40, 12.5, UI.soft, 15) + 20;
    };
    report.best && quote('TOP REVIEW', report.best);
    report.worst && report.worst !== report.best && quote('WORST REVIEW', report.worst);
    return rowY - y;
}
