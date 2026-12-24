/*
    Vator Master - the phone's tabs
    What each tab shows: the review feed, the shop, cab controls and the nightly report. Each one
    draws itself from y down and returns its height.
*/

import { abs, clamp, max } from 'littlejsengine';
import {
    cabs, gameState, run, selectedCab, setSelectedCab, sfx, stats, upgradeLevel,
} from './state.js';
import {
    CAB_COLORS, MAX_STRIKES, POLICIES, POLICY_SWITCH_COST, UPGRADE_CATS, UPGRADES,
} from './constants.js';
import { phoneTakeClick, uiSizes } from './phoneState.js';
import {
    uiButton, uiCard, uiHeading, uiParagraph, uiRound, uiSegments, uiStars, uiText, uiWrap,
} from './phoneUi.js';
import {
    buyUpgrade, computeStats, currentPolicy, pendingCount, upgradeBlocked, upgradeCost,
    upgradeNextLevel, upgradeVisible,
} from './progress.js';
import { touchMode } from './pointer.js';
import { RADIUS, UI } from './theme.js';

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
                uiText(ctx, 'VIP', textX + nameW + 18, rowY + 15.5, uiSizes().chip, UI.onGold, 'center', 'bold');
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
    const buttonW = 84, buttonX = W - 24 - buttonW, sizes = uiSizes();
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
            const rowH = max(sizes.shopRow, 40 + descLines.length * 14);
            if (rowY + rowH > top && rowY < bottom)
            {
                uiCard(ctx, rowY, rowH - 6);
                uiText(ctx, level.name, 24, rowY + 16, 13.5, UI.text, 'left', 'bold');
                descLines.forEach((line, i)=> uiText(ctx, line, 24, rowY + 33 + i * 14, 11.5, UI.soft));

                const afford = run.money >= cost;
                if (uiButton(ctx, buttonX, rowY + 8, buttonW, sizes.buy, blocked || `$${cost.toLocaleString()}`,
                    {enabled: afford && !blocked, size: blocked ? 11 : 14, progress: blocked ? 0 : clamp(run.money / cost)}))
                    buyUpgrade(up);

                // under the price: levels owned, or when the builders come
                const waiting = pendingCount(up.id);
                if (up.repeat && gameState !== 'night' && (waiting || !blocked))
                    uiText(ctx, waiting ? `${waiting} tonight` : 'built tonight', buttonX + buttonW / 2, rowY + sizes.buyNote, 11, waiting ? UI.good : UI.faint, 'center');
                else if (!up.repeat && up.levels.length > 1)
                    up.levels.forEach((_, i)=>
                        uiRound(ctx, buttonX + buttonW / 2 + (i - up.levels.length / 2) * 13 + 1, rowY + sizes.buyNote - 2, 11, 4, 2, i < upgradeLevel(up.id) ? UI.gold : UI.line));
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
    const sizes = uiSizes();
    let rowY = y;
    const section = (label)=>
    {
        uiHeading(ctx, label, 18, rowY + 6);
        rowY += 20;
    };

    section('CABS');
    for (const cab of cabs)
    {
        const modeH = sizes.row + 14, cardH = modeH + (stats.tuning ? sizes.zoneRow + 6 : 0);
        uiCard(ctx, rowY, cardH);
        const chipH = sizes.row - 2;
        uiRound(ctx, 22, rowY + 8, 22, chipH, RADIUS.control - 2, CAB_COLORS[cab.index % CAB_COLORS.length]);
        uiText(ctx, cab.letter, 33, rowY + 9 + chipH / 2, 14, UI.onGold, 'center', 'bold');
        touchMode && chooseCab(ctx, cab, rowY, modeH);

        const modes = ['manual', 'auto'];
        const picked = uiSegments(ctx, 52, rowY + 7, W - 76, sizes.row, ['Manual', stats.dispatch ? 'Auto' : 'Auto (locked)'], modes.indexOf(cab.config.mode), stats.dispatch);
        if (picked >= 0)
            cab.config.mode = modes[picked];
        if (stats.tuning)
        {
            uiText(ctx, 'Zone', 24, rowY + modeH + 1 + sizes.zoneRow / 2, 11, UI.faint);
            const zones = ['all', 'low', 'high'];
            const zone = uiSegments(ctx, 62, rowY + modeH, W - 86, sizes.zoneRow, ['All', 'Low', 'High'], zones.indexOf(cab.config.zone));
            if (zone >= 0)
                cab.config.zone = zones[zone];
        }
        rowY += cardH + 6;
    }
    if (!stats.dispatch)
    {
        rowY += uiParagraph(ctx, `Manual mode: ${touchMode ? 'tap' : 'click'} a shaft to queue a stop for that cab. Buy Cab Buttons, then Auto Dispatch, to hand this over to the machines.`, 20, rowY + 6, W - 40, 11.5, UI.faint) + 6;
    }

    if (stats.tuning)
    {
        rowY += 10;
        section('ALGORITHM');
        const tuningRow = (label, options, current, apply)=>
        {
            uiText(ctx, label, 18, rowY + 9, 12, UI.text);
            const picked = uiSegments(ctx, 14, rowY + 20, W - 28, sizes.row, options, current);
            picked >= 0 && apply(picked);
            rowY += sizes.row + 28;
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
        const picked = uiSegments(ctx, 14, rowY, W - 28, sizes.policyRow, POLICIES.map(p=> p.name), run.policy, run.money >= POLICY_SWITCH_COST);
        if (picked >= 0)
        {
            run.money -= POLICY_SWITCH_COST;
            run.policy = picked;
        }
        rowY += sizes.policyRow + 8;
        rowY += uiParagraph(ctx, policy.desc, 20, rowY + 6, W - 40, 11.5, UI.soft);
        rowY += uiParagraph(ctx, `Switching costs $${POLICY_SWITCH_COST}.`, 20, rowY + 10, W - 40, sizes.small, UI.faint) + 8;
    }
    return rowY - y;
}

// Tapping a cab's letter picks it, and a tap on a room sends it. The mouse has the Tab key and the highlight for that.
function chooseCab(ctx, cab, y, h)
{
    if (cab.index === selectedCab)
        uiRound(ctx, 20, y + 6, 26, h - 12, RADIUS.control, undefined, UI.text, 2);
    if (phoneTakeClick(14, y, 37, h))
    {
        setSelectedCab(cab.index);
        sfx.click.play(undefined, .4);
    }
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
