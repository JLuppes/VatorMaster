// Boots the game without a page: no menus, drawing or sound, one frame at a time.
export const store = new Map();
globalThis.document ??= { body: {} };
Object.defineProperty(globalThis, 'localStorage', {
    value: {
        getItem: (key) => store.get(key) ?? null,
        setItem: (key, value) => store.set(key, String(value)),
        removeItem: (key) => store.delete(key),
    },
    configurable: true,
});

export const LJS = await import('littlejsengine');
export const state = await import('../src/state.js');
export const constants = await import('../src/constants.js');
export const progress = await import('../src/progress.js');
export const game = await import('../src/game.js');

const noop = () => {};
LJS.setHeadlessMode(true);
LJS.setEngineManualStep(true);
await LJS.engineInit(() => { game.createSounds(); game.backToAttract(); }, game.gameUpdate, noop, noop, noop, []);

// sends each idle manual cab to a rider's floor, or else to the longest queue
export function operateCabs()
{
    for (const cab of state.cabs)
    {
        if (cab.config.mode === 'auto' || cab.stops.length || cab.state !== 'idle')
            continue;
        const queues = cab.shaft.queues;
        const longest = queues.reduce((best, queue, floor) => queue.length > queues[best].length ? floor : best, 0);
        const floor = cab.riders[0]?.dest ?? (queues[longest].length ? longest : undefined);
        if (floor !== undefined)
            cab.command(floor);
    }
}

// steps until the day ends, and returns the number of frames it took
export function playDay(onStep = noop)
{
    const limit = (constants.DAY_SECONDS + constants.CLOSING_GRACE) * 60 + 60;
    let frames = 0;
    for (; state.gameState === 'day' && frames < limit; frames += 10)
    {
        operateCabs();
        LJS.engineStep(10);
        onStep();
    }
    return frames;
}
