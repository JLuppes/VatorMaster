/*
    Vator Master - the effects fallback
    Turns the lighting effects off on a phone or tablet that cannot keep up with them, unless the
    player has set them. Computers never do this, their players have the option in the menu.
*/

import { averageFPS, timeReal } from 'littlejsengine';
import { gameState } from './state.js';
import { setEffects } from './atmosphere.js';
import { handheld } from './pointer.js';
import { effectsOn } from './sky.js';
import { getMenu, getSaveData, saveData, showMenuToast } from './lib/menus.js';

const SLOW_FPS = 40, SLOW_SECONDS = 5;

let slowFor = 0, lastTime = 0;

// how long the game has been slow without a break
export const addSlowTime = (total, fps, seconds)=> fps < SLOW_FPS ? total + seconds : 0;

const playerChose = ()=> getSaveData().options?.effects !== undefined;

// called once a frame while a day is being played
export function watchFrameRate()
{
    if (!handheld || gameState !== 'day' || !effectsOn() || playerChose())
        return;

    // a long gap is a page that was hidden or a menu that was open, not a slow frame
    const seconds = timeReal - lastTime;
    lastTime = timeReal;
    if (seconds < 1)
        slowFor = addSlowTime(slowFor, averageFPS, seconds);
    if (slowFor < SLOW_SECONDS)
        return;

    slowFor = 0;
    setEffects(false);
    showOffInMenu();
    showMenuToast({title: 'LIGHTING EFFECTS OFF', text: 'They were slowing the game down. Options turns them back on.', position: 'bottom-left'});
}

// Setting the menu's toggle also saves it, as if the player had chosen. Taking that out again means the next visit
// tries the effects afresh, and whatever the player does choose is kept.
function showOffInMenu()
{
    getMenu('options').getItem('effects').setValue(false);
    delete getSaveData().options.effects;
    saveData({});
}
