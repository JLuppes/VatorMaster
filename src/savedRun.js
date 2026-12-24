/*
    Vator Master - the saved run
    A run is saved at the start of each day, when the tower is empty, so only the books, the
    tenants and the cab settings are kept. A save that fails any check is ignored whole,
    because half a tower is worse than a fresh start.
*/

import { getSaveData, saveData } from './lib/menus.js';
import { building, run } from './state.js';
import {
    MAX_FLOORS, MAX_LANES, MAX_STRIKES, POLICIES, SCENARIOS, TENANT_TYPES, UPGRADES,
} from './constants.js';
import { computeStats } from './progress.js';
import { addRoomColumn, addShaftColumn, layoutBuilding } from './building.js';

const SAVE_VERSION = 1;   // raise this when the format changes, older saves are then ignored
const MAX_SHAFTS = 3;
const MAX_FEED = 40;

// the parts of the run that are kept as they are
const RUN_KEYS = ['day', 'startDay', 'money', 'rating', 'strikes', 'levels', 'boughtCabs', 'boughtShafts',
    'policy', 'priority', 'parking', 'dwell', 'vipsArrived', 'totalEarned', 'feed', 'cabConfigs'];
const ROOM_KEYS = ['type', 'name', 'seed', 'starSum', 'reviews'];

const pick = (from, keys)=> Object.fromEntries(keys.map(key=> [key, from[key]]));

export function saveRun()
{
    const saved =
    {
        version:  SAVE_VERSION,
        scenario: run.scenario.id,
        ...pick(run, RUN_KEYS),
        floors:   building.floors,
        columns:  building.columns.map(column=> column.kind === 'shaft' ?
            {kind: 'shaft', cabCount: column.shaft.cabCount} :
            {kind: 'room', cells: column.cells.map(room=> pick(room, ROOM_KEYS))}),
    };

    // a copy, as the run goes on changing after this
    saveData({run: JSON.parse(JSON.stringify(saved))});
}

export const clearSavedRun = ()=> saveData({run: null});

///////////////////////////////////////////////////////////////////////////////
// Checking a save

const isObject = (v)=> !!v && typeof v === 'object' && !Array.isArray(v);
const isWhole = (v, low, high = Number.MAX_SAFE_INTEGER)=> Number.isSafeInteger(v) && v >= low && v <= high;
const isAmount = (v)=> Number.isFinite(v) && v >= 0;

const isRoom = (room)=> isObject(room) && typeof room.name === 'string' && isWhole(room.seed, 0) &&
    isAmount(room.starSum) && isWhole(room.reviews, 0) &&
    (room.type === undefined || room.type === null || Object.hasOwn(TENANT_TYPES, room.type));

const isColumn = (column, floors)=> isObject(column) && (column.kind === 'shaft' ? isWhole(column.cabCount, 1, MAX_LANES) :
    column.kind === 'room' && Array.isArray(column.cells) && column.cells.length === floors && column.cells.every(isRoom));

const isLevel = ([id, level])=>
{
    const up = UPGRADES.find(u=> u.id === id);
    return !!up && !up.repeat && isWhole(level, 0, up.levels.length);
};

const isCabConfig = (config)=> isObject(config) &&
    ['manual', 'auto'].includes(config.mode) && ['all', 'low', 'high'].includes(config.zone);

const isReview = (review)=> isObject(review) && typeof review.name === 'string' && typeof review.text === 'string' &&
    Number.isFinite(review.stars) && Number.isFinite(review.pay);

function isSavedRun(s)
{
    if (!isObject(s) || s.version !== SAVE_VERSION || !SCENARIOS.some(level=> level.id === s.scenario))
        return false;
    if (!isWhole(s.day, 1) || !isWhole(s.startDay, 1, s.day) || !Number.isFinite(s.money) || !isAmount(s.totalEarned))
        return false;
    if (!Number.isFinite(s.rating) || s.rating < 1 || s.rating > 5 || !isWhole(s.strikes, 0, MAX_STRIKES - 1))
        return false;
    if (!isWhole(s.boughtCabs, 0) || !isWhole(s.boughtShafts, 0) || typeof s.vipsArrived !== 'boolean')
        return false;
    if (!isWhole(s.policy, 0, POLICIES.length - 1) || ![s.priority, s.parking, s.dwell].every(v=> isWhole(v, 0, 2)))
        return false;
    if (!isObject(s.levels) || !Object.entries(s.levels).every(isLevel))
        return false;
    if (!Array.isArray(s.feed) || s.feed.length > MAX_FEED || !s.feed.every(isReview))
        return false;
    if (!isWhole(s.floors, 2, MAX_FLOORS) || !Array.isArray(s.columns) || !s.columns.every(c=> isColumn(c, s.floors)))
        return false;

    const shafts = s.columns.filter(c=> c.kind === 'shaft');
    const cabCount = shafts.reduce((sum, c)=> sum + c.cabCount, 0);
    return isWhole(shafts.length, 1, MAX_SHAFTS) && shafts.length < s.columns.length &&
        Array.isArray(s.cabConfigs) && s.cabConfigs.length === cabCount && s.cabConfigs.every(isCabConfig);
}

// the saved run if there is one that can be played, otherwise undefined
export function getSavedRun()
{
    const saved = getSaveData().run;
    return isSavedRun(saved) ? saved : undefined;
}

///////////////////////////////////////////////////////////////////////////////
// Going back to it, over a new run and an empty building. The cabs are built after this.

export function restoreRun(saved)
{
    const copy = structuredClone(saved);
    Object.assign(run, pick(copy, RUN_KEYS));
    run.scenario = SCENARIOS.find(level=> level.id === copy.scenario);

    building.floors = copy.floors;
    building.columns = [];
    building.shafts = [];
    for (const column of copy.columns)
    {
        if (column.kind === 'shaft')
            addShaftColumn(column.cabCount);
        else
            addRoomColumn(true).cells.forEach((room, floor)=>
                Object.assign(room, pick(column.cells[floor], ROOM_KEYS), {type: column.cells[floor].type ?? undefined}));
    }
    layoutBuilding();
    computeStats();
}
