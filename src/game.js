/*
    Vator Master
    Run the elevators of a growing tower. People want to be somewhere else, and rate
    you on a phone app that pays you for every trip. Spend it on better cabs, better
    signs and finally on machines that do your job, before the board loses patience.

    game.js holds the start of the game, the day cycle and the engine's callbacks. main.js
    starts the engine.
*/

import {
    clamp, keyWasPressed, lerp, min, paused, setCanvasPixelRatio, setDebugKey, setFontDefault,
    setSoundVolume, setTimeScale, smoothStep, TileInfo, timeDelta, timeReal,
} from 'littlejsengine';
import {
    building, cabs, crowd, destroyAll, gameSpeed, gameState, run, setGameState, setIcons, setSfx, sfx,
} from './state.js';
import { CLOSING_GRACE, DAY_END_HOUR, SCENARIOS } from './constants.js';
import { createAtmosphere, rooftopSteam, updateAtmosphere } from './atmosphere.js';
import { createBuilding, floorY, overnightChanges } from './building.js';
import { applyPendingConstruction, rebuildCabs } from './cabs.js';
import { cameraInput, resetView, updateCamera } from './camera.js';
import { clock, currentHour, setGameSpeed } from './clock.js';
import { watchFrameRate } from './effectsFallback.js';
import { hint } from './hint.js';
import { drawHud, drawTooltip, hudTouch } from './hud.js';
import { createMenus } from './menuSetup.js';
import { Person, spawnPeople } from './people.js';
import { drawPhone } from './phone.js';
import { phone, phoneInput } from './phoneState.js';
import {
    clearFrame, dropGesture, gesture, handheld, initPointer, secondsNow, touchMode, trackHold,
} from './pointer.js';
import { applyScenario, makeDayReport, newRun, resetDayStats, submitReview } from './progress.js';
import { clearSavedRun, getSavedRun, restoreRun, saveRun } from './savedRun.js';
import { effectsPixelRatio } from './sky.js';
import { UI_FONT } from './theme.js';
import { towerInput } from './towerInput.js';
import { SoundGenerator } from './lib/gameFx.js';
import {
    bindPauseKey, getSaveData, isMenuVisible, isPlaying, quitToTitle, resetBestScore, saveDataInit, setPlaying,
    showGameOverDialog, showMenu, submitBestScore,
} from './lib/menus.js';
import { DEFAULT_ICON_NAMES, drawToTexture, initDefaultAtlas } from './lib/textureGenerator.js';

let currentScenario = SCENARIOS[0]; // restarting plays this level again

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
    resetView(touchMode);
    startDay();
    setPlaying(true);
}

function clearTower()
{
    destroyAll(crowd);
    destroyAll(cabs);
}

function startDay()
{
    setGameState('day');
    clock.day = clock.closing = clock.night = 0;
    resetDayStats();
    setGameSpeed(1);
    phone.tab = 'feed';
    phone.unread = 0;
    phone.scroll.feed = 0;
    saveRun();
    sfx.morning.play(undefined, .5);
}

const scenarioIsStandard = ()=> run.scenario === SCENARIOS[0];

export function finishDay()
{
    // anyone stranded at closing time is not happy about it
    for (const person of crowd)
        if (person.state !== 'exit' && person.state !== 'quit')
            submitReview(person, true);
    destroyAll(crowd);
    for (const shaft of building.shafts)
        shaft.queues = shaft.queues.map(()=> []);

    makeDayReport();
    setGameState('night');
    clock.night = 0;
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

// the empty morning tower behind the title menu
export function backToAttract()
{
    clearTower();
    newRun();
    createBuilding();
    rebuildCabs();
    setGameState('title');
    setGameSpeed(1);
    touchMode && resetView(); // a phone's run is nearly always zoomed in
}

///////////////////////////////////////////////////////////////////////////////
// Setup

export function gameInit()
{
    initPointer();
    setCanvasPixelRatio(effectsPixelRatio(true, devicePixelRatio, handheld));
    setDebugKey('Backquote');   // Esc is the pause menu, the debug overlay moves out of its way
    setFontDefault(UI_FONT);
    setIcons(makeIcons());
    createSounds();
    initSave();
    backToAttract();
    createAtmosphere();
    createMenus({startRun, continueRun, backToAttract});
    showMenu('title');
    handheld && document.addEventListener('visibilitychange', pauseWhenHidden);
}

// a phone that was locked or switched to another app comes back to the pause menu, not to a day already running
function pauseWhenHidden()
{
    if (document.hidden && gameState === 'day' && isPlaying() && !isMenuVisible())
        showMenu('pause');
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

///////////////////////////////////////////////////////////////////////////////
// The engine calls these every frame

export function gameUpdate()
{
    if (gameState !== 'day')
        return;

    const hour = currentHour();
    clock.day += timeDelta;
    if (hour < DAY_END_HOUR)
        spawnPeople(hour);
    else
    {
        // closing up: finish the last trips, or send them home
        clock.closing += timeDelta;
        if (!crowd.length || clock.closing > CLOSING_GRACE)
            finishDay();
    }
}

export function gameUpdatePost()
{
    updateCamera();
    rooftopSteam();
    if (gameState === 'title')
        animateTitle();
    if (gameState === 'night')
        clock.night += timeDelta; // this runs on paused frames too, so the evening goes on behind a menu
    if (paused || !isPlaying())
    {
        dropGesture(gesture);
        return;
    }

    watchFrameRate();
    trackHold(gesture, secondsNow());
    hudTouch();
    phoneInput();
    towerInput();
    cameraInput();
    clearFrame(gesture);
    bindPauseKey();
    if (keyWasPressed('Space') && gameState === 'day')
        setGameSpeed(gameSpeed ? 0 : 1);
}

// Behind the title one cab goes about its evening. The menu pauses the game, so it is moved here.
const TITLE_STOPS = [0, 3, 1, 4, 2, 5];
function animateTitle()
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

export function gameRender()
{
    updateAtmosphere(); // the world itself is drawn by its layers, see atmosphere.js
}

export function gameRenderPost()
{
    touchMode || drawTooltip();
    drawHud();
    touchMode && drawTooltip(); // over the hint, as it sits higher than the finger
    drawPhone(startNextDay);
}
