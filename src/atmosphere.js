/*
    Vator Master - the atmosphere
    Puts the world's layers in order and sets their mood: the sky shader, and the light system
    and bloom that take over as the sun goes down. Nothing here changes how the game plays, and
    the headless tests run without it.
*/

import {
    cameraPos, drawTile, getCameraSize, lerp, lightSystem, LightSystemPlugin, particleEffect,
    percent, PI, postProcess, postProcessEffects, postProcessGlow, PostProcessPlugin,
    postProcessVignette, rand, setShader, Shader, vec2, WHITE,
} from 'littlejsengine';
import { building, icons } from './state.js';
import { floorY } from './building.js';
import { createSkyline, createStreetLamps, drawStreet, lamps, lightStreet } from './city.js';
import { currentHour } from './clock.js';
import { WorldLayer } from './draw.js';
import { effectsOn, mood, updateMood } from './sky.js';
import { drawTower, lightTower } from './towerView.js';

///////////////////////////////////////////////////////////////////////////////
// Setup, once, in gameInit

let skyShader;

// drawOverlay draws over the tower, before its lights
export function createAtmosphere(drawOverlay)
{
    updateMood(currentHour());
    skyShader = new Shader(SKY_CODE, '', {
        zenith: mood.sky.top, horizon: mood.sky.low, sceneLight: mood.sky.light,
        sun: vec2(.5), night: 0, cover: 0, aspect: 1,
    });

    new WorldLayer(-2000, drawSky);
    createSkyline();
    new WorldLayer(-900, drawStreet, lightStreet);
    new WorldLayer(-100, ()=> { drawTower(mood.hour); drawOverlay(); }, lightTower);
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

// called once a frame, before anything draws
export function updateAtmosphere()
{
    updateMood(currentHour());
    applyMood();
}

function applyMood()
{
    lightSystem.ambientColor = mood.sky.light;
    for (const lamp of lamps)
        lamp.place();
    postProcess.values = {bloom: lerp(.1, .85, mood.lamps), vignette: lerp(.22, .5, mood.lamps)};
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
// Short effects

// a slow puff from a rooftop unit, more of them in the cool of the evening
export function rooftopSteam()
{
    if (!lightSystem || rand() > .012)
        return;
    particleEffect('steam', vec2(building.left + 3, floorY(building.floors) + 1), {scale: .8, emitTime: .5});
}
