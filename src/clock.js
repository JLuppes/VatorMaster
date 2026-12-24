/*
    Vator Master - the clock
    How far the day and the night have run, the hour that makes it, and the game's speed.
*/

import { lerp, min, setTimeScale } from 'littlejsengine';
import { gameState, setSpeedValue } from './state.js';
import { DAY_END_HOUR, DAY_SECONDS, DAY_START_HOUR, RUSH_HOURS } from './constants.js';

// in seconds, one object because game.js moves them on and imports are read-only
export const clock =
{
    day:     0,     // into this day
    closing: 0,     // since closing time
    night:   0,     // since the night began
};

export function currentHour()
{
    if (gameState === 'night' || gameState === 'over')
        return min(DAY_END_HOUR + clock.night * .25, 21.5);
    if (gameState === 'title')
        return 19.6; // dusk, with the lights coming on
    return lerp(DAY_START_HOUR, DAY_END_HOUR, clock.day / DAY_SECONDS);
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
