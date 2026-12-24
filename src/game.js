/*
    Vator Master
    Run the elevators of a growing tower. People want to be somewhere else, and rate
    you on a phone app that pays you for every trip. Spend it on better cabs, better
    signs and finally on machines that do your job, before the board loses patience.

    game.js holds the day cycle, input, camera, HUD and menus. main.js starts the engine.
*/

import {
    abs, cameraFit, cameraPos, cameraScale, clamp, Color, engineObjectsDestroy,
    keyDirection, keyWasPressed, lerp, mainCanvasSize, mainContext, min, mouseIsDown, mousePos,
    mousePosScreen, mouseWasPressed, mouseWheel, paused, percent, setCameraPos, setCameraScale,
    setCanvasPixelRatio, setDebugKey, setFontDefault, setSoundVolume, setTimeScale, TileInfo,
    timeDelta, toggleFullscreen, vec2,
} from 'littlejsengine';
import {
    building, cabs, crowd, gameSpeed, gameState, run, selectedCab, setCabs, setCrowd,
    setGameState, setIcons, setSelectedCab, setSfx, setSpeedValue, sfx, stats,
} from './state.js';
import {
    CAB_H, CLOSING_GRACE, DAY_END_HOUR, DAY_SECONDS, DAY_START_HOUR, FLOOR_H, LANE_W, SCENARIOS,
    START_TENANTS, TENANT_TYPES,
} from './constants.js';
import { applyScenario, makeDayReport, newRun, resetDayStats, submitReview } from './progress.js';
import {
    box, createBuilding, drawFloorNumber, drawTower, floorLabel, floorY, hexColor,
    overnightChanges,
} from './building.js';
import { drawBackdrop } from './backdrop.js';
import { spawnPeople } from './people.js';
import { clearSavedRun, getSavedRun, restoreRun, saveRun } from './savedRun.js';
import { applyPendingConstruction, rebuildCabs } from './cabs.js';
import {
    drawPhone, mouseOverPhone, phone, PHONE_FONT, phoneInput, phoneScreenWidth, uiRound, uiText,
    uiWrap,
} from './phone.js';
import {
    bindPauseKey, clearSubmenuStack, createHelpMenu, createMenu, createOptionsMenu,
    createPauseMenu, createTitleMenu, getMenu, getSaveData, hideAllMenus, hideMenu, installAutoPause,
    isPlaying, popMenu, pushMenu, quitToTitle, resetBestScore, saveDataInit, setPlaying,
    showConfirmDialog, showGameOverDialog, showMenu, submitBestScore,
} from './lib/menus.js';
import { SoundGenerator } from './lib/gameFx.js';
import { DEFAULT_ICON_NAMES, drawToTexture, initDefaultAtlas } from './lib/textureGenerator.js';

export let dayClock = 0;         // seconds into this day
export let closingClock = 0;     // seconds since closing time
export let nightClock = 0;       // seconds since the night began
export let currentScenario = SCENARIOS[0]; // restarting plays this level again

// camera state: the fit to the tower, eased, plus the player's zoom and pan
export let fitScale = 20, fitPos = vec2(0, 10), viewZoom = 1, viewPan = vec2();
export let dragLast;

///////////////////////////////////////////////////////////////////////////////
// Clock

export function currentHour()
{
    if (gameState === 'night' || gameState === 'over')
        return min(DAY_END_HOUR + nightClock * .25, 21.5);
    if (gameState === 'title')
        return 8.5;
    return lerp(DAY_START_HOUR, DAY_END_HOUR, dayClock / DAY_SECONDS);
}

export function formatClock(hour)
{
    const h = Math.floor(hour), m = Math.floor((hour - h) * 6) * 10;
    return `${(h + 11) % 12 + 1}:${m ? m : '00'} ${h < 12 ? 'AM' : 'PM'}`;
}

export function rushLabel(hour)
{
    if (gameState === 'night')
        return 'CLOSED';
    if (hour >= DAY_END_HOUR)
        return 'CLOSING UP';
    if (hour < 10)
        return 'MORNING RUSH';
    if (hour >= 11.5 && hour < 14)
        return 'LUNCH RUSH';
    if (hour >= 16.5)
        return 'EVENING RUSH';
    return 'STEADY';
}

export function setGameSpeed(speed)
{
    setSpeedValue(speed);
    setTimeScale(gameState === 'night' ? 1 : speed);
}

///////////////////////////////////////////////////////////////////////////////
// The flow of a run

export function startRun(scenario = currentScenario)
{
    currentScenario = scenario;
    clearTower();
    newRun();
    createBuilding();
    rebuildCabs();
    applyScenario(scenario);
    beginPlay();
}

// pick up a saved run at the start of its day
export function continueRun(saved = getSavedRun())
{
    clearTower();
    newRun();
    createBuilding();
    restoreRun(saved);
    currentScenario = run.scenario;
    rebuildCabs();
    beginPlay();
}

function beginPlay()
{
    hint.stage = 0;
    hint.boarded = hint.shopOpened = hint.delivered = false;
    phone.tab = 'feed';
    phone.unread = 0;
    viewZoom = 1;
    viewPan = vec2();
    startDay();
    setPlaying(true);
}

export function clearTower()
{
    engineObjectsDestroy();
    setCrowd([]);
    setCabs([]);
}

export function startDay()
{
    setGameState('day');
    dayClock = closingClock = nightClock = 0;
    resetDayStats();
    setGameSpeed(1);
    phone.tab = 'feed';
    phone.unread = 0;
    phone.scroll.feed = 0;
    saveRun();
    sfx.morning.play(undefined, .5);
}

// what the level picker shows, worked out from the level so it cannot go out of date
export function scenarioLabel(scenario)
{
    const count = scenario.cabs || 1;
    return `${scenario.name}: day ${scenario.day || 1}, ${scenario.floors || START_TENANTS.length + 1} floors, ${count}${scenario.auto ? ' auto' : ''} cab${count > 1 ? 's' : ''}`;
}

export const scenarioIsStandard = ()=> run.scenario === SCENARIOS[0];

export function finishDay()
{
    // anyone stranded at closing time is not happy about it
    for (const person of [...crowd])
    {
        if (person.state !== 'exit' && person.state !== 'quit')
            submitReview(person, true, true);
        person.destroy();
    }
    setCrowd([]);
    for (const shaft of building.shafts)
        shaft.queues = shaft.queues.map(()=> []);

    makeDayReport();
    setGameState('night');
    nightClock = 0;
    setTimeScale(1);

    if (run.report.fired)
    {
        setGameState('over');
        clearSavedRun();

        // only the real game counts for the record, a later level starts with the days on the clock
        const tenure = run.day - run.startDay + 1;
        const best = scenarioIsStandard() && submitBestScore(tenure);
        setPlaying(false);
        showGameOverDialog({
            customMessage: `You ran the cabs for ${tenure} day${tenure > 1 ? 's' : ''} and earned $${run.totalEarned.toLocaleString()} before the board let you go.${best ? '\n\nA new personal best!' : ''}`,
            submitBest: false,
            onContinue: ()=> quitToTitle(backToAttract),
        });
        return;
    }

    run.news = overnightChanges();
    applyPendingConstruction();
    phone.tab = 'report';
    phone.scroll.report = 0;
    sfx.evening.play(undefined, .5);
}

export function startNextDay()
{
    ++run.day;
    run.report = undefined;
    startDay();
}

///////////////////////////////////////////////////////////////////////////////
// First day coaching

export const hint = {stage: 0, boarded: false, shopOpened: false, delivered: false};
export function markFirstBoarding() { hint.boarded = true; }
export function markShopOpened(tab) { if (tab === 'shop') hint.shopOpened = true; }

export function currentHint()
{
    if (gameState !== 'day' || run.day > 2)
        return '';
    const anyStops = cabs.some(c=> c.stops.length || c.state !== 'idle');
    const someoneWaiting = building.shafts.some(s=> s.queues.some(q=> q.length));
    if (!hint.boarded)
        return someoneWaiting && !anyStops ? 'People are waiting! Click inside the shaft at their floor to send that cab there.' :
            anyStops ? 'Doors open when the cab arrives, and people get on.' :
            'Good morning. Your job is the cabs. Watch the floors for people heading to the doors.';
    if (!run.today.trips && !run.today.quits)
        return 'Gold figures in the shaft are riders who want that floor, one figure each. Click there to queue the stop.';
    if (!hint.shopOpened && run.money >= 70)
        return 'Riders rated you, and that paid you. Spend it in the UPGRADES tab on the phone.';
    if (run.day === 1)
        return `Tip: hover a floor and press ${cabs.length > 1 ? 'a cab number' : '1'} to send ${cabs.length > 1 ? 'that cab' : 'the cab'} there. Click a queued stop again to cancel it. Space pauses.`;
    return '';
}

///////////////////////////////////////////////////////////////////////////////
export function gameInit()
{
    setCanvasPixelRatio(Math.min(devicePixelRatio, 2));
    setDebugKey('Backquote');   // Esc is the pause menu, the debug overlay moves out of its way
    setFontDefault('"Trebuchet MS", Verdana, sans-serif');
    setIcons(makeIcons());
    createSounds();
    initSave();
    createMenus();
    backToAttract();
    showMenu('title');
}

// the usual shapes, with one that is not used here repainted as a fade from solid at the top to clear
function makeIcons()
{
    const all = initDefaultAtlas();
    const fade = drawToTexture(DEFAULT_ICON_NAMES.indexOf('pentagon'), (ctx)=>
    {
        const gradient = ctx.createLinearGradient(0, 50, 0, 450);
        gradient.addColorStop(0, '#ffff');
        gradient.addColorStop(1, '#fff0');
        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, 500, 500);
    });
    // Painting a tile also uploads the atlas again. That matters: initDefaultAtlas leaves it with straight
    // alpha, which this engine version blends as premultiplied, and every soft edge gets a bright rim.

    // only the middle of the tile is used, so nothing of its empty edges shows
    all.fade = new TileInfo(fade.pos.add(fade.size.scale(.1)), fade.size.scale(.8), fade.textureInfo);
    return all;
}

export function createSounds()
{
    setSfx({
        ding:    new SoundGenerator({frequency: 988, release: .35, volume: .5, randomness: 0, shape: 1}),
        door:    new SoundGenerator({frequency: 120, release: .12, volume: .3, noise: .2, slide: .2}),
        click:   new SoundGenerator({frequency: 620, release: .05, volume: .4}),
        cancel:  new SoundGenerator({frequency: 320, release: .07, volume: .4, slide: -.5}),
        tip:     new SoundGenerator({frequency: 900, release: .12, volume: .5, pitchJump: 600, pitchJumpTime: .05}),
        vipTip:  new SoundGenerator({frequency: 700, release: .3, volume: .7, pitchJump: 500, pitchJumpTime: .07, repeatTime: .14}),
        quit:    new SoundGenerator({frequency: 170, release: .22, volume: .7, slide: -.3, noise: .15}),
        buy:     new SoundGenerator({frequency: 500, release: .28, volume: .7, slide: .35, repeatTime: .08, pitchJump: 250}),
        morning: new SoundGenerator({frequency: 520, release: .5, volume: .5, pitchJump: 260, pitchJumpTime: .14, randomness: 0}),
        evening: new SoundGenerator({frequency: 660, release: .6, volume: .5, pitchJump: -220, pitchJumpTime: .18, randomness: 0}),
    });
    setSoundVolume(.7);
}

// the save holds the longest tenure in days, anything else in its place starts over
export function initSave()
{
    saveDataInit('VatorMaster');
    const best = getSaveData().bestScore;
    if (best !== undefined && !(Number.isSafeInteger(best) && best >= 0))
        resetBestScore();
}

// starting over replaces the saved run, so ask first if there are finished days to lose
function confirmNewRun(onYes)
{
    const saved = getSavedRun();
    if (!saved || saved.day === saved.startDay)
        return onYes();
    showConfirmDialog({
        title:   'START OVER?',
        message: `This replaces your saved run, now on day ${saved.day}.`,
        onYes,
    });
}

function refreshContinue()
{
    const saved = getSavedRun(), button = getMenu('title').getItem('continue');
    button.setVisible(!!saved);
    saved && button.setLabel(`CONTINUE DAY ${saved.day}`);
}

function createMenus()
{
    installAutoPause();

    createTitleMenu({
        title:      'VATOR MASTER',
        subtitle:   'Going up. Eventually.',
        titleFx:    {fill: 'gold'},
        playLabel:  'CLOCK IN',
        playGlow:   true,
        onPlay:     ()=> confirmNewRun(()=> startRun(SCENARIOS[0])),
        onShow:     refreshContinue,
        revealOnClick: false,
        showBest:   true,
        formatBest: (n)=> n ? `Longest tenure: ${n} day${n > 1 ? 's' : ''}` : 'New on the job',
        items:
        [
            {type:'button', id:'continue', label:'CONTINUE', onClick: ()=>
            {
                hideMenu('title');
                continueRun();
            }},
            {type:'button', label:'LEVELS',      onClick: ()=> pushMenu('levels')},
            {type:'button', label:'HOW TO PLAY', onClick: ()=> pushMenu('help')},
            {type:'button', label:'OPTIONS',     onClick: ()=> pushMenu('options')},
        ],
    });
    createMenu({
        id:     'levels',
        title:  'LEVELS',
        onHide: popMenu,
        items:
        [
            ...SCENARIOS.flatMap((scenario)=>
            [
                {type:'button', label: scenarioLabel(scenario), title: scenario.desc, onClick: ()=> confirmNewRun(()=>
                {
                    clearSubmenuStack();
                    hideAllMenus();
                    startRun(scenario);
                })},
            ]),
            {type:'separator'},
            {type:'button', label:'BACK', onClick: ()=> hideMenu('levels')},
        ],
    });
    createHelpMenu({
        title: 'HOW TO PLAY',
        text:  'Get people where they are going. When they finish a trip they rate you on the UpRate app, and the app pays you. Better ratings pay more, and if people wait too long they take the stairs and leave one star.\n\n' +
               'CLICK A SHAFT at a floor to queue a stop for that cab. Click elsewhere on a floor to send the selected cab. Click a stop again to cancel it. Gold figures in a shaft are riders who want that floor, one figure each. A numbered badge is a queued stop and its place in that cab\'s order.\n\n' +
               'Keys: 1-9 send a cab to the floor under the mouse. Tab selects the next cab. Space pauses. Wheel zooms, arrows or WASD pan when zoomed, right-drag pans.\n\n' +
               'Each night you get paid out, pay the bills, and the board checks your rating. Three warnings and you are fired. Good days clear a warning.\n\n' +
               'The game saves at the start of each day. If you leave, you continue from that morning.',
    });
    createOptionsMenu({
        extraItems: [{type:'button', label:'FULLSCREEN', onClick: toggleFullscreen}],
        showResetBest: true,
        resetBestLabel: 'RESET LONGEST TENURE',
    });
    createPauseMenu({
        onRestart: ()=> confirmNewRun(startRun),
        onQuit:    ()=> quitToTitle(backToAttract),
        extraItems:
        [
            {type:'button', label:'HOW TO PLAY', onClick: ()=> pushMenu('help')},
            {type:'button', label:'OPTIONS',     onClick: ()=> pushMenu('options')},
        ],
    });
}

// the empty morning tower behind the title menu
export function backToAttract()
{
    clearTower();
    newRun();
    createBuilding();
    rebuildCabs();
    setGameState('title');
    setGameSpeed(1);
}

///////////////////////////////////////////////////////////////////////////////
export function gameUpdate()
{
    if (gameState !== 'day')
        return;

    const hour = currentHour();
    dayClock += timeDelta;
    if (hour < DAY_END_HOUR)
        spawnPeople(hour);
    else
    {
        // closing up: finish the last trips, or send them home
        closingClock += timeDelta;
        if (!crowd.length || closingClock > CLOSING_GRACE)
            finishDay();
    }
}

///////////////////////////////////////////////////////////////////////////////
export function gameUpdatePost()
{
    updateCamera();
    if (gameState === 'night')
        nightClock += 1 / 60;
    if (paused || !isPlaying())
        return;

    phoneInput();
    towerInput();
    bindPauseKey();
    if (keyWasPressed('Space') && gameState === 'day')
        setGameSpeed(gameSpeed ? 0 : 1);
}

// which floor and cab the mouse is on, if any
export function mouseTarget()
{
    const m = mousePos;
    if (mouseOverPhone() || m.x < building.left - 2 || m.x > building.right || m.y < 0 || m.y >= floorY(building.floors))
        return {};
    const floor = Math.floor(m.y / FLOOR_H);
    for (const cab of cabs)
        if (abs(m.x - cab.pos.x) < LANE_W / 2)
            return {floor, cab};
    return {floor};
}

export function towerInput()
{
    const target = mouseTarget();

    if (mouseWasPressed(0) && !mouseOverPhone() && target.floor !== undefined && gameState === 'day')
    {
        const cab = target.cab || cabs[selectedCab];
        setSelectedCab(cab.index);
        cab.command(target.floor);
    }

    // number keys send that cab to the hovered floor
    for (let i = 0; i < min(cabs.length, 9); ++i)
        if (keyWasPressed(`Digit${i + 1}`) && target.floor !== undefined && gameState === 'day')
        {
            setSelectedCab(i);
            cabs[i].command(target.floor);
        }
    if (keyWasPressed('Tab'))
        setSelectedCab((selectedCab + 1) % cabs.length);

    // zoom at the mouse, and pan once zoomed in
    if (mouseWheel && !mouseOverPhone())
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
                viewPan = viewPan.subtract(mousePosScreen.subtract(dragLast).scale(1 / cameraScale).multiply(vec2(1, -1)));
            dragLast = mousePosScreen.copy();
        }
        else
            dragLast = undefined;
    }
}

export function updateCamera()
{
    const hudSpace = 60; // pixels kept clear over the tower for the clock
    const top = floorY(building.floors) + 3.5, bottom = -5.4;
    const center = vec2((building.left + building.right) / 2, (top + bottom) / 2);
    const size = vec2(building.right - building.left + 5, top - bottom);

    // the engine works out the fit, then the view eases to it
    cameraFit(center, size, 0, {right: phoneScreenWidth(), top: hudSpace});
    const targetScale = min(cameraScale, 46), targetPos = cameraPos.copy();
    fitScale = lerp(fitScale, targetScale, .06);
    fitPos = fitPos.lerp(targetPos, .06);

    const halfExtra = size.scale(.5);
    viewPan = vec2(clamp(viewPan.x, -halfExtra.x, halfExtra.x), clamp(viewPan.y, -halfExtra.y, halfExtra.y));
    setCameraScale(fitScale * viewZoom);
    setCameraPos(fitPos.add(viewPan));
}

///////////////////////////////////////////////////////////////////////////////
export function gameRender()
{
    const hour = currentHour();
    drawBackdrop(hour);
    drawTower(hour);

    // the row under the mouse
    if (gameState === 'day' && !paused)
    {
        const target = mouseTarget();
        if (target.floor !== undefined)
        {
            const y = floorY(target.floor);
            box(building.left, y, building.right - building.left, FLOOR_H - .24, new Color(1, 1, 1, .1));
            const cab = target.cab || cabs[selectedCab];
            const x = cab.pos.x;
            box(x - LANE_W / 2, y, LANE_W, FLOOR_H - .24, cab.cabColor.scale(1, .3));
            drawFloorNumber(target.floor, hexColor('#ffc64a'));
        }
    }
}

///////////////////////////////////////////////////////////////////////////////
export function gameRenderPost()
{
    drawTooltip();
    drawHud();
    drawPhone();
}

export function drawHud()
{
    const ctx = mainContext;
    const hour = currentHour();
    const width = mainCanvasSize.x - phoneScreenWidth();

    // the clock, top left over the sky
    ctx.save();
    const panelW = min(width - 20, 340);
    uiRound(ctx, 10, 8, panelW, 46, 10, 'rgba(16,20,32,.78)');
    uiText(ctx, `DAY ${run.day}`, 22, 22, 15, '#ffc64a', 'left', 'bold');
    uiText(ctx, formatClock(hour), 22, 41, 13, '#fff', 'left', 'bold');

    const rush = rushLabel(hour);
    const barX = 102, barW = panelW - 114;
    uiText(ctx, rush, barX, 22, 11.5, rush.includes('RUSH') ? '#ff9a6b' : '#bcd3e6', 'left', 'bold');

    // the day as a bar, with the rush hours marked
    uiRound(ctx, barX, 35, barW, 8, 4, 'rgba(255,255,255,.15)');
    const mark = (from, to)=> uiRound(ctx, barX + barW * percent(from, 7, 19), 35, barW * (percent(to, 7, 19) - percent(from, 7, 19)), 8, 3, 'rgba(255,154,107,.55)');
    mark(7.5, 10);
    mark(11.5, 14);
    mark(16.5, 19);
    uiRound(ctx, barX + barW * percent(hour, 7, 19) - 1.5, 32, 3, 14, 1.5, '#fff');

    // coaching for the first days
    const tip = currentHint();
    if (tip && isPlaying() && !paused)
    {
        const tipWidth = min(width - 40, 560);
        const lines = uiWrap(ctx, tip, tipWidth - 24, 15, 'bold');
        const tipH = lines.length * 20 + 14;
        const tipY = 62;
        uiRound(ctx, 10, tipY, tipWidth, tipH, 10, 'rgba(255,198,74,.96)');
        lines.forEach((line, i)=> uiText(ctx, line, 22, tipY + 17 + i * 20, 15, '#20242f', 'left', 'bold'));
    }

    // paused banner
    if (gameState === 'day' && gameSpeed === 0 && !paused)
    {
        const cx = width / 2, cy = mainCanvasSize.y * .5;
        uiRound(ctx, cx - 120, cy - 28, 240, 56, 12, 'rgba(16,20,32,.85)');
        uiText(ctx, 'PAUSED  (Space)', cx, cy + 1, 22, '#ffc64a', 'center', 'bold');
    }
    ctx.restore();
}

export function drawTooltip()
{
    if (paused || !isPlaying() || mouseOverPhone())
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

    let text;
    if (best)
    {
        const tenant = TENANT_TYPES[best.tenantType];
        text = `${best.vip ? 'VIP ' : ''}${best.name} (${tenant.label})  to floor ${floorLabel(best.dest)}`;
        if (best.state === 'queue')
            text += `  waited ${best.waited.toFixed(0)}s`;
    }
    else
    {
        const target = mouseTarget();
        if (target.cab && abs(mousePos.y - target.cab.pos.y - CAB_H / 2) < CAB_H / 2)
        {
            const floors = [...new Set(target.cab.riders.map(r=> floorLabel(r.dest)))];
            text = `Cab ${target.cab.letter}: ${target.cab.riders.length}/${stats.capacity} riders${floors.length ? ', going to ' + floors.join(' ') : ''}`;
        }
    }
    if (!text)
        return;

    const ctx = mainContext;
    ctx.save();
    ctx.font = `bold 13px ${PHONE_FONT}`;
    const w = ctx.measureText(text).width + 18;
    const x = min(mousePosScreen.x + 14, mainCanvasSize.x - phoneScreenWidth() - w - 4), y = mousePosScreen.y + 14;
    uiRound(ctx, x, y, w, 24, 6, 'rgba(16,20,32,.92)');
    uiText(ctx, text, x + 9, y + 12.5, 13, '#fff', 'left', 'bold');
    ctx.restore();
}
