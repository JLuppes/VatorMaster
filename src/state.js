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

// these two are emptied in place, taking the objects out of the engine is up to the caller
export function clearCrowd() { crowd.length = 0; }
export function clearCabs()  { cabs.length = 0; }

// how many levels of an upgrade are owned, here so constants.js depends on nothing but state
export const upgradeLevel = (id)=> run.levels[id] || 0;
