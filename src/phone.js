/*
    Vator Master - the phone
    The UpRate app every resident uses, and the player's main screen. It is drawn on the 2D
    canvas above everything, as an immediate mode UI. Layout numbers are in phone units, 300
    wide. phoneTabs.js draws what is in each tab.
    Not built on uiSystem: see docs/adr/0001-phone-and-hud-not-on-uisystem.md.
*/

import { clamp, lerp, mainContext, max } from 'littlejsengine';
import { gameSpeed, gameState, run, sfx } from './state.js';
import { ratingFloorForDay, UPGRADES } from './constants.js';
import { setGameSpeed } from './clock.js';
import { markShopOpened } from './hint.js';
import { phone, PHONE_W, phoneLayout, phoneShows, phoneTakeClick } from './phoneState.js';
import { drawControl, drawFeed, drawReport, drawShop } from './phoneTabs.js';
import { uiButton, uiHover, uiRound, uiSegments, uiStars, uiTabIcon, uiText } from './phoneUi.js';
import { upgradeBlocked, upgradeCost, upgradeVisible } from './progress.js';
import { RADIUS, UI } from './theme.js';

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

function mixHex(amount)
{
    const mix = (a, b)=> Math.round(lerp(a, b, amount));
    return `rgb(${mix(23, 92)},${mix(27, 74)},${mix(39, 18)})`;
}

function affordableCount()
{
    if (gameState === 'title')
        return 0;
    return UPGRADES.filter(up=> upgradeVisible(up) && !upgradeBlocked(up) && run.money >= upgradeCost(up)).length;
}

function drawTabContent(ctx, top, bottom, W)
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
