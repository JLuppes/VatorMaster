/*
    Vator Master - the tower
    Layout (columns of rooms and shafts), tenants, overnight growth and drawing the
    cutaway view. atmosphere.js draws the city around it. Columns run left to right and each
    room column holds a room per floor.
*/

import {
    abs, cameraPos, cameraScale, clamp, Color, drawRect, drawText, drawTile, getCameraSize, hsl,
    isOverlapping, max, percent, PI, rand, randInt, RandomGenerator, randPick, randWeighted, time,
    timeReal, vec2,
} from 'littlejsengine';
import { building, icons, run, setBuilding, stats } from './state.js';
import {
    CAB_W, FLOOR_H, GROWTH_PLAN, LANE_W, MAX_FLOORS, ROOM_W, START_TENANTS, TENANT_TYPES,
} from './constants.js';
import { currentSky, duskAmount, effectsOn, nightAmount, outdoor } from './atmosphere.js';

///////////////////////////////////////////////////////////////////////////////
// Small color helpers, colors are made once and kept

export const colorCache = new Map;
export function hexColor(hex)
{
    let color = colorCache.get(hex);
    if (!color)
        colorCache.set(hex, color = new Color().setHex(hex));
    return color;
}

// draw a rect given its left edge and bottom
export function box(x, y, w, h, color)
{
    drawRect(vec2(x + w / 2, y + h / 2), vec2(w, h), color);
}

// a color that fades out downward, or upward when flipped, from its left edge and bottom like box
// it is a sprite because the engine's gradients leave the sprite batch, which is slow in every room
export function shade(x, y, w, h, color, flip)
{
    drawTile(vec2(x + w / 2, y + h / 2), vec2(w, h), icons.fade, color, flip ? PI : 0);
}

///////////////////////////////////////////////////////////////////////////////
// Creating the building, it always starts small and a level grows it from there

export function createBuilding()
{
    setBuilding({
        floors:   START_TENANTS.length + 1,
        columns:  [],
        shafts:   [],
        left:     0,
        right:    0,
    });

    // one shaft between two rooms
    const left  = addRoomColumn(false);
    addShaftColumn(1);
    const right = addRoomColumn(true);

    // the opening tenants
    START_TENANTS.forEach((pair, i)=>
    {
        setTenant(left.cells[i + 1],  pair[0]);
        setTenant(right.cells[i + 1], pair[1]);
    });
    layoutBuilding();
}

export function makeRoom(column, floor)
{
    return {
        column, floor,
        type:    undefined,    // undefined is a vacant room, the lobby is floor 0
        name:    '',
        seed:    randInt(1e6),
        starSum: 0,
        reviews: 0,
    };
}

export function addRoomColumn(atEnd)
{
    const column = {kind: 'room', x: 0, w: ROOM_W, cells: []};
    for (let floor = 0; floor < (building.floors); ++floor)
        column.cells.push(makeRoom(column, floor));
    atEnd ? building.columns.push(column) : building.columns.unshift(column);
    return column;
}

// a new column of rooms, let to tenants on every floor but the lobby
export function addTenantRoomColumn(atEnd)
{
    const column = addRoomColumn(atEnd);
    for (let floor = 1; floor < building.floors; ++floor)
        setTenant(column.cells[floor], pickTenantType(floor));
}

export function addShaftColumn(cabCount)
{
    const shaft = {id: building.shafts.length, cabCount, x: 0, w: 0, queues: [], cabs: []};
    building.shafts.push(shaft);
    building.columns.push({kind: 'shaft', x: 0, w: 0, shaft});
    return shaft;
}

export function setTenant(room, type)
{
    room.type = type;
    room.name = type ? randPick(TENANT_TYPES[type].names) : '';
    room.starSum = room.reviews = 0;
    room.seed = randInt(1e6);
}

// work out x for every column, centered on 0
export function layoutBuilding()
{
    for (const column of building.columns)
        if (column.kind === 'shaft')
            column.w = column.shaft.w = column.shaft.cabCount * LANE_W + .5;

    const total = building.columns.reduce((sum, c)=> sum + c.w, 0);
    let x = -total / 2;
    for (const column of building.columns)
    {
        column.x = x;
        if (column.kind === 'shaft')
            column.shaft.x = x + column.w / 2;
        x += column.w;
    }
    building.left = -total / 2;
    building.right = total / 2;

    // make sure each shaft has a queue for each floor
    for (const shaft of building.shafts)
        while (shaft.queues.length < building.floors)
            shaft.queues.push([]);
}

export const floorY = (floor)=> floor * FLOOR_H;
export const laneX = (shaft, lane)=> shaft.x - shaft.w / 2 + .25 + LANE_W * (lane + .5);
export const buildingCabCount = ()=> building.shafts.reduce((sum, s)=> sum + s.cabCount, 0);
export const floorLabel = (floor)=> floor ? '' + floor : 'L';
export const roomColumns = ()=> building.columns.filter(c=> c.kind === 'room');

export function allRooms()
{
    const rooms = [];
    for (const column of roomColumns())
        for (let floor = 1; floor < building.floors; ++floor)
            rooms.push(column.cells[floor]);
    return rooms;
}

///////////////////////////////////////////////////////////////////////////////
// Choosing tenants, and how the building changes overnight

export function pickTenantType(floor)
{
    const height = floor / max(building.floors - 1, 1);
    const types = ['apartment', 'office'], weights = [5, 5];
    if (height < .4)
    {
        types.push('cafe', 'boutique', 'gym');
        weights.push(2, run.day > 3 ? 2 : 0, run.day > 1 ? 2 : 0);
    }
    if (run.day >= 4)
    {
        types.push('startup');
        weights.push(2);
    }
    if (run.vipsArrived)
    {
        types.push('lawFirm', 'penthouse');
        weights.push(height > .5 ? 1.5 : .5, height > .75 ? 1 : 0);
    }
    return randWeighted(types, weights);
}

export function addFloors(count)
{
    const news = [];
    for (let i = 0; i < count && building.floors < MAX_FLOORS; ++i)
    {
        const floor = building.floors++;
        for (const column of roomColumns())
        {
            const room = makeRoom(column, floor);
            column.cells.push(room);
            setTenant(room, pickTenantType(floor));
        }
        news.push(`Floor ${floor} opened: ${roomColumns().map(c=> TENANT_TYPES[c.cells[floor].type].label).join(', ')}.`);
    }
    layoutBuilding();
    return news;
}

export function widenBuilding()
{
    addTenantRoomColumn(false);
    addTenantRoomColumn(true);
    layoutBuilding();
    return ['The tower annexed both neighbors! New rooms on every floor, and longer walks.'];
}

// the top of the tower goes upmarket
export function moveInPenthouse()
{
    const room = roomColumns()[0].cells[building.floors - 1];
    setTenant(room, 'penthouse');
    return room;
}

// tenants react to how the day went
export function tenantTurnover()
{
    const news = [];
    let changes = 0;
    for (const room of shuffleInPlace(allRooms()))
    {
        if (changes >= 2 + building.floors / 8)
            break;
        if (!room.type)
        {
            // a vacant room fills up if the building has a good name
            if (run.rating >= 2.8)
            {
                setTenant(room, pickTenantType(room.floor));
                news.push(`New tenant on floor ${room.floor}: ${room.name} (${TENANT_TYPES[room.type].label}).`);
                ++changes;
            }
            continue;
        }
        const average = room.reviews >= 5 ? room.starSum / room.reviews : 3.2;
        if (average < 1.9)
        {
            news.push(`${room.name} on floor ${room.floor} moved out, tired of waiting.`);
            setTenant(room, undefined);
            ++changes;
        }
        else if (average >= 4.1 && run.vipsArrived && rand() < .12 && !['lawFirm', 'penthouse'].includes(room.type))
        {
            const label = room.name;
            setTenant(room, room.floor / building.floors > .6 ? 'penthouse' : 'lawFirm');
            news.push(`${room.name} bought out ${label} on floor ${room.floor}. Word is out about your cabs.`);
            ++changes;
        }
        else if (rand() < .05)
        {
            const label = room.name;
            setTenant(room, pickTenantType(room.floor));
            if (label !== room.name)
            {
                news.push(`${label} on floor ${room.floor} is now ${room.name} (${TENANT_TYPES[room.type].label}).`);
                ++changes;
            }
        }
        room.starSum = room.reviews = 0;
    }
    return news;
}

export function shuffleInPlace(items)
{
    for (let i = items.length - 1; i > 0; --i)
    {
        const j = randInt(i + 1);
        [items[i], items[j]] = [items[j], items[i]];
    }
    return items;
}

// run at night, after the last person has gone
export function overnightChanges()
{
    const news = [];
    const plan = GROWTH_PLAN[run.day + 1] || (run.day > 14 && run.day % 2 ? {floors: 2} : {});
    if (plan.vip && !run.vipsArrived)
    {
        run.vipsArrived = true;
        const room = moveInPenthouse();
        news.push(`${room.name} moved into floor ${room.floor}. VIPs tip big, and their reviews carry weight. Set your clientele policy in CONTROL.`);
    }
    if (plan.floors)
        news.push(...addFloors(plan.floors));
    if (plan.widen)
        news.push(...widenBuilding());
    news.push(...tenantTurnover());
    return news;
}

///////////////////////////////////////////////////////////////////////////////
// The tower itself

const SLAB = .24;               // floor thickness, it hangs down from the floor line
const ROOM_H = FLOOR_H - SLAB;  // what shows of a room between two slabs
const POCHE = '#252b3a';        // cut walls and slabs, one dark ink like a section drawing

// below this many pixels to a unit the small writing on people and rooms is unreadable,
// so each queue gets one count instead
export const FAR_VIEW_SCALE = 14;
export const isFarView = ()=> cameraScale < FAR_VIEW_SCALE;

// outlined text in the world that never gets smaller on screen than minPixels
export function label(text, x, y, size, color, minPixels = 0)
{
    size = max(size, minPixels / cameraScale);
    drawText(text, vec2(x, y), size, color, size * .16, hexColor('#141822'), 'center', undefined, 'bold');
}

export function drawTower(hour)
{
    const left = building.left, right = building.right;
    const top = floorY(building.floors);
    const night = nightAmount(hour);
    const light = {hour, night, ...currentSky()};
    const poche = hexColor(POCHE);

    drawRoof(left, right, top);

    // every floor's rooms
    const draw = isFarView() ? drawRoomFar : drawRoom;
    building.columns.forEach((column, i)=>
    {
        // a room left of a shaft keeps its last few steps free for the queue and the hall fixtures
        const landing = building.columns[i + 1]?.kind === 'shaft';
        if (column.kind === 'room')
            for (let floor = 0; floor < building.floors; ++floor)
                if (isOnScreenBox(column.x, floorY(floor), column.w, FLOOR_H))
                    draw(column.cells[floor], column.x, floorY(floor), light, landing);
    });

    // the low sun warms the side it sets on
    const dusk = duskAmount(hour);
    if (dusk > 0)
        drawTile(vec2((left + right) / 2, top / 2), vec2(top, right - left), icons.fade, new Color(1, .5, .2, .34 * dusk), PI / 2);

    // floor slabs stop at the shafts, a soft shadow under each gives the rooms some depth
    for (const column of building.columns)
        if (column.kind === 'room')
        {
            for (let floor = 0; floor <= building.floors; ++floor)
            {
                const y = floorY(floor);
                if (!isOnScreenBox(column.x, y - 1, column.w, 2))
                    continue;
                if (floor)
                    shade(column.x, y - SLAB - .7, column.w, .7, hexColor('#14142950'));
                box(column.x, y - SLAB, column.w, SLAB, poche);
            }
            box(column.x - .07, 0, .14, top, poche);
            box(column.x + column.w - .07, 0, .14, top, poche);
        }

    for (const shaft of building.shafts)
        drawShaft(shaft, top);

    // stone outer walls, with a course at every floor
    for (const x of [left - .5, right])
    {
        box(x, 0, .5, top, outdoor('#b9aa92').lerp(hexColor('#ff9b5c'), x < 0 ? 0 : dusk * .8));
        box(x < 0 ? left - .1 : right, 0, .1, top, poche);
        for (let floor = 0; floor <= building.floors; ++floor)
            box(x - .06, floorY(floor) - SLAB, .62, SLAB, outdoor('#d2c4aa'));
    }

    for (let floor = 0; floor < building.floors; ++floor)
        drawFloorNumber(floor, hexColor('#fff'));
}

export function drawFloorNumber(floor, color)
{
    label(floorLabel(floor), building.left - 1.35, floorY(floor) + 1.35, 1, color, 10);
}

function drawRoof(left, right, top)
{
    // cornice and parapet
    box(left - .7, top - .05, right - left + 1.4, .3, outdoor('#d2c4aa'));
    box(left - .5, top + .25, right - left + 1, .35, outdoor('#a39479'));

    // a machine room over each shaft, its wheels turn with the cabs
    for (const shaft of building.shafts)
    {
        const x = shaft.x - shaft.w / 2 - .1, w = shaft.w + .2;
        box(x, top + .5, w, 1.7, outdoor('#6c7384'));
        box(x - .15, top + 2.2, w + .3, .2, outdoor('#4a5060'));
        box(x + .15, top + .62, w - .3, 1.42, hexColor(POCHE));
        for (const cab of shaft.cabs)
        {
            const wheel = vec2(cab.pos.x, top + 1.33);
            drawTile(wheel, vec2(1.15), icons.ring, hexColor('#c9a86b'));
            for (let spoke = 0; spoke < 2; ++spoke)
                drawRect(wheel, vec2(.95, .1), hexColor('#c9a86b'), cab.pos.y / .57 + spoke * PI / 2);
        }
    }

    // an antenna with a warning light
    box(left + 1.2, top + .5, .12, 3.2, outdoor('#4a5060'));
    box(left + .9, top + 2.4, .72, .08, outdoor('#4a5060'));
    const blink = max(0, Math.sin(time * 3));
    drawTile(vec2(left + 1.26, top + 3.8), vec2(.24), icons.circle, hexColor('#c9402f'));
    drawTile(vec2(left + 1.26, top + 3.8), vec2(1.4), icons.glow, new Color(1, .35, .28, .8 * blink));
}

export function isOnScreenBox(x, y, w, h)
{
    return isOverlapping(vec2(x + w / 2, y + h / 2), vec2(w, h), cameraPos, getCameraSize());
}

// seconds waited by whoever has been in this queue the longest
export const longestWait = (queue)=> queue.reduce((most, p)=> max(most, p.waited), 0);

export function drawShaft(shaft, top)
{
    const left = shaft.x - shaft.w / 2, far = isFarView();
    box(left, 0, shaft.w, top, hexColor('#1a1f2d'));

    // rails, one pair a lane, and a lighter strip down the middle of each
    for (let lane = 0; lane < shaft.cabCount; ++lane)
    {
        const x = laneX(shaft, lane);
        box(x - CAB_W / 2, 0, CAB_W, top, hexColor('#20263680'));
        box(x - LANE_W / 2 + .06, 0, .06, top, hexColor('#424b62'));
        box(x + LANE_W / 2 - .12, 0, .06, top, hexColor('#424b62'));
    }

    // the hall fixtures on the walls at each floor
    for (let floor = 0; floor < building.floors; ++floor)
    {
        const y = floorY(floor);
        if (!isOnScreenBox(left - 3, y, shaft.w + 6, FLOOR_H))
            continue;
        const queue = shaft.queues[floor];
        const waiting = queue.length;

        // a sill across the shaft, and the door frames around the opening
        box(left, y - .1, shaft.w, .1, hexColor('#343c51'));
        box(left - .16, y, .16, 2.7, hexColor('#a9906a'));
        box(left + shaft.w, y, .16, 2.7, hexColor('#a9906a'));

        if (far)
        {
            waiting && drawQueueCount(queue, left - .3, y);
            continue;
        }

        // hall lanterns light up once bought, a call arrow once signs are bought
        if (stats.arrows && waiting)
        {
            const anyUp = queue.some(p=> p.dest > floor), anyDown = queue.some(p=> p.dest < floor);
            const lampY = y + 2.3;
            const on = hexColor('#ffd166'), off = new Color(1, 1, 1, .14);
            box(left - .82, lampY - .44, .54, .84, hexColor('#1e2330'));
            drawTile(vec2(left - .55, lampY + .18), vec2(.36), icons.arrow, anyUp ? on : off);
            drawTile(vec2(left - .55, lampY - .2), vec2(.36), icons.arrow, anyDown ? on : off, PI);
        }

        // the wait time board
        if (stats.display)
        {
            box(shaft.x - .75, y + 2.5, 1.5, .44, hexColor('#0d1118'));
            if (waiting)
                drawText(`${Math.round(longestWait(queue))}s`, vec2(shaft.x, y + 2.71), .42, hexColor('#ff9f7b'));
        }

        // mirrors and benches
        if (floor && stats.mirrors)
        {
            box(left - 1.62, y + .95, .6, 1.3, hexColor('#a9906a'));
            box(left - 1.55, y + 1.02, .46, 1.16, hexColor('#93b4c6'));
            shade(left - 1.55, y + 1.02, .46, 1.16, hexColor('#e2eff3'));
        }
        if (floor && stats.benches)
        {
            box(left + shaft.w + .8, y + .42, 1.6, .16, hexColor('#6e4d32'));
            box(left + shaft.w + .95, y, .12, .42, hexColor('#3e3f48'));
            box(left + shaft.w + 2.1, y, .12, .42, hexColor('#3e3f48'));
        }
    }
}

// how many are waiting, on a badge that grows with the line and turns from white to red as the
// most impatient person runs out, the last of them shake
function drawQueueCount(queue, x, y)
{
    const worst = queue.reduce((most, p)=> max(most, p.waited / p.patience), 0);
    const color = worst > .75 ? '#ff6a50' : worst > .45 ? '#ffd166' : '#f7f1e3';
    const size = max(1.25 + clamp(queue.length / 14) * 1.15, 13 / cameraScale);
    const width = size * (queue.length > 9 ? 1.55 : 1.15);
    const shake = worst > .75 ? Math.sin(timeReal * 30) * .08 : 0;
    const pos = vec2(x - width / 2 + shake, y + max(size / 2 + .1, 1.35));
    if (worst > .75)
        drawTile(pos, vec2(width * 2.4, size * 2.4), icons.glow, new Color(1, .3, .2, .55));
    drawTile(pos, vec2(width + .3, size + .3), icons.roundSquare, hexColor('#141822'));
    drawTile(pos, vec2(width, size), icons.roundSquare, hexColor(color));
    drawText('' + queue.length, pos.add(vec2(0, -size * .04)), size * .82, hexColor('#1d1a12'), 0, undefined, 'center', undefined, 'bold');
}

// From far away a room is one quiet band of its tenant's color with its window strip, so the
// cabs and the queues are what stands out. The furniture comes back when zoomed in.
function drawRoomFar(room, x, y, light)
{
    const {night, hour} = light, darkness = room.floor ? roomDarkness(room, hour) : 0;
    const muted = hexColor('#6d6c7c');
    const wall = room.floor ? room.type ? hexColor(TENANT_TYPES[room.type].wall).lerp(muted, .45) : muted : hexColor('#cdbd9e');
    box(x, y, ROOM_W, ROOM_H, wall.lerp(hexColor('#ffbe6b'), night * .4 * (room.type || !room.floor ? 1 : 0)));
    box(x, y, ROOM_W, .5, wall.scale(.62, 1));
    if (room.type && room.type !== 'lawFirm')
    {
        const pane = light.top.lerp(light.low, .5).lerp(wall, .6);
        box(x + .7, y + 1.15, ROOM_W - 1.4, 1.1, pane);
        for (let i = 1; i < 3; ++i)
            box(x + .7 + i * (ROOM_W - 1.4) / 3 - .15, y + 1.15, .3, 1.1, wall);
    }
    drawRoomDark(x, y, darkness);
    if (room.reviews >= 3 && room.starSum / room.reviews < 2.5)
        label('!', x + ROOM_W - .9, y + 1.6, .9, hexColor('#ff6a55'), 11);
}

// rooms nobody sleeps in go dark after closing, each in its own time
export function roomDarkness(room, hour)
{
    const seed = room.seed % 97 / 97;
    if (hour < 19 || room.type === 'penthouse' || room.type === 'apartment' && seed < .7 || seed > .88)
        return 0;
    return percent(hour, 19.1 + seed, 19.25 + seed);
}

// a room with its lights out, darker without the light system there to help
function drawRoomDark(x, y, darkness)
{
    if (darkness)
        box(x, y, ROOM_W, ROOM_H, new Color(.07, .09, .2, (effectsOn() ? .4 : .72) * darkness));
}

// a room up close: its walls and windows, then the furniture of whoever rents it
export function drawRoom(room, x, y, light, landing)
{
    if (!room.floor)
        return drawLobbyRoom(room, x, y, light.night);

    if (!room.type)
        return drawVacantRoom(x, y);

    // walls are muted a little so that people, cabs and lamps are the brightest things
    const night = light.night, darkness = roomDarkness(room, light.hour);
    const tenant = TENANT_TYPES[room.type];
    const wall = hexColor(tenant.wall).lerp(hexColor('#8a7f86'), .2).lerp(hexColor('#ffbe6b'), night * .24);
    box(x, y, ROOM_W, ROOM_H, wall);
    shade(x, y, ROOM_W, ROOM_H, hexColor('#1a183038'), true);
    box(x, y, ROOM_W, .42, wall.scale(.7, 1)); // skirting
    box(x, y, ROOM_W, .14, wall.scale(.5, 1)); // floor

    const random = new RandomGenerator(room.seed);
    if (room.type !== 'lawFirm') // the bookshelves cover that wall
        drawRoomWindows(x, y, light, wall, landing);
    ROOM_FURNITURE[room.type](x, y, night, landing, random, room.type);
    drawRoomDark(x, y, darkness);

    // a mark over a room whose people are upset
    if (room.reviews >= 3 && room.starSum / room.reviews < 2.5)
        label('!', x + ROOM_W - .45, y + 2.2, .9, hexColor('#ff6a55'), 11);
}

function drawVacantRoom(x, y)
{
    box(x, y, ROOM_W, ROOM_H, hexColor('#5d616b'));
    box(x, y, ROOM_W, .14, hexColor('#4a4d56'));
    box(x + 1.9, y + 1, 3.2, 1.1, hexColor('#efe8d6'));
    drawText('FOR LEASE', vec2(x + 3.5, y + 1.55), .46, hexColor('#aa3a2a'));
}

// back windows show the sky
function drawRoomWindows(x, y, light, wall, landing)
{
    const frame = wall.lerp(hexColor('#fffaf0'), .55);
    const paneTop = light.top.lerp(wall, .22), paneLow = light.low.lerp(wall, .22);
    for (let wx = .7; wx < (landing ? 4 : ROOM_W - 1); wx += 2.15)
    {
        box(x + wx - .07, y + 1.1, 1.44, 1.3, frame);
        box(x + wx, y + 1.17, 1.3, 1.16, paneLow);
        shade(x + wx, y + 1.17, 1.3, 1.16, paneTop);
        box(x + wx + .62, y + 1.17, .06, 1.16, frame);
    }
}

///////////////////////////////////////////////////////////////////////////////
// Furniture for each kind of tenant, simple shapes seeded so each room stays the same

// bed, lamp, table
function drawApartment(x, y, night, landing, random)
{
    const spread = hsl(random.float(), .45, .55);
    box(x + .5, y + .14, 2.2, .5, hexColor('#6e4d32'));
    box(x + .6, y + .5, 2, .3, spread);
    box(x + .55, y + .5, .5, .4, hexColor('#f4f1ea'));
    const table = x + (landing ? 3.3 : 4.9);
    box(table, y + .14, 1.3, .6, hexColor('#856045'));
    box(table + .5, y + .74, .12, .6, hexColor('#333'));
    drawTile(vec2(table + .56, y + 1.45), vec2(.5), icons.circle, hexColor('#ffe08a'));
    drawTile(vec2(table + .56, y + 1.45), vec2(1.2 + night), icons.glow, new Color(1, .9, .6, .15 + night * .3));
}

// a row of desks with glowing screens
function drawDesks(x, y, night, landing, random, type)
{
    for (let d = 0; d < (landing ? 2 : 3); ++d)
    {
        const dx = x + .7 + d * 2.1;
        box(dx, y + .14, 1.5, .58, hexColor(type === 'office' ? '#6b7582' : '#e9edf2'));
        box(dx + .45, y + .72, .6, .42, hexColor('#1f2530'));
        box(dx + .5, y + .76, .5, .33, hexColor(type === 'office' ? '#9ad6ff' : '#c6f2bd'));
    }
}

// counter, stools, tables and an awning
function drawCafe(x, y, night, landing)
{
    box(x + .3, y + .14, 2.2, .8, hexColor('#7a4f30'));
    box(x + .3, y + .9, 2.2, .12, hexColor('#efe6cf'));
    drawTile(vec2(x + 1.4, y + 1.25), vec2(.5), icons.circle, hexColor('#c84e35'));
    for (let t = 0; t < (landing ? 1 : 2); ++t)
    {
        const tx = x + 3.7 + t * 1.7;
        box(tx - .35, y + .66, .9, .1, hexColor('#5c3b23'));
        box(tx + .04, y + .14, .12, .54, hexColor('#5c3b23'));
    }
    for (let s = 0; s < 7; ++s)
        box(x + s, y + 2.42, .5, .34, hexColor(s % 2 ? '#f4f1ea' : '#c84e35')),
        box(x + s + .5, y + 2.42, .5, .34, hexColor(s % 2 ? '#c84e35' : '#f4f1ea'));
}

// weights and a treadmill
function drawGym(x, y)
{
    for (let d = 0; d < 2; ++d)
    {
        const dx = x + .8 + d * 1.9;
        box(dx, y + .14, 1.4, .22, hexColor('#30343e'));
        box(dx + 1.1, y + .36, .14, .72, hexColor('#30343e'));
        box(dx + .85, y + 1.05, .4, .1, hexColor('#30343e'));
    }
    box(x + 4.9, y + .5, 1.3, .1, hexColor('#30343e'));
    drawTile(vec2(x + 4.9, y + .55), vec2(.44), icons.circle, hexColor('#c0392b'));
    drawTile(vec2(x + 6.2, y + .55), vec2(.44), icons.circle, hexColor('#c0392b'));
}

// clothes rail and mannequins
function drawBoutique(x, y, night, landing, random)
{
    box(x + .6, y + 1.45, 2.8, .06, hexColor('#cfb36a'));
    for (let c = 0; c < 7; ++c)
        box(x + .75 + c * .38, y + .62, .3, .84, hsl(random.float(), .55, .6));
    for (let m = 0; m < (landing ? 1 : 2); ++m)
    {
        const mx = x + 4.4 + m * 1.2;
        box(mx, y + .14, .1, .5, hexColor('#cdb8a5'));
        box(mx - .16, y + .62, .42, .68, hsl(random.float(), .5, .55));
        drawTile(vec2(mx + .05, y + 1.44), vec2(.28), icons.circle, hexColor('#e9dccb'));
    }
}

// bookshelves and a big desk
function drawLawFirm(x, y, night, landing, random)
{
    const books = 22, bookW = 6.38 / books;
    for (let s = 0; s < 3; ++s)
    {
        const sy = y + .72 + s * .6;
        box(x + .3, sy, ROOM_W - .6, .07, hexColor('#4d3524'));
        for (let b = 0; b < books; ++b)
            box(x + .4 + b * bookW, sy + .07, bookW - .05, random.float(.28, .44), hsl(random.float(0, .15), .42, random.float(.24, .42)));
    }
    box(x + 2.2, y + .14, 2.6, .6, hexColor('#3f2a1c'));
}

// a chandelier, art and a grand piano
function drawPenthouse(x, y)
{
    box(x + 3.44, y + 2.35, .12, .41, hexColor('#e3c878'));
    for (let c = -2; c <= 2; ++c)
        drawTile(vec2(x + 3.5 + c * .3, y + 2.3 - abs(c) * -.06), vec2(.17), icons.circle, hexColor('#ffe9a8'));
    drawTile(vec2(x + 3.5, y + 2.3), vec2(2.4), icons.glow, new Color(1, .9, .6, .25));
    box(x + .6, y + .14, 1.8, .54, hexColor('#15131e'));
    box(x + .6, y + .68, .9, .22, hexColor('#15131e'));
    box(x + 4.8, y + .14, 1.7, .42, hexColor('#a64d79'));
    box(x + 4.8, y + .56, .3, .3, hexColor('#a64d79'));
}

const ROOM_FURNITURE =
{
    apartment: drawApartment,
    office:    drawDesks,
    startup:   drawDesks,
    cafe:      drawCafe,
    gym:       drawGym,
    boutique:  drawBoutique,
    lawFirm:   drawLawFirm,
    penthouse: drawPenthouse,
};

///////////////////////////////////////////////////////////////////////////////
export function drawLobbyRoom(room, x, y, night)
{
    // marble walls with brass lines, the grandest room in the tower
    const wall = hexColor('#cdbd9e').lerp(hexColor('#ffca7a'), night * .25);
    box(x, y, ROOM_W, ROOM_H, wall);
    shade(x, y, ROOM_W, ROOM_H, hexColor('#1a183038'), true);
    box(x, y + 2.3, ROOM_W, .06, hexColor('#a9824a'));
    for (let i = 1; i < 5; ++i)
        box(x + i * 1.4 - .03, y + .25, .05, 2.05, wall.scale(.84, 1));
    box(x, y, ROOM_W, .25, hexColor('#6b5a45'));

    // checked marble floor
    for (let i = 0; i < 14; ++i)
        box(x + i * .5, y, .5, .1, hexColor(i % 2 ? '#efe7d3' : '#a89878'));

    const column = room.column;
    const outer = column === building.columns[0] || column === building.columns[building.columns.length - 1];
    if (outer)
    {
        // glass entrance at the outer wall
        const isLeft = column === building.columns[0];
        const doorX = isLeft ? x + .1 : x + ROOM_W - 1.7;
        box(doorX, y + .1, 1.6, 2.4, hexColor('#93bccb').lerp(hexColor('#6b5170'), night * .8));
        shade(doorX, y + .1, 1.6, 2.4, hexColor('#cfe6ea').lerp(hexColor('#39406b'), night * .8));
        box(doorX + .75, y + .1, .1, 2.4, hexColor('#6f5a3c'));
        box(doorX, y + 2.44, 1.6, .16, hexColor('#6f5a3c'));
    }

    // a plant and a reception desk
    const plantX = x + (outer && column === building.columns[0] ? 2.5 : 1);
    box(plantX, y + .12, .5, .5, hexColor('#a85f36'));
    drawTile(vec2(plantX + .25, y + 1.05), vec2(1, 1.05), icons.circle, hexColor('#3d7350'));
    drawTile(vec2(plantX + .38, y + 1.22), vec2(.6), icons.circle, hexColor('#5a9a60'));
    if (outer)
    {
        const deskX = x + (column === building.columns[0] ? 4.2 : 2.6);
        box(deskX, y + .12, 1.7, .8, hexColor('#8a5b38'));
        box(deskX, y + .88, 1.7, .1, hexColor('#efe7d3'));
    }

    // a hanging lamp
    box(x + ROOM_W / 2 - .03, y + 2.3, .06, .46, hexColor('#a9824a'));
    drawTile(vec2(x + ROOM_W / 2, y + 2.2), vec2(3.4, 2.4), icons.glow, new Color(1, .88, .6, .2 + night * .3));
    drawTile(vec2(x + ROOM_W / 2, y + 2.2), vec2(.42), icons.circle, hexColor('#fff0c4'));
}
