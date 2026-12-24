/*
    Vator Master
    Run the elevators of a growing tower. People want to be somewhere else, and rate
    you on a phone app that pays you for every trip. Spend it on better cabs, better
    signs and finally on machines that do your job, before the board loses patience.

    game.js holds the day cycle, input, camera, HUD and menus. main.js starts the engine.
*/

import {
    abs, cameraFit, cameraPos, cameraScale, clamp, Color, keyDirection, keyWasPressed, lerp,
    mainCanvasSize, mainContext, min, mouseIsDown, mousePos, mousePosScreen, mouseWasPressed,
    mouseWheel, paused, percent, setCameraPos, setCameraScale, setCanvasPixelRatio, setDebugKey,
    setFontDefault, setSoundVolume, setTimeScale, smoothStep, TileInfo, timeDelta,
    timeReal, toggleFullscreen, vec2,
} from 'littlejsengine';
import {
    building, cabs, clearCabs, clearCrowd, crowd, gameSpeed, gameState, run, selectedCab,
    setGameState, setIcons, setSelectedCab, setSfx, setSpeedValue, sfx, stats,
} from './state.js';
import {
    CAB_H, CLOSING_GRACE, DAY_END_HOUR, DAY_SECONDS, DAY_START_HOUR, FLOOR_H, LANE_W, RUSH_HOURS,
    SCENARIOS, START_TENANTS, TENANT_TYPES,
} from './constants.js';
import { applyScenario, makeDayReport, newRun, resetDayStats, submitReview } from './progress.js';
import {
    box, createBuilding, drawFloorNumber, floorLabel, floorY, hexColor,
    overnightChanges, roomColumns,
} from './building.js';
import { createAtmosphere, rooftopSteam, setEffects, updateAtmosphere } from './atmosphere.js';
import { Person, spawnPeople } from './people.js';
import { clearSavedRun, getSavedRun, restoreRun, saveRun } from './savedRun.js';
import { applyPendingConstruction, rebuildCabs } from './cabs.js';
import {
    drawPhone, mouseOverPhone, phone, phoneInput, phoneScreenWidth, uiHeading, uiRound, uiText,
    uiWrap,
} from './phone.js';
import { levelPicture } from './levelCards.js';
import { RADIUS, UI, UI_FONT } from './theme.js';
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
        return 19.6; // dusk, with the lights coming on
    return lerp(DAY_START_HOUR, DAY_END_HOUR, dayClock / DAY_SECONDS);
}

export function formatClock(hour)
{
    const h = Math.floor(hour), m = Math.floor((hour - h) * 6) * 10;
    return `${(h + 11) % 12 + 1}:${m ? m : '00'} ${h < 12 ? 'AM' : 'PM'}`;
}

// the first rush is named from opening time and the last until closing, a little wider than the day bar marks them
export function rushLabel(hour)
{
    const [morning, lunch, evening] = RUSH_HOURS;
    if (gameState === 'night')
        return 'CLOSED';
    if (hour >= DAY_END_HOUR)
        return 'CLOSING UP';
    if (hour < morning[1])
        return 'MORNING RUSH';
    if (hour >= lunch[0] && hour < lunch[1])
        return 'LUNCH RUSH';
    if (hour >= evening[0])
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
    hint.boarded = hint.shopOpened = false;
    phone.tab = 'feed';
    phone.unread = 0;
    viewZoom = 1;
    viewPan = vec2();
    startDay();
    setPlaying(true);
}

export function clearTower()
{
    for (const object of [...crowd, ...cabs])
        object.destroy();
    clearCrowd();
    clearCabs();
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
    return `${scenario.name}\nDay ${scenario.day || 1}, ${scenario.floors || START_TENANTS.length + 1} floors\n${count}${scenario.auto ? ' auto' : ''} cab${count > 1 ? 's' : ''}`;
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
    clearCrowd();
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

export const hint = {boarded: false, shopOpened: false};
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
    backToAttract();
    createAtmosphere();
    createMenus();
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
        playLabel:  'CLOCK IN',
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
            {type:'grid', columns: 3, cells: SCENARIOS.map((scenario)=>
            ({
                label: scenarioLabel(scenario), title: scenario.desc, earned: true,
                onClick: ()=> confirmNewRun(()=>
                {
                    clearSubmenuStack();
                    hideAllMenus();
                    startRun(scenario);
                }),
            }))},
            {type:'separator'},
            {type:'button', label:'BACK', onClick: ()=> hideMenu('levels')},
        ],
    });
    document.querySelectorAll('[data-menu-id="levels"] .ljs-grid-icon').forEach((icon, i)=>
        icon.append(levelPicture(SCENARIOS[i], i)));
    createHelpMenu({
        title: 'HOW TO PLAY',
        text:  'MOVE THE CABS\nClick a shaft at a floor to queue a stop. Click it again to cancel. Click a room to send the selected cab.\n\n' +
               'READ THE SHAFT\nGold figures are riders who want that floor. Numbered badges are queued stops, in order.\n\n' +
               'GET PAID\nFast trips earn stars, and stars earn money. Anyone who waits too long takes the stairs and leaves one star. Three warnings from the board and you are fired. Good days clear a warning.\n\n' +
               'KEYS\n1 to 9 send a cab to the floor under the mouse. Tab picks the next cab. Space pauses. Wheel zooms, arrows, WASD or right-drag pan.\n\n' +
               'The game saves each morning.',
    });
    createOptionsMenu({
        extraItems:
        [
            {type:'toggle', label:'LIGHTING EFFECTS', value: true, persist:'effects', onChange: setEffects},
            {type:'button', label:'FULLSCREEN', onClick: toggleFullscreen},
        ],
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
    rooftopSteam();
    if (gameState === 'title')
        animateTitle();
    if (gameState === 'night')
        nightClock += timeDelta; // this runs on paused frames too, so the evening goes on behind a menu
    if (paused || !isPlaying())
        return;

    phoneInput();
    towerInput();
    bindPauseKey();
    if (keyWasPressed('Space') && gameState === 'day')
        setGameSpeed(gameSpeed ? 0 : 1);
}

// Behind the title one cab goes about its evening. The menu pauses the game, so it is moved here.
const TITLE_STOPS = [0, 3, 1, 4, 2, 5];
export function animateTitle()
{
    const cab = cabs[0], legTime = 4.5, travel = .62;
    if (!cab.riders.length)
        for (let i = 0; i < 2; ++i)
        {
            const rider = new Person(cab.pos.x, 0, 3, undefined, i ? 'office' : 'apartment', false, 0);
            rider.state = 'ride';
            rider.cab = cab;
            cab.riders.push(rider);
        }
    const leg = Math.floor(timeReal / legTime), part = timeReal / legTime % 1;
    const stop = (i)=> floorY(TITLE_STOPS[i % TITLE_STOPS.length]);
    cab.pos.y = lerp(stop(leg), stop(leg + 1), smoothStep(min(part / travel, 1)));
    cab.doorOpen = clamp(Math.min(part - travel, 1 - part) * 12);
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
    // pixels kept clear for the clock over the tower, or for the title menu beside it
    const title = gameState === 'title';
    const hudSpace = title ? 10 : HUD_H * phone.s + 18;
    const menuSpace = title ? min(mainCanvasSize.x * .42, 520) : 0;
    const top = floorY(building.floors) + 3.5, bottom = -5.4;
    const center = vec2((building.left + building.right) / 2, (top + bottom) / 2);
    const size = vec2(building.right - building.left + 5, top - bottom);

    // the engine works out the fit, then the view eases to it
    cameraFit(center, size, 0, {left: menuSpace, right: phoneScreenWidth(), top: hudSpace});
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
    updateAtmosphere(); // the world itself is drawn by its layers, see atmosphere.js
}

// the row under the mouse
export function drawTargetHighlight()
{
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
            drawFloorNumber(target.floor, hexColor(UI.gold));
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

const HUD_W = 372, HUD_H = 56;   // in phone units, so it grows with the phone

export function drawHud()
{
    if (gameState === 'title')
        return;
    const ctx = mainContext, hour = currentHour(), scale = phone.s;
    const width = (mainCanvasSize.x - phoneScreenWidth()) / scale, height = mainCanvasSize.y / scale;

    ctx.save();
    ctx.scale(scale, scale);

    // the clock, top left over the sky
    const panelW = min(width - 20, HUD_W);
    uiRound(ctx, 10, 8, panelW, HUD_H, RADIUS.card, UI.overlay);
    uiHeading(ctx, `DAY ${run.day}`, 24, 24, UI.gold);
    uiText(ctx, formatClock(hour), 24, 45, 19, UI.text, 'left', 'bold');

    const rush = rushLabel(hour), rushing = rush.includes('RUSH');
    const barX = 126, barW = panelW - 130;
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
        uiText(ctx, 'Space to resume', cx, cy + 17, 13, UI.soft, 'center');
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
    const x = min(mousePosScreen.x / scale + 14, (mainCanvasSize.x - phoneScreenWidth()) / scale - w - 4);
    const y = min(mousePosScreen.y / scale + 14, mainCanvasSize.y / scale - h - 4);
    uiRound(ctx, x, y, w, h, RADIUS.control, UI.overlay);
    uiText(ctx, title, x + 12, y + 14, 13, UI.text, 'left', 'bold');
    uiText(ctx, detail, x + 12, y + 30, 12, UI.soft);
    ctx.restore();
}
