/*
    Vator Master - the look
    One set of colors and corner sizes for the phone, the HUD and the notes drawn over the
    world. The menus use the same values as CSS variables in index.html.

    Ink neutrals with ivory text carry everything. Gold is kept for the main action, what is
    active now, and stars. Green is money in, coral is trouble. Nothing else gets a hue.
*/

export const UI_FONT = '"Trebuchet MS", Verdana, sans-serif';

export const UI =
{
    body:     '#0e1119',              // the phone's case
    screen:   '#171b27',
    card:     '#222838',
    cardHigh: '#30384c',              // hovered, and tracks that sit on a card
    line:     '#3a4359',
    overlay:  'rgba(18,22,33,.9)',    // panels over the world

    text:     '#f7f1e3',
    soft:     '#c3c9d6',
    faint:    '#98a1b5',
    onGold:   '#1d1a12',

    gold:     '#ffc64a',
    goldHigh: '#ffd87f',
    goldTint: 'rgba(255,198,74,.16)',
    good:     '#8fe388',
    bad:      '#ff8d78',
    badTint:  'rgba(255,110,88,.13)',
    goodTint: 'rgba(143,227,136,.11)',
    alert:    '#e5533d',
};

// corners: cards and panels, things to press, small chips
export const RADIUS = {card: 10, control: 8, chip: 4};

export const HUD_W = 372, HUD_H = 56;   // in phone units, so it grows with the phone

// what has to be bigger for a finger than for a mouse, in phone units
export const MOUSE_SIZES =
{
    speed: {x: 152, y: 13, w: 130, h: 24, reach: 0},    // reach is how far above and below it a press still counts
    row: 24, zoneRow: 22, policyRow: 26,                // the heights of rows of buttons
    buy: 28, buyNote: 45, shopRow: 60,
    night: 40,
    chip: 10, small: 10.5,                              // text
};
export const TOUCH_SIZES =
{
    speed: {x: 110, y: 9, w: 172, h: 30, reach: 7},
    row: 34, zoneRow: 34, policyRow: 34,
    buy: 40, buyNote: 58, shopRow: 74,
    night: 44,
    chip: 11, small: 11,
};
export const MENU_BUTTON = {x: 10, y: 8, w: 46, h: HUD_H}; // beside the clock, only for touch
