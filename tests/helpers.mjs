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
const { Person } = await import('../src/people.js');
const { drawPhone } = await import('../src/phone.js');
const { phone } = await import('../src/phoneState.js');
export { phone };

// The engine's random functions all use Math.random, so replacing it makes a whole test file repeatable.
export function seedRandom(seed)
{
    Math.random = () => // mulberry32
    {
        seed = seed + 0x6D2B79F5 | 0;
        let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
        t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
        return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
}

// nobody turns up unless a test adds them, everyone is equally patient, and no tenant moves by chance
export function quietRandom()
{
    Math.random = () => .999;
}

const noop = () => {};
seedRandom(1);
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

// sets upgrade levels by id, without paying
export function setLevels(levels)
{
    Object.assign(state.run.levels, levels);
    progress.computeStats();
}

// a person beside the first shaft, who walks up and joins the queue
export function addRider(origin, dest, { vip = false, type = 'office' } = {})
{
    const { shafts, left } = state.building;
    return new Person(shafts[0].x - 2, origin, dest, undefined, type, vip, left + .6);
}

// steps frame by frame, and returns the floors where the cab's doors opened, in order
export function stopsMade(cab, frames)
{
    const floors = [];
    let last = cab.state;
    for (let i = 0; i < frames; ++i)
    {
        LJS.engineStep(1);
        if (cab.state === 'open' && last !== 'open')
            floors.push(cab.floorNow);
        last = cab.state;
    }
    return floors;
}

// a canvas context that draws nothing and remembers where each text went
function fakeContext()
{
    const context = {
        texts: [],
        fillText: (text, x, y) => context.texts.push({ text, x, y }),
        measureText: (text) => ({ width: text.length * 6 }),
    };
    return new Proxy(context, { get: (target, key) => key in target ? target[key] : noop });
}

export function drawPhoneTexts()
{
    const context = fakeContext();
    drawPhone(game.startNextDay, context);
    return context.texts;
}

// clicks the first text on the phone that reads exactly like this, the screen is tall enough to need no scrolling
export function tapPhone(label)
{
    LJS.mainCanvasSize.set(1280, 3000);
    const texts = drawPhoneTexts(), found = texts.find(({ text }) => text === label);
    if (!found)
        throw new Error(`the phone does not show "${label}", only: ${texts.map(({ text }) => text).join(' | ')}`);
    phone.click = LJS.vec2(found.x, found.y);
    drawPhoneTexts();
}
