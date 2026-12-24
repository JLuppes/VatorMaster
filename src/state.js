/*
    Vator Master - shared state
    Values that more than one module reads and some module replaces. Imports are read-only,
    so replacing one goes through its setter. Readers always see the current value.
*/

export let building;        // the tower, see createBuilding
export let icons;           // name to TileInfo from initDefaultAtlas
export const crowd = [];    // every person in the tower
export const cabs = [];
export let selectedCab = 0; // index of the cab that takes clicks outside of any lane
export let run;             // everything about the current game
export const stats = {};    // numbers derived from upgrades, see computeStats
export let gameState = 'title'; // title, day, night, over
export let gameSpeed = 1;   // 0 is paused
export let sfx = {};

export function setBuilding(value)    { building = value; }
export function setIcons(value)       { icons = value; }
export function setSelectedCab(value) { selectedCab = value; }
export function setRun(value)         { run = value; }
export function setGameState(value)   { gameState = value; }
export function setSpeedValue(value)  { gameSpeed = value; }
export function setSfx(value)         { sfx = value; }

// take every object in the crowd or cabs list out of the engine, and empty the list in place
export function destroyAll(list)
{
    for (const object of list)
        object.destroy();
    list.length = 0;
}

// how many levels of an upgrade are owned, here because cabs.js needs it, and progress.js imports cabs.js
export const upgradeLevel = (id)=> run.levels[id] || 0;
