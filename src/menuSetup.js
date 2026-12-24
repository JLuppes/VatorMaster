/*
    Vator Master - the menus
    What the title, level, help, options and pause menus hold. lib/menus.js runs them.
*/

import { toggleFullscreen } from 'littlejsengine';
import { SCENARIOS, START_TENANTS } from './constants.js';
import { setEffects } from './atmosphere.js';
import { levelPicture } from './levelCards.js';
import { handheld, isPhone } from './pointer.js';
import { getSavedRun } from './savedRun.js';
import {
    clearSubmenuStack, createHelpMenu, createMenu, createOptionsMenu, createPauseMenu,
    createTitleMenu, getMenu, hideAllMenus, hideMenu, installAutoPause, popMenu, pushMenu,
    quitToTitle, setOrientationLock, showConfirmDialog,
} from './lib/menus.js';

// what the level picker shows, worked out from the level so it cannot go out of date
function scenarioLabel(scenario)
{
    const count = scenario.cabs || 1;
    return `${scenario.name}\nDay ${scenario.day || 1}, ${scenario.floors || START_TENANTS.length + 1} floors\n${count}${scenario.auto ? ' auto' : ''} cab${count > 1 ? 's' : ''}`;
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

// a phone is played on its side: ask for that, and hold it there while the page is full screen
function keepPhoneSideways()
{
    setOrientationLock('landscape', {
        title: 'Turn your phone sideways',
        text:  'The tower and the UpRate app need the width.',
    });
    document.addEventListener('fullscreenchange', ()=>
        document.fullscreenElement && screen.orientation?.lock?.('landscape').catch(()=> {})); // not every browser can
}

export function createMenus({startRun, continueRun, backToAttract})
{
    const canFullscreen = !handheld || document.fullscreenEnabled; // an iPhone cannot
    installAutoPause();
    isPhone() && keepPhoneSideways();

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
        text:  (handheld ?
               'MOVE THE CABS\nTap a shaft at a floor to queue a stop. Tap it again to cancel. Tap a room to send the selected cab. To select a cab, send it somewhere or tap its letter in the Control tab.\n\n' :
               'MOVE THE CABS\nClick a shaft at a floor to queue a stop. Click it again to cancel. Click a room to send the selected cab.\n\n') +
               'READ THE SHAFT\nGold figures are riders who want that floor. Numbered badges are queued stops, in order.\n\n' +
               'GET PAID\nFast trips earn stars, and stars earn money. Anyone who waits too long takes the stairs and leaves one star. Three warnings from the board and you are fired. Good days clear a warning.\n\n' +
               (handheld ?
               'TOUCH\nHold a finger on a person, a cab or a room to see who it is. Pinch to zoom, then drag to look around. Drag a list to scroll it. The button at the top left pauses.\n\n' :
               'KEYS\n1 to 9 send a cab to the floor under the mouse. Tab picks the next cab. Space pauses. Wheel zooms, arrows, WASD or right-drag pan.\n\n') +
               'The game saves each morning.',
    });
    createOptionsMenu({
        extraItems:
        [
            {type:'toggle', id:'effects', label:'LIGHTING EFFECTS', value: true, persist:'effects', onChange: setEffects},
            ...canFullscreen ? [{type:'button', label:'FULLSCREEN', onClick: toggleFullscreen}] : [],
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
