/*
    Vator Master - first day coaching
    The hint under the clock, and what the player has already found out.
*/

import { touchMode } from './pointer.js';
import { building, cabs, gameState, run } from './state.js';

export const hint = {boarded: false, shopOpened: false};
export function markFirstBoarding() { hint.boarded = true; }
export function markShopOpened(tab) { if (tab === 'shop') hint.shopOpened = true; }

export function currentHint()
{
    if (gameState !== 'day' || run.day > 2)
        return '';
    const anyStops = cabs.some(c=> c.stops.length || c.state !== 'idle');
    const click = touchMode ? 'Tap' : 'Click';
    const someoneWaiting = building.shafts.some(s=> s.queues.some(q=> q.length));
    if (!hint.boarded)
        return someoneWaiting && !anyStops ? `People are waiting! ${click} inside the shaft at their floor to send that cab there.` :
            anyStops ? 'Doors open when the cab arrives, and people get on.' :
            'Good morning. Your job is the cabs. Watch the floors for people heading to the doors.';
    if (!run.today.trips && !run.today.quits)
        return `Gold figures in the shaft are riders who want that floor, one figure each. ${click} there to queue the stop.`;
    if (!hint.shopOpened && run.money >= 70)
        return 'Riders rated you, and that paid you. Spend it in the UPGRADES tab on the phone.';
    if (run.day === 1 && touchMode)
        return 'Tip: hold a finger on someone to see where they are going. Tap a queued stop again to cancel it. Pinch to zoom, then drag to look around.';
    if (run.day === 1)
        return `Tip: hover a floor and press ${cabs.length > 1 ? 'a cab number' : '1'} to send ${cabs.length > 1 ? 'that cab' : 'the cab'} there. Click a queued stop again to cancel it. Space pauses.`;
    return '';
}
