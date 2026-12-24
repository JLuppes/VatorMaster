/*
    Vator Master - the pictures on the level cards
    A small tower at dusk for each level, drawn to the same scale so they can be compared.
*/

import { RandomGenerator } from 'littlejsengine';
import { CAB_COLORS, START_TENANTS } from './constants.js';
import { UI } from './theme.js';

const WIDTH = 176, HEIGHT = 104, FLOOR = 3.4, ROOM = 15, LANE = 5;

export function levelPicture(scenario, index)
{
    const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d'), sharp = 2;
    canvas.width = WIDTH * sharp;
    canvas.height = HEIGHT * sharp;
    ctx.scale(sharp, sharp);
    const rect = (x, y, w, h, color)=> { ctx.fillStyle = color; ctx.fillRect(x, HEIGHT - y - h, w, h); };

    const sky = ctx.createLinearGradient(0, 0, 0, HEIGHT);
    sky.addColorStop(0, '#2a2c63');
    sky.addColorStop(1, '#b0667a');
    rect(0, 0, WIDTH, HEIGHT, sky);
    rect(0, 0, WIDTH, 6, '#1b1f30');

    // rooms on both sides of each shaft, and as many wings as the level adds
    const floors = scenario.floors || START_TENANTS.length + 1, shafts = scenario.shafts || 1, cabs = scenario.cabs || 1;
    const lanes = Array.from({length: shafts}, (_, i)=> Math.floor((cabs + shafts - 1 - i) / shafts));
    const rooms = 1 + shafts + (scenario.widen || 0);
    const width = rooms * ROOM + cabs * LANE, height = floors * FLOOR;
    const random = new RandomGenerator(index + 3);
    let x = (WIDTH - width) / 2, cab = 0;
    rect(x - 2, 6, width + 4, height + 2, '#1a1f2d');
    for (let column = 0; column < rooms; ++column)
    {
        for (let floor = 0; floor < floors; ++floor)
            rect(x + .5, 6 + floor * FLOOR + .5, ROOM - 1, FLOOR - 1, random.float() < .7 || !floor ? '#f0c987' : '#4b4c6d');
        x += ROOM;
        for (let lane = 0; lane < (lanes[column] || 0); ++lane, x += LANE)
            rect(x + .6, 6 + random.int(floors) * FLOOR, LANE - 1.2, FLOOR, CAB_COLORS[cab++ % CAB_COLORS.length]);
    }
    canvas.style.cssText = `display:block;width:100%;border-radius:6px;background:${UI.card}`;
    return canvas;
}
