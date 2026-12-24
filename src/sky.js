/*
    Vator Master - the sky's mood
    Turns the hour and the weather into the colors and light that the rest of the world is
    drawn with. atmosphere.js draws the sky itself. Only drawing code may read the mood, as the
    headless tests never set it.
*/

import { clamp, Color, lerp, lightSystem, percent, PI, vec2, WHITE } from 'littlejsengine';
import { run } from './state.js';
import { hexColor } from './draw.js';

export let mood;    // this frame's hour, colors and lamp level

///////////////////////////////////////////////////////////////////////////////
// Hour of the day to colors

// light is what the scene is multiplied by, so night needs no darker art
const SKY_KEYS =
[
    {h: 0,    top: '#0b1030', low: '#1a2147', light: '#4a5490'},
    {h: 5.5,  top: '#101a42', low: '#2d2f5e', light: '#5a609a'},
    {h: 7,    top: '#4a79b8', low: '#f7b98b', light: '#ffeada'},
    {h: 9,    top: '#3f8fdc', low: '#c4e8f7', light: '#ffffff'},
    {h: 16,   top: '#4793da', low: '#cfeaf4', light: '#ffffff'},
    {h: 17.6, top: '#5a78bd', low: '#fbc98d', light: '#fff0dc'},
    {h: 18.7, top: '#53509c', low: '#f6915f', light: '#e9b7a4'},
    {h: 20,   top: '#1c2158', low: '#6b3f72', light: '#5f629f'},
    {h: 24,   top: '#0b1030', low: '#1a2147', light: '#4a5490'},
];

function skyColors(hour)
{
    let i = 0;
    while (i < SKY_KEYS.length - 2 && hour >= SKY_KEYS[i + 1].h)
        ++i;
    const a = SKY_KEYS[i], b = SKY_KEYS[i + 1], t = percent(hour, a.h, b.h);
    const mix = (key)=> hexColor(a[key]).lerp(hexColor(b[key]), t);
    return {top: mix('top'), low: mix('low'), light: mix('light')};
}

// 1 at the middle of the sunset
export const duskAmount = (hour)=> clamp(1 - Math.abs(hour - 18.3) / 1.4) * (mood.rain ? .3 : 1);

// 0 in full daylight, 1 at full night
const nightAmount = (hour)=> hour < 12 ? percent(hour, 7.5, 5.5) : percent(hour, 18, 20);

// 0 with every lamp off, 1 with them all lit, a little ahead of the dark
const lampAmount = (hour)=> hour < 12 ? percent(hour, 8, 6.5) : percent(hour, 17, 18.7);

// where the sun is in the view, from 0 to 1 each way, after dark the moon takes its place on its own arc
export function sunPosition(hour)
{
    const t = nightAmount(hour) > .5 ? percent(hour, 18.5, 27) : percent(hour, 5.5, 19.6);
    return vec2(lerp(.04, .72, t), .28 + .56 * Math.sin(t * PI));
}

// every fourth day is wet, starting with the third
const isRaining = ()=> run.day % 4 === 3;

///////////////////////////////////////////////////////////////////////////////
// This frame

// called once a frame, before anything reads the mood
export function updateMood(hour)
{
    mood =
    {
        hour, sky: skyColors(hour), night: nightAmount(hour), lamps: lampAmount(hour), rain: isRaining(),
        outdoorColors: new Map,     // filled in by outdoor
    };
    if (mood.rain)
    {
        const gray = hexColor('#8fa0b4').lerp(hexColor('#232a44'), mood.night);
        mood.sky.top = mood.sky.top.lerp(gray, .88);
        mood.sky.low = mood.sky.low.lerp(gray.lerp(WHITE, .18 * (1 - mood.night)), .85);
        mood.sky.light = mood.sky.light.multiply(hexColor('#d3dcea'));
        mood.lamps = lerp(mood.lamps, 1, .35);
    }

    // light only shows where it is dark, more than that burns out one color channel and tints the rest
    mood.spill = mood.lamps * clamp((1 - mood.sky.light.g) * 1.7);
}

// false on a slow computer with the effects turned off, see setEffects
export const effectsOn = ()=> !!lightSystem?.enabled;

// Canvas pixels to a CSS pixel, without the effects a sharp screen gets fewer to fill. A phone has small writing and
// a weaker graphics chip, so it gets a little less with the effects and stays sharp without them.
export function effectsPixelRatio(on, deviceRatio, touch = false)
{
    const most = touch ? (on ? 1.5 : 2) : on ? 2 : 1;
    return Math.min(deviceRatio, most);
}

const NIGHT_LIGHT = new Color(.34, .38, .62);

// the color of a thing outdoors, only darkened here when the light system is not doing it
export const outdoorColor = (color)=> effectsOn() ? color : color.multiply(WHITE.lerp(NIGHT_LIGHT, mood.night));

// the same from a hex color, worked out once a frame
export function outdoor(hex)
{
    let color = mood.outdoorColors.get(hex);
    if (!color)
        mood.outdoorColors.set(hex, color = outdoorColor(hexColor(hex)));
    return color;
}
