/*
    Vator Master - the atmosphere
    Everything around the tower that sets the mood: the sky shader, the skyline, weather, the
    street, and the light system and bloom that take over as the sun goes down. Nothing here
    changes how the game plays, and the headless tests run without it.
*/

import {
    cameraPos, clamp, Color, drawRect, drawTile, EngineObject, getCameraSize, hsl, lerp, Light,
    lightSystem, LightSystemPlugin, mod, ParallaxLayer, particleEffect, percent,
    PI, postProcess, PostProcessPlugin, postProcessEffects, postProcessGlow, postProcessVignette,
    RandomGenerator, setShader, Shader, time, vec2, WHITE,
} from 'littlejsengine';
import { building, cabs, icons, run } from './state.js';
import { CAB_H, FLOOR_H, ROOM_W } from './constants.js';
import {
    box, drawTower, floorY, hexColor, isOnScreenBox, roomDarkness,
} from './building.js';
import { currentHour, drawTargetHighlight } from './game.js';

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

export function skyColors(hour)
{
    let i = 0;
    while (i < SKY_KEYS.length - 2 && hour >= SKY_KEYS[i + 1].h)
        ++i;
    const a = SKY_KEYS[i], b = SKY_KEYS[i + 1], t = percent(hour, a.h, b.h);
    const mix = (key)=> hexColor(a[key]).lerp(hexColor(b[key]), t);
    return {top: mix('top'), low: mix('low'), light: mix('light')};
}

// the sky as it is right now, weather included
export const currentSky = ()=> mood.sky;

// 1 at the middle of the sunset
export const duskAmount = (hour)=> clamp(1 - Math.abs(hour - 18.3) / 1.4) * (mood.rain ? .3 : 1);

// 0 in full daylight, 1 at full night
export const nightAmount = (hour)=> hour < 12 ? percent(hour, 7.5, 5.5) : percent(hour, 18, 20);

// 0 with every lamp off, 1 with them all lit, a little ahead of the dark
const lampAmount = (hour)=> hour < 12 ? percent(hour, 8, 6.5) : percent(hour, 17, 18.7);

// every fourth day is wet, starting with the third
const isRaining = ()=> run.day % 4 === 3;

///////////////////////////////////////////////////////////////////////////////
// Setup, once, in gameInit

let mood;      // this frame's hour, colors and lamp level
let skyShader;

export function createAtmosphere()
{
    updateMood();
    skyShader = new Shader(SKY_CODE, '', {
        zenith: mood.sky.top, horizon: mood.sky.low, sceneLight: mood.sky.light,
        sun: vec2(.5), night: 0, cover: 0, aspect: 1,
    });

    new WorldLayer(-2000, drawSky);
    createSkyline();
    new WorldLayer(-900, drawStreet, lightStreet);
    new WorldLayer(-100, ()=> { drawTower(mood.hour); drawTargetHighlight(); }, lightTower);
    createStreetLamps();

    // lights first, so the bloom sees the lit scene
    new LightSystemPlugin(undefined, WHITE);
    new PostProcessPlugin(postProcessEffects(postProcessGlow(.78, 'bloom', 9), postProcessVignette('vignette', 2)));
    applyMood();
}

// effects can be turned off for slow computers
export function setEffects(on)
{
    lightSystem.enabled = postProcess.enabled = on;
}

export const effectsOn = ()=> !!lightSystem?.enabled;

// called once a frame, before anything draws
export function updateAtmosphere()
{
    updateMood();
    applyMood();
}

function updateMood()
{
    const hour = currentHour();
    mood = {hour, sky: skyColors(hour), night: nightAmount(hour), lamps: lampAmount(hour), rain: isRaining()};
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

function applyMood()
{
    lightSystem.ambientColor = mood.sky.light;
    for (const lamp of lamps)
        lamp.place();
    postProcess.values = {bloom: lerp(.1, .85, mood.lamps), vignette: lerp(.22, .5, mood.lamps)};
}

// a part of the world with its own place in the draw order
class WorldLayer extends EngineObject
{
    constructor(renderOrder, draw, light)
    {
        super();
        this.renderOrder = renderOrder;
        this.draw = draw;
        this.light = light;
    }

    render()      { this.draw(); }
    renderLight() { this.light?.(); }
}

///////////////////////////////////////////////////////////////////////////////
// Sky

// the light system darkens the sky with everything else, so it is divided out again
const SKY_CODE = `
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p)
{
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3. - 2. * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.), f.x), f.y);
}
float cloud(vec2 p)
{
    float sum = 0., size = .5;
    for (int i = 0; i < 4; ++i, p = p * 2.03 + 7., size *= .5)
        sum += noise(p) * size;
    return sum;
}
void mainImage(out vec4 c, vec2 uv)
{
    vec2 p = vec2(localUV.x * aspect, localUV.y);
    vec3 color = mix(horizon.rgb, zenith.rgb, smoothstep(.1, 1., p.y));

    // sun by day, moon by night, each with a halo
    float d = distance(p, vec2(sun.x * aspect, sun.y));
    vec3 sunColor = mix(vec3(1., .93, .74), vec3(.93, .95, 1.), night);
    color += sunColor * exp(-d * 7.) * mix(.38, .16, night) * (1. - cover * .8);
    color = mix(color, sunColor, smoothstep(.034, .031, d) * (1. - cover));

    // stars fade in high up
    vec2 cell = floor(p * 70.);
    float star = step(.985, hash(cell)) * smoothstep(.35, .0, length(fract(p * 70.) - .5));
    color += star * night * night * (1. - cover) * smoothstep(.2, .6, p.y) * (.55 + .45 * sin(iTime * 2. + hash(cell + 3.) * 40.));

    // clouds, brighter on the side that faces the sun
    vec2 q = vec2(p.x * 2.1 + iTime * .012, p.y * 5.2);
    float density = cloud(q), edge = mix(.53, .34, cover);
    float shape = smoothstep(edge, edge + .13, density);
    float lit = clamp(.62 + (density - cloud(q + vec2(clamp((sun.x - localUV.x) * 4., -1., 1.) * .16, .3))) * 3.2, 0., 1.);
    vec3 shade = mix(zenith.rgb, horizon.rgb, .55);
    vec3 bright = mix(mix(vec3(1), horizon.rgb, .25), horizon.rgb * 1.15, night);
    bright = mix(bright, horizon.rgb, cover * .8);
    color = mix(color, mix(shade, bright, lit), shape * mix(.85, .6, night));

    c = vec4(clamp(color / max(sceneLight.rgb, .05), 0., 1.), 1);
}`;

function drawSky()
{
    const view = getCameraSize().scale(1.05), {sky, night, rain, hour} = mood;
    if (skyShader)
    {
        // after dark the moon takes the sun's place, on its own arc
        const t = night > .5 ? percent(hour, 18.5, 27) : percent(hour, 5.5, 19.6);
        skyShader.setUniform('zenith', sky.top);
        skyShader.setUniform('horizon', sky.low);
        skyShader.setUniform('sceneLight', effectsOn() ? sky.light : WHITE);
        skyShader.setUniform('sun', vec2(lerp(.04, .72, t), .28 + .56 * Math.sin(t * PI)));
        skyShader.setUniform('night', night);
        skyShader.setUniform('cover', rain ? .9 : 0);
        skyShader.setUniform('aspect', view.x / view.y);
        setShader(skyShader);
        drawTile(cameraPos, view, icons.circle);
        setShader();
    }
}

///////////////////////////////////////////////////////////////////////////////
// Skyline, three rows drawn once each and tinted by the sky

function createSkyline()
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

const NIGHT_LIGHT = new Color(.34, .38, .62);
const outdoorColors = new Map;

// the color of a thing outdoors, only darkened here when the light system is not doing it
export function outdoor(hex)
{
    if (effectsOn())
        return hexColor(hex);
    let color = outdoorColors.get(hex);
    if (!color)
        outdoorColors.set(hex, color = hexColor(hex).multiply(WHITE.lerp(NIGHT_LIGHT, mood.night)));
    return color;
}

// spots along the sidewalk that step away from both sides of the tower, however wide it grows
const curbSpot = (i, start, gap)=> i % 2 ?
    building.right + start + (i >> 1) * gap : building.left - start - (i >> 1) * gap;

const carRandom = new RandomGenerator(9);
const cars = Array.from({length: 7}, (_, i)=>
({
    start: carRandom.float(0, 240), speed: carRandom.float(3, 6), dir: i % 2 ? 1 : -1,
    color: hsl(carRandom.float(), .42, .5), van: i % 3 === 2, pos: vec2(),
}));

function drawStreet()
{
    outdoorColors.clear();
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

function lightStreet()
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
// Lights

const lamps = [];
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

function createStreetLamps()
{
    for (let i = 0; i < 12; ++i)
        new StreetLamp(i);
}

// what each tenant's evening looks like through the cutaway
const ROOM_LIGHT = {startup: '#d9ccff', gym: '#dffbe8', office: '#eaf2ff', boutique: '#ffdfee', penthouse: '#ffd9a0', lawFirm: '#ffd2a0'};

// Occupied rooms, shafts and cabs stay readable at night, everything else falls into the dark
function lightTower()
{
    const missing = mood.sky.light, amount = clamp(mood.lamps * 1.2);
    const top = floorY(building.floors);
    const lightBox = (x, y, w, h, tint, strength)=>
    {
        const color = new Color((1 - missing.r) * strength + (tint.r - .75) * .3 * amount, (1 - missing.g) * strength +
            (tint.g - .75) * .3 * amount, (1 - missing.b) * strength + (tint.b - .75) * .3 * amount, 1);
        box(x, y, w, h, color.clamp());
    };

    for (const column of building.columns)
    {
        if (column.kind === 'shaft')
        {
            lightBox(column.x, 0, column.w, top, hexColor('#e8ecff'), .85);
            continue;
        }
        for (let floor = 0; floor < building.floors; ++floor)
        {
            const room = column.cells[floor], y = floorY(floor);
            if (!isOnScreenBox(column.x, y, ROOM_W, FLOOR_H))
                continue;
            const vacant = floor && !room.type;
            const strength = vacant ? .15 : floor ? lerp(.9, .3, roomDarkness(room, mood.hour)) : .9;
            lightBox(column.x, y, ROOM_W, FLOOR_H, hexColor(ROOM_LIGHT[room.type] || '#ffe2b0'), strength);
        }
    }

    // each cab carries its own light through the shaft
    for (const cab of cabs)
        drawTile(vec2(cab.pos.x, cab.pos.y + CAB_H / 2), vec2(6, 7), icons.glow,
            new Color(1, .8, .4, .45 * mood.spill));

    // light falls out of the lobby doors
    for (const x of [building.left - .6, building.right + .6])
        drawTile(vec2(x, .6), vec2(7, 4), icons.glow, new Color(1, .75, .35, .7 * mood.spill));
}

///////////////////////////////////////////////////////////////////////////////
// Short effects

// a slow puff from a rooftop unit, more of them in the cool of the evening
export function rooftopSteam()
{
    if (!lightSystem || Math.random() > .012)
        return;
    particleEffect('steam', vec2(building.left + 3, floorY(building.floors) + 1), {scale: .8, emitTime: .5});
}

