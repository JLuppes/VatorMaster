/*
    Vator Master - the city
    What is around the tower: the skyline, the street with its trees, cars and lamps, and the rain.
*/

import {
    cameraPos, Color, drawRect, drawTile, getCameraSize, hsl, lerp, Light, mod, ParallaxLayer, PI,
    RandomGenerator, time, vec2, WHITE,
} from 'littlejsengine';
import { building, icons } from './state.js';
import { box, hexColor } from './draw.js';
import { clearOutdoorColors, effectsOn, mood, NIGHT_LIGHT, outdoor } from './sky.js';

///////////////////////////////////////////////////////////////////////////////
// Skyline, three rows drawn once each and tinted by the sky

export function createSkyline()
{
    const rows =
    [
        {width: 90, height: 24, follow: .62, haze: .8,  low: .35, high: .9,  seed: 31},
        {width: 76, height: 19, follow: .45, haze: .55, low: .3,  high: .9,  seed: 47},
        {width: 64, height: 13, follow: .28, haze: .3,  low: .3,  high: .85, seed: 63},
    ];
    rows.forEach((row, i)=>
    {
        const order = -1010 + i * 2, size = vec2(row.width, row.height);
        const place = [vec2(0, row.height / 2), size, vec2(row.follow, 0)], pixels = vec2(2048, 512);

        const walls = new ParallaxLayer(...place, order, (context, canvas)=> paintSkyline(context, canvas, row, false), pixels);
        walls.update = ()=> { walls.color = hexColor('#33405f').lerp(mood.sky.low, row.haze * .85); };

        // the lit windows are their own picture, so they can glow after dark
        const windows = new ParallaxLayer(...place, order + 1, (context, canvas)=> paintSkyline(context, canvas, row, true), pixels);
        windows.update = ()=> { windows.color = new Color(1, .84, .5, lerp(.12, .95 - row.haze * .5, mood.lamps)); };
        windows.emissive = 1;
        for (const layer of [walls, windows])
        {
            layer.textureInfo.setPixelated(false);
            layer.update();
        }
    });
}

function paintSkyline(context, canvas, row, onlyWindows)
{
    const random = new RandomGenerator(row.seed), unit = canvas.x / row.width, unitY = canvas.y / row.height;
    const rect = (x, y, w, h)=> context.fillRect(x * unit, canvas.y - (y + h) * unitY, w * unit, h * unitY);
    for (let x = 0; x < row.width - 1;)
    {
        const w = Math.min(random.float(4, 8), row.width - x), h = row.height * random.float(row.low, row.high);
        const roof = random.int(4), litShare = random.float(.2, .5);
        if (!onlyWindows)
        {
            context.fillStyle = '#fff';
            rect(x, 0, w, h);
            if (roof === 1)
                rect(x + w * .2, h, w * .6, 1.1);
            else if (roof === 2)
                rect(x + w * .5, h, .14, 2.2);
            else if (roof === 3)
            {
                // a water tank on legs
                rect(x + w * .3, h, .1, .7);
                rect(x + w * .3 + 1, h, .1, .7);
                rect(x + w * .3 - .15, h + .6, 1.4, 1.1);
            }
            context.fillStyle = '#d4d4de';
            rect(x + w - .5, 0, .5, h); // the side away from the light
        }
        context.fillStyle = '#fff';
        for (let wy = 1.6; wy < h - 1; wy += 1.7)
            for (let wx = .8; wx < w - 1.1; wx += 1.15)
                if (random.float() < litShare && onlyWindows)
                    rect(x + wx, wy, .5, .8);
        x += w + random.float(.1, 1.2);
    }
}

///////////////////////////////////////////////////////////////////////////////
// The street: rain, trees, sidewalk, road and cars

// spots along the sidewalk that step away from both sides of the tower, however wide it grows
const curbSpot = (i, start, gap)=> i % 2 ?
    building.right + start + (i >> 1) * gap : building.left - start - (i >> 1) * gap;

const carRandom = new RandomGenerator(9);
const cars = Array.from({length: 7}, (_, i)=>
({
    start: carRandom.float(0, 240), speed: carRandom.float(3, 6), dir: i % 2 ? 1 : -1,
    color: hsl(carRandom.float(), .42, .5), van: i % 3 === 2, pos: vec2(),
}));

export function drawStreet()
{
    clearOutdoorColors();
    mood.rain && drawRain();

    const view = getCameraSize(), left = cameraPos.x - view.x / 2 - 1, right = left + view.x + 2, width = right - left;

    // pavement on both sides with curbs, the near side runs on past the bottom of the view
    const paving = mood.rain ? '#7f828a' : '#a9a59c', curb = mood.rain ? '#a2a4a8' : '#c4bfb3';
    box(left, -1.1, width, 1.1, outdoor(paving));
    box(left, -.12, width, .12, outdoor(curb));
    box(left, -1.25, width, .2, outdoor('#77746f'));
    box(left, -4.8, width, 3.55, outdoor(mood.rain ? '#343842' : '#474b56'));
    box(left, -60, width, 55.2, outdoor(paving));
    box(left, -5, width, .2, outdoor(curb));
    for (let x = Math.ceil(left / 3) * 3; x < right; x += 3)
        box(x, -1.1, .05, 1, outdoor('#918d85'));
    for (let x = Math.floor(left / 5) * 5; x < right; x += 5)
        box(x, -3.08, 2.2, .12, outdoor('#d9d2b0'));

    drawTrees(left, right);

    // a wet or night road mirrors the lamps
    const sheen = mood.lamps * (mood.rain ? .34 : .14);
    if (sheen > .02)
        for (const lamp of lamps)
            drawTile(vec2(lamp.pos.x, -3.1), vec2(2.4, 3.4), icons.glow, new Color(1, .82, .5, sheen));

    // puddles hold a piece of the sky
    if (mood.rain)
        for (let i = 0; i < 9; ++i)
        {
            const x = left + mod(i * 17.3 - left, width);
            drawTile(vec2(x, i % 2 ? -1.75 : -4.1), vec2(3.4 + i % 3, .34), icons.circle, mood.sky.low.scale(1, .5));
        }

    // the far lane drives right, the near lane left
    for (const farLane of [true, false])
        for (const car of cars)
            car.dir > 0 === farLane && drawCar(car, left, right);
}

function drawTrees(left, right)
{
    for (let i = 0; i < 40; ++i)
    {
        const x = curbSpot(i, 7.5, 9), size = 1.9 + mod(i * .37, .9), sway = Math.sin(time * .9 + i) * .05;
        if (x < left - 3 || x > right + 3)
            continue;
        drawTile(vec2(x, -.05), vec2(size * 1.2, .35), icons.circle, new Color(.1, .12, .2, .3));
        box(x - .13, 0, .26, 1.7, outdoor('#5b4636'));
        drawTile(vec2(x + sway * .5, size * .55 + 1.1), vec2(size * 1.15, size), icons.circle, outdoor('#35694a'));
        drawTile(vec2(x + sway - size * .24, size * .5 + 1.25), vec2(size * .72), icons.circle, outdoor('#447d54'));
        drawTile(vec2(x + sway * 1.5 + size * .14, size * .78 + 1.2), vec2(size * .74), icons.circle, outdoor('#5a9a60'));
    }
}

function drawCar(car, left, right)
{
    const {dir, color, van} = car;
    const x = mod(car.start + dir * time * car.speed, 240) - 120, y = dir > 0 ? -2.55 : -4.25;
    car.pos.set(x, y + .2);
    if (x < left - 6 || x > right + 6)
        return;
    const body = effectsOn() ? color : color.multiply(WHITE.lerp(NIGHT_LIGHT, mood.night)), glass = outdoor('#bfe0ea');
    const part = (dx, dy, w, h, c)=> box(dir > 0 ? x + dx : x - dx - w, y + dy, w, h, c);

    drawTile(vec2(x, y + .02), vec2(3.3, .4), icons.circle, new Color(.05, .06, .12, .35));
    part(-1.4, .22, 2.8, .52, body);
    part(-1.4, .22, 2.8, .14, body.scale(.72, 1));
    if (van)
    {
        part(-1.4, .7, 2.1, .72, body);
        part(.05, .8, .55, .42, glass);
    }
    else
    {
        part(-.85, .7, 1.5, .5, body);
        part(-.72, .74, .58, .36, glass);
        part(-.04, .74, .58, .36, glass);
    }
    for (const dx of [-.85, .85])
    {
        drawTile(vec2(x + dx, y + .22), vec2(.58), icons.circle, outdoor('#1d2029'));
        drawTile(vec2(x + dx, y + .22), vec2(.24), icons.circle, outdoor('#a4a8b2'));
    }
    part(-1.44, .5, .12, .16, hexColor('#e5533d'));
    part(1.32, .48, .12, .18, hexColor('#fff1c4'));
}

export function lightStreet()
{
    if (mood.spill <= 0)
        return;
    for (const {pos, dir} of cars)
    {
        drawTile(vec2(pos.x + dir * 3.4, pos.y + .15), vec2(5.4, 1.5), icons.glow, new Color(1, .74, .3, .9 * mood.spill));
        drawTile(vec2(pos.x - dir * 1.5, pos.y + .3), vec2(1.6, 1.1), icons.glow, new Color(1, .2, .12, .8 * mood.spill));
        drawTile(pos, vec2(4, 2), icons.glow, new Color(.5, .4, .25, mood.spill));
    }
}

// falls behind the tower and its cutaway rooms, so it never hides a person
function drawRain()
{
    const view = getCameraSize(), drops = 260;
    const color = new Color(.86, .92, 1, .5), splash = new Color(.86, .92, 1, .6);
    for (let i = 0; i < drops; ++i)
    {
        const depth = .6 + mod(i * .618, 1) * .7;
        const y = mod(i * 7.13 - time * 34 * depth, view.y) + cameraPos.y - view.y / 2;
        const x = mod(i * 13.7 + y * .12, view.x) + cameraPos.x - view.x / 2;
        y > 0 && drawRect(vec2(x, y), vec2(view.y / 620, 1.5 * depth), color, .12);
    }
    for (let i = 0; i < 26; ++i)
    {
        const life = mod(time * 1.7 + i * .381, 1), seed = Math.floor(time * 1.7 + i * .381) * 5.7 + i * 11.3;
        const x = mod(seed, view.x) + cameraPos.x - view.x / 2;
        drawRect(vec2(x, .06 + life * .1), vec2(.2 + life * .5, .05), splash.scale(1, 1 - life));
    }
}

///////////////////////////////////////////////////////////////////////////////
// Street lamps

export const lamps = [];
const LAMP_GAP = 13, LAMP_HEIGHT = 4.3;

class StreetLamp extends Light
{
    constructor(index)
    {
        super(vec2(0, LAMP_HEIGHT), 9, hexColor('#ffb95e').copy());
        this.renderOrder = -90;
        this.coneAngle = 1.1;
        this.coneSoftness = .8;
        this.angle = PI;
        this.glow = 3.4;
        this.glowFalloff = 1.6;
        this.index = index;
        lamps.push(this);
    }

    // the row moves out as the tower grows, also behind a paused title screen
    place()
    {
        this.pos.x = curbSpot(this.index, 3.2, LAMP_GAP);
        this.color.a = mood.spill;
    }

    render()
    {
        const {x, y} = this.pos, metal = hexColor('#363c49');
        box(x - .82, 0, .14, y + .1, metal);
        box(x - .92, 0, .34, .5, metal);
        box(x - .82, y + .06, 1.05, .1, metal);
        box(x - .28, y - .06, .56, .14, mood.lamps > .1 ? hexColor('#ffe9b8') : hexColor('#aeb6c2'));
    }
}

export function createStreetLamps()
{
    for (let i = 0; i < 12; ++i)
        new StreetLamp(i);
}
