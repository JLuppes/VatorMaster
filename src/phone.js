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
import { currentHour, formatClock, markShopOpened, setGameSpeed, startNextDay } from './game.js';

export const PHONE_W = 300;
export const PHONE_FONT = '"Trebuchet MS", Verdana, sans-serif';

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
    phone.s = clamp(mainCanvasSize.y / 760, .62, 1.4);
    phone.s = min(phone.s, mainCanvasSize.x * .36 / PHONE_W);
    phone.h = (mainCanvasSize.y - 16) / phone.s;
    phone.x = mainCanvasSize.x - PHONE_W * phone.s - 8;
    phone.y = 8;
}

export const phoneScreenWidth = ()=> (PHONE_W * phone.s + 16);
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
    ctx.font = `${weight} ${size}px ${PHONE_FONT}`;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x, y);
}

export const uiWrapCache = new Map;
export function uiWrap(ctx, text, width, size, weight = '')
{
    const key = `${size}|${width}|${weight}|${text}`;
    let lines = uiWrapCache.get(key);
    if (lines)
        return lines;

    ctx.font = `${weight} ${size}px ${PHONE_FONT}`;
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
export function uiStars(ctx, x, y, size, value, onColor = '#ffd166', offColor = 'rgba(255,255,255,.16)')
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

export function uiButton(ctx, x, y, w, h, label, options = {})
{
    const {enabled = true, accent = '#ffc64a', textColor = '#1a1f2e', size = 13, ghost = false} = options;
    const m = phoneMouse();
    const clipOk = !phone.clip || (m.y >= phone.clip.y && m.y <= phone.clip.y + phone.clip.h);
    const hover = enabled && clipOk && m.x >= x && m.x <= x + w && m.y >= y && m.y <= y + h;
    const fill = !enabled ? 'rgba(255,255,255,.09)' : ghost ? (hover ? 'rgba(255,255,255,.16)' : 'rgba(255,255,255,.07)') :
        hover ? '#fff' : accent;
    uiRound(ctx, x, y, w, h, 7, fill);
    uiText(ctx, label, x + w / 2, y + h / 2 + 1, size, !enabled ? 'rgba(255,255,255,.38)' : ghost ? '#e8eef8' : textColor, 'center', 'bold');
    if (!enabled)
        return false;
    if (phoneTakeClick(x, y, w, h))
    {
        sfx.click.play(undefined, .4);
        return true;
    }
    return false;
}

// a row of buttons with one chosen, returns the index if a different one was clicked
export function uiSegments(ctx, x, y, w, h, labels, current, enabled = true)
{
    const each = w / labels.length;
    uiRound(ctx, x, y, w, h, 7, 'rgba(255,255,255,.07)');
    let picked = -1;
    labels.forEach((label, i)=>
    {
        const on = i === current;
        const bx = x + i * each;
        if (on)
            uiRound(ctx, bx + 1, y + 1, each - 2, h - 2, 6, enabled ? '#ffc64a' : 'rgba(255,255,255,.2)');
        uiText(ctx, label, bx + each / 2, y + h / 2 + 1, 11, on ? (enabled ? '#1a1f2e' : '#cfd6e2') : enabled ? '#dbe4f2' : 'rgba(255,255,255,.32)', 'center', 'bold');
        if (enabled && !on && phoneTakeClick(bx, y, each, h))
        {
            picked = i;
            sfx.click.play(undefined, .4);
        }
    });
    return picked;
}

///////////////////////////////////////////////////////////////////////////////
// The whole phone

export function drawPhone()
{
    phoneLayout();
    const ctx = mainContext;
    ctx.save();
    ctx.translate(phone.x, phone.y);
    ctx.scale(phone.s, phone.s);

    const W = PHONE_W, H = phone.h;

    // body and screen
    uiRound(ctx, 0, 0, W, H, 26, '#0c0f16', '#3b4150', 2);
    uiRound(ctx, 6, 6, W - 12, H - 12, 21, phone.flash > 0 ? mixHex(phone.flash) : '#171c2a');

    // status bar
    uiText(ctx, formatClock(currentHour()), 22, 20, 12, '#dfe6f2', 'left', 'bold');
    uiRound(ctx, W / 2 - 34, 12, 68, 15, 8, '#05070b');
    drawSpeedButtons(ctx, W);

    // header: rating and money
    uiText(ctx, 'UpRate', 20, 46, 20, '#ffc64a', 'left', 'bold');
    uiText(ctx, `$${Math.round(run.money).toLocaleString()}`, W - 20, 46, 20, run.money < 0 ? '#ff7b6b' : '#9bf07a', 'right', 'bold');
    uiStars(ctx, 20, 72, 16, run.rating);
    uiText(ctx, run.rating.toFixed(2), 116, 73, 14, '#ffe9a8', 'left', 'bold');
    const need = ratingFloorForDay(run.day);
    uiText(ctx, `board wants ${need.toFixed(1)}+`, W - 20, 73, 11, run.rating < need ? '#ff8f7d' : '#97a3b8', 'right');

    // tabs at the bottom
    const tabsY = H - 50;
    const tabs = gameState === 'night' ?
        [['report', 'REPORT'], ['shop', 'UPGRADES'], ['control', 'CONTROL']] :
        [['feed', 'FEED'], ['shop', 'UPGRADES'], ['control', 'CONTROL']];
    if (gameState !== 'night' && phone.tab === 'report')
        phone.tab = 'feed';
    if (gameState === 'night' && phone.tab === 'feed')
        phone.tab = 'report';

    // the night's big button sits above the tabs
    const nightBar = gameState === 'night' ? 52 : 0;
    const contentTop = 88, contentBottom = tabsY - nightBar;
    drawTabContent(ctx, contentTop, contentBottom, W);

    if (nightBar)
    {
        const fired = run.report && run.report.fired;
        if (uiButton(ctx, 18, contentBottom + 8, W - 36, 38, `OPEN DAY ${run.day + 1}`, {size: 16, enabled: !fired}))
            startNextDay();
    }

    const tabW = (W - 24) / 3;
    tabs.forEach(([id, label], i)=>
    {
        const x = 12 + i * tabW, on = phone.tab === id;
        uiRound(ctx, x + 2, tabsY, tabW - 4, 32, 9, on ? '#ffc64a' : 'rgba(255,255,255,.07)');
        uiText(ctx, label, x + tabW / 2, tabsY + 17, 11.5, on ? '#1a1f2e' : '#c6d0e0', 'center', 'bold');

        // a count of things worth a look
        const badge = id === 'feed' ? phone.unread : id === 'shop' ? affordableCount() : 0;
        if (badge && !on)
        {
            uiRound(ctx, x + tabW - 24, tabsY - 6, 22, 15, 7, '#e5533d');
            uiText(ctx, badge > 99 ? '99' : '' + badge, x + tabW - 13, tabsY + 2, 10, '#fff', 'center', 'bold');
        }
        if (phoneTakeClick(x, tabsY, tabW, 34))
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
    return `rgb(${mix(23, 92)},${mix(28, 74)},${mix(42, 18)})`;
}

export function affordableCount()
{
    if (gameState === 'title')
        return 0;
    return UPGRADES.filter(up=> upgradeVisible(up) && !upgradeBlocked(up) && run.money >= upgradeCost(up)).length;
}

export function drawSpeedButtons(ctx, W)
{
    const labels = ['II', '1x', '2x', '3x'];
    const x = W - 122;
    const picked = uiSpeedSegments(ctx, x, 12, 104, 16, labels, gameSpeed);
    picked >= 0 && setGameSpeed(picked);
}

export function uiSpeedSegments(ctx, x, y, w, h, labels, current)
{
    const each = w / labels.length;
    let picked = -1;
    labels.forEach((label, i)=>
    {
        const bx = x + i * each, on = i === current;
        uiRound(ctx, bx + 1, y, each - 2, h, 5, on ? '#ffc64a' : 'rgba(255,255,255,.09)');
        uiText(ctx, label, bx + each / 2, y + h / 2 + .5, 10, on ? '#1a1f2e' : '#c6d0e0', 'center', 'bold');
        if (phoneTakeClick(bx, y, each, h))
            picked = i;
    });
    return picked;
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
    const y = top + 4 - phone.scroll[tab];

    let height = 0;
    if (tab === 'feed')
        height = drawFeed(ctx, y, W, top, bottom);
    else if (tab === 'shop')
        height = drawShop(ctx, y, W, top, bottom);
    else if (tab === 'control')
        height = drawControl(ctx, y, W);
    else if (tab === 'report')
        height = drawReport(ctx, y, W);
    phone.contentHeight[tab] = height + 10;

    ctx.restore();
    phone.clip = undefined;

    // a scroll bar when the list is long
    if (maxScroll > 0)
    {
        const barH = max(24, (bottom - top) * (bottom - top) / phone.contentHeight[tab]);
        const barY = top + (bottom - top - barH) * phone.scroll[tab] / maxScroll;
        uiRound(ctx, W - 11, barY, 3, barH, 2, 'rgba(255,255,255,.3)');
    }
}

///////////////////////////////////////////////////////////////////////////////
// FEED tab

export function drawFeed(ctx, y, W, top, bottom)
{
    // today so far
    const today = run.today, reviews = today.trips + today.quits;
    uiRound(ctx, 14, y, W - 28, 44, 9, 'rgba(255,255,255,.06)');
    uiText(ctx, `${today.trips}`, 36, y + 15, 15, '#fff', 'center', 'bold');
    uiText(ctx, 'trips', 36, y + 32, 10, '#97a3b8', 'center');
    uiText(ctx, `${today.quits}`, 92, y + 15, 15, today.quits ? '#ff8f7d' : '#fff', 'center', 'bold');
    uiText(ctx, 'stairs', 92, y + 32, 10, '#97a3b8', 'center');
    uiText(ctx, reviews ? (today.starSum / reviews).toFixed(1) : '-', 150, y + 15, 15, '#ffe9a8', 'center', 'bold');
    uiText(ctx, 'avg stars', 150, y + 32, 10, '#97a3b8', 'center');
    uiText(ctx, `$${today.income}`, 226, y + 15, 15, '#9bf07a', 'center', 'bold');
    uiText(ctx, 'earned today', 226, y + 32, 10, '#97a3b8', 'center');

    let rowY = y + 52;
    if (!run.feed.length)
        uiParagraph(ctx, 'Reviews land here as people finish their trips. Every review pays you, and better stars pay more.', 20, rowY + 14, W - 40, 13, '#aeb8c9');

    for (const review of run.feed)
    {
        const lines = uiWrap(ctx, review.text, W - 44, 12);
        const rowH = 33 + lines.length * 15;
        if (rowY + rowH > top && rowY < bottom)
        {
            uiRound(ctx, 14, rowY, W - 28, rowH - 5, 9, review.vip ? 'rgba(255,198,74,.17)' : 'rgba(255,255,255,.06)',
                review.vip ? 'rgba(255,198,74,.6)' : undefined);
            uiText(ctx, review.name, 23, rowY + 13, 12, review.vip ? '#ffd166' : '#e8eef8', 'left', 'bold');
            const nameW = ctx.measureText(review.name).width;
            if (review.vip)
            {
                uiRound(ctx, 27 + nameW, rowY + 6, 26, 14, 4, '#ffc64a');
                uiText(ctx, 'VIP', 40 + nameW, rowY + 14, 9.5, '#1a1f2e', 'center', 'bold');
            }
            uiStars(ctx, W - 124, rowY + 13, 11, review.stars);
            uiText(ctx, review.pay ? `+$${review.pay}` : '$0', W - 23, rowY + 13, 11, review.pay ? '#9bf07a' : '#ff8f7d', 'right', 'bold');
            lines.forEach((line, i)=> uiText(ctx, line, 23, rowY + 30 + i * 15, 12, '#bcc7d8'));
        }
        rowY += rowH;
    }
    return rowY - y;
}

///////////////////////////////////////////////////////////////////////////////
// UPGRADES tab

export function drawShop(ctx, y, W, top, bottom)
{
    let rowY = y;
    for (const cat of UPGRADE_CATS)
    {
        const items = UPGRADES.filter(up=> up.cat === cat.id && upgradeVisible(up));
        if (!items.length)
            continue;

        uiText(ctx, cat.label, 18, rowY + 10, 11, '#ffc64a', 'left', 'bold');
        rowY += 22;
        for (const up of items)
        {
            const level = upgradeNextLevel(up), cost = upgradeCost(up), blocked = upgradeBlocked(up);
            const descLines = uiWrap(ctx, level.desc, W - 44, 11.5);
            const rowH = 62 + descLines.length * 14;
            if (rowY + rowH > top && rowY < bottom)
            {
                uiRound(ctx, 14, rowY, W - 28, rowH - 6, 9, 'rgba(255,255,255,.06)');
                uiText(ctx, level.name, 23, rowY + 14, 13.5, '#fff', 'left', 'bold');

                // level pips, filled for levels owned
                if (!up.repeat && up.levels.length > 1)
                    up.levels.forEach((_, i)=>
                        uiRound(ctx, W - 26 - (up.levels.length - i) * 10, rowY + 10, 7, 7, 2, i < upgradeLevel(up.id) ? '#ffc64a' : 'rgba(255,255,255,.2)'));
                descLines.forEach((line, i)=> uiText(ctx, line, 23, rowY + 30 + i * 14, 11.5, '#bcc7d8'));

                const afford = run.money >= cost;
                const buttonY = rowY + rowH - 34, label = blocked || `BUY  $${cost.toLocaleString()}`;
                if (uiButton(ctx, W - 128, buttonY, 104, 24, label, {enabled: afford && !blocked, size: 12}))
                    buyUpgrade(up);
                if (up.repeat && gameState !== 'night')
                {
                    const waiting = run.pending.filter(id=> id === up.id).length;
                    uiText(ctx, waiting ? `${waiting} installing tonight` : 'Installs tonight', 23, buttonY + 12, 10.5, waiting ? '#9bf07a' : '#97a3b8');
                }
            }
            rowY += rowH;
        }
        rowY += 6;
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
        uiText(ctx, label, 18, rowY + 10, 11, '#ffc64a', 'left', 'bold');
        rowY += 24;
    };

    section('CABS');
    for (const cab of cabs)
    {
        uiRound(ctx, 14, rowY, W - 28, stats.tuning ? 66 : 38, 9, 'rgba(255,255,255,.06)');
        uiRound(ctx, 22, rowY + 8, 22, 22, 6, CAB_COLORS[cab.index % CAB_COLORS.length]);
        uiText(ctx, cab.letter, 33, rowY + 20, 14, '#1a1f2e', 'center', 'bold');

        const modes = ['manual', 'auto'];
        const picked = uiSegments(ctx, 52, rowY + 7, W - 76, 24, ['MANUAL', stats.dispatch ? 'AUTO' : 'AUTO (locked)'], modes.indexOf(cab.config.mode), stats.dispatch);
        if (picked >= 0)
            cab.config.mode = modes[picked];
        if (stats.tuning)
        {
            uiText(ctx, 'Zone', 24, rowY + 50, 11, '#97a3b8');
            const zones = ['all', 'low', 'high'];
            const zone = uiSegments(ctx, 62, rowY + 38, W - 86, 22, ['ALL', 'LOW', 'HIGH'], zones.indexOf(cab.config.zone));
            if (zone >= 0)
                cab.config.zone = zones[zone];
        }
        rowY += stats.tuning ? 72 : 44;
    }
    if (!stats.dispatch)
    {
        rowY += uiParagraph(ctx, 'Manual mode: click a shaft to queue a stop for that cab. Buy Cab Buttons, then Auto Dispatch, to hand this over to the machines.', 20, rowY + 6, W - 40, 11.5, '#97a3b8') + 6;
    }

    if (stats.tuning)
    {
        rowY += 4;
        section('ALGORITHM');
        const tuningRow = (label, options, current, apply)=>
        {
            uiText(ctx, label, 18, rowY + 9, 11.5, '#dbe4f2');
            const picked = uiSegments(ctx, 14, rowY + 20, W - 28, 24, options, current);
            picked >= 0 && apply(picked);
            rowY += 52;
        };
        tuningRow('Call priority', ['NEAREST', 'LONGEST WAIT', 'VIP FIRST'], run.priority, (i)=> run.priority = i);
        tuningRow('Idle cabs park at', ['STAY PUT', 'LOBBY', 'MIDDLE'], run.parking, (i)=> run.parking = i);
        tuningRow('Door hold', ['SHORT', 'NORMAL', 'LONG'], run.dwell, (i)=>
        {
            run.dwell = i;
            computeStats();
        });
    }

    rowY += 4;
    section('CLIENTELE POLICY');
    const policy = currentPolicy();
    if (!run.vipsArrived)
        rowY += uiParagraph(ctx, 'No high-value tenants yet. Once they move in you can choose who this building is really for.', 20, rowY + 6, W - 40, 11.5, '#97a3b8') + 6;
    else
    {
        const picked = uiSegments(ctx, 14, rowY, W - 28, 26, POLICIES.map(p=> p.name), run.policy, run.money >= POLICY_SWITCH_COST);
        if (picked >= 0)
        {
            run.money -= POLICY_SWITCH_COST;
            run.policy = picked;
        }
        rowY += 34;
        rowY += uiParagraph(ctx, policy.desc, 20, rowY + 6, W - 40, 11.5, '#bcc7d8');
        rowY += uiParagraph(ctx, `Switching costs $${POLICY_SWITCH_COST}.`, 20, rowY + 10, W - 40, 10.5, '#97a3b8') + 8;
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

    uiText(ctx, `Day ${report.day} report`, 18, rowY + 12, 17, '#fff', 'left', 'bold');
    rowY += 30;

    const row = (label, value, color = '#fff')=>
    {
        uiText(ctx, label, 20, rowY + 8, 12.5, '#bcc7d8');
        uiText(ctx, value, W - 20, rowY + 8, 13, color, 'right', 'bold');
        rowY += 20;
    };
    row('Trips completed', '' + report.trips);
    row('Took the stairs', '' + report.quits, report.quits ? '#ff8f7d' : '#fff');
    row('Average wait', `${report.avgWait.toFixed(0)}s`);
    row('Average stars', report.avgStars.toFixed(2), '#ffe9a8');
    if (report.vipTrips)
        row(`VIP trips (${report.vipTrips})`, `${report.vipStars.toFixed(2)} stars`, '#ffd166');
    row('App payouts', `+$${report.income}`, '#9bf07a');
    row('Maintenance bills', `-$${report.bills}`, '#ff8f7d');
    uiRound(ctx, 18, rowY + 1, W - 36, 1, 0, 'rgba(255,255,255,.2)');
    rowY += 5;
    row('Net today', `${report.net < 0 ? '-' : '+'}$${abs(report.net)}`, report.net < 0 ? '#ff8f7d' : '#9bf07a');
    rowY += 6;

    // the board's view
    const verdict = report.fired ? 'The board has fired you.' :
        report.broke ? 'In the red! The board issues a warning.' :
        report.lowRating ? `Below ${report.floorRating.toFixed(1)} stars! The board issues a warning.` :
        report.goodDay ? 'The board is delighted.' : 'The board is satisfied.';
    const bad = report.struck;
    const verdictLines = uiWrap(ctx, verdict, W - 56, 12.5, 'bold');
    const verdictH = 34 + verdictLines.length * 16;
    uiRound(ctx, 14, rowY, W - 28, verdictH, 9, bad ? 'rgba(229,83,61,.2)' : 'rgba(124,240,160,.12)', bad ? 'rgba(229,83,61,.7)' : 'rgba(124,240,160,.45)');
    verdictLines.forEach((line, i)=> uiText(ctx, line, 24, rowY + 14 + i * 16, 12.5, bad ? '#ffb5a9' : '#bdf5cd', 'left', 'bold'));
    const warnY = rowY + verdictH - 13;
    uiText(ctx, 'Warnings', 24, warnY, 11, '#bcc7d8');
    for (let i = 0; i < MAX_STRIKES; ++i)
        uiRound(ctx, 80 + i * 17, warnY - 6, 12, 12, 6, i < run.strikes ? '#e5533d' : 'rgba(255,255,255,.16)');
    rowY += verdictH + 10;

    // tomorrow
    uiText(ctx, 'BUILDING NEWS', 18, rowY + 9, 11, '#ffc64a', 'left', 'bold');
    rowY += 22;
    const news = run.news.length ? run.news : ['A quiet night. Everyone is staying put.'];
    for (const item of news)
    {
        uiText(ctx, '•', 18, rowY + 8, 12, '#ffc64a');
        rowY += uiParagraph(ctx, item, 30, rowY + 8, W - 52, 12, '#dbe4f2', 15) + 5;
    }

    if (report.best)
    {
        rowY += 6;
        uiText(ctx, 'TOP REVIEW', 18, rowY + 9, 11, '#ffc64a', 'left', 'bold');
        rowY += 22;
        uiStars(ctx, 20, rowY + 7, 11, report.best.stars);
        uiText(ctx, report.best.name, 88, rowY + 7, 11.5, '#e8eef8', 'left', 'bold');
        rowY += uiParagraph(ctx, `"${report.best.text}"`, 20, rowY + 24, W - 42, 12, '#bcc7d8', 15) + 20;
    }
    if (report.worst && report.worst !== report.best)
    {
        rowY += 6;
        uiText(ctx, 'WORST REVIEW', 18, rowY + 9, 11, '#ff8f7d', 'left', 'bold');
        rowY += 22;
        uiStars(ctx, 20, rowY + 7, 11, report.worst.stars);
        uiText(ctx, report.worst.name, 88, rowY + 7, 11.5, '#e8eef8', 'left', 'bold');
        rowY += uiParagraph(ctx, `"${report.worst.text}"`, 20, rowY + 24, W - 42, 12, '#bcc7d8', 15) + 20;
    }
    return rowY - y;
}
