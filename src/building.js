/*
    Vator Master - the tower
    Layout (columns of rooms and shafts), tenants, overnight growth and drawing the
    cutaway view. Columns run left to right and each room column holds a room per floor.
*/

import {
    abs, cameraPos, Color, drawRect, drawRectGradient, drawText, drawTile, getCameraSize,
    hsl, isOverlapping, max, PI, rand, randInt, RandomGenerator, randPick, randWeighted, time, vec2,
} from 'littlejsengine';
import { building, icons, run, setBuilding, stats } from './state.js';
import {
    FLOOR_H, GROWTH_PLAN, LANE_W, MAX_FLOORS, ROOM_W, START_TENANTS, TENANT_TYPES,
} from './constants.js';
import { nightAmount, skyColors } from './atmosphere.js';
import { currentHour } from './game.js';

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

// the same, shaded from its top to its bottom
export function shadedBox(x, y, w, h, top, bottom)
{
    drawRectGradient(vec2(x + w / 2, y + h / 2), vec2(w, h), top, bottom);
}

const DAYLIGHT = new Color(1, 1, .92, .16), NO_DAYLIGHT = new Color(1, 1, .92, 0);
const SHADE = new Color(.06, .05, .12, .3), NO_SHADE = new Color(.06, .05, .12, 0);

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
    for (const atEnd of [false, true])
    {
        const column = addRoomColumn(atEnd);
        for (let floor = 1; floor < building.floors; ++floor)
            setTenant(column.cells[floor], pickTenantType(floor));
    }
    layoutBuilding();
    return ['The tower annexed both neighbors! New rooms on every floor, and longer walks.'];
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

        // the top of the tower goes upmarket
        const top = building.floors - 1;
        const column = roomColumns()[0];
        setTenant(column.cells[top], 'penthouse');
        news.push(`${column.cells[top].name} moved into floor ${top}. VIPs tip big, and their reviews carry weight. Set your clientele policy in CONTROL.`);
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

export function drawTower(hour)
{
    const left = building.left, right = building.right;
    const top = floorY(building.floors);
    const night = nightAmount(hour);
    const wallColor = hexColor('#39404f');

    // roof: parapet, machine rooms and an antenna
    shadedBox(left - .4, top, right - left + .8, .45, hexColor('#4a5264'), hexColor('#2b303c'));
    for (const shaft of building.shafts)
    {
        shadedBox(shaft.x - shaft.w / 2 - .1, top + .45, shaft.w + .2, 1.5, hexColor('#6a7488'), hexColor('#454c5c'));
        box(shaft.x - shaft.w / 2 - .25, top + 1.95, shaft.w + .5, .16, hexColor('#2b303c'));
    }
    for (let x = right - 3; x > left + 3; x -= 14)
    {
        shadedBox(x, top + .45, 1.5, .8, hexColor('#8d96a6'), hexColor('#636c7c'));
        box(x + .15, top + .62, 1.2, .08, hexColor('#4d5566'));
        box(x + .15, top + .82, 1.2, .08, hexColor('#4d5566'));
    }
    box(left + 1.2, top + .45, .14, 4, hexColor('#2b303c'));
    if (Math.sin(time * 3) > 0)
        drawTile(vec2(left + 1.27, top + 4.5), vec2(.5), icons.glow, hexColor('#ff5b4a'));

    // every floor's rooms
    for (const column of building.columns)
    {
        if (column.kind !== 'room')
            continue;
        for (let floor = 0; floor < building.floors; ++floor)
        {
            const room = column.cells[floor];
            isOnScreenBox(column.x, floorY(floor), column.w, FLOOR_H) && drawRoom(room, column.x, floorY(floor), night);
        }
    }

    // shafts
    for (const shaft of building.shafts)
        drawShaft(shaft, top, night);

    // floor slabs and end walls
    for (let floor = 0; floor <= building.floors; ++floor)
        box(left, floorY(floor) - .14, right - left, .16, wallColor);
    box(left - .2, 0, .28, top, wallColor);
    box(right - .08, 0, .28, top, wallColor);
    for (const column of building.columns)
        if (column.kind === 'room')
        {
            box(column.x - .05, 0, .1, top, wallColor);
            box(column.x + column.w - .05, 0, .1, top, wallColor);
        }

    // floor numbers on the left wall
    for (let floor = 0; floor < building.floors; ++floor)
        drawText(floorLabel(floor), vec2(left - 1, floorY(floor) + 1.3), 1.1, hexColor('#fff'), .12, hexColor('#1c2230'));
}

export function isOnScreenBox(x, y, w, h)
{
    return isOverlapping(vec2(x + w / 2, y + h / 2), vec2(w, h), cameraPos, getCameraSize());
}

export function drawShaft(shaft, top, night)
{
    const left = shaft.x - shaft.w / 2;
    box(left, 0, shaft.w, top, hexColor('#1e2330'));
    for (const side of [0, shaft.w - .5])
        drawRectGradient(vec2(left + side + .25, top / 2), vec2(top, .5), SHADE, NO_SHADE, side ? PI / 2 : -PI / 2);

    // rails, one pair a lane
    for (let lane = 0; lane < shaft.cabCount; ++lane)
    {
        const x = laneX(shaft, lane);
        box(x - LANE_W / 2 + .06, 0, .05, top, hexColor('#3b4254'));
        box(x + LANE_W / 2 - .11, 0, .05, top, hexColor('#3b4254'));
    }

    // the hall fixtures on the walls at each floor
    for (let floor = 0; floor < building.floors; ++floor)
    {
        const y = floorY(floor);
        const queue = shaft.queues[floor];
        const waiting = queue.length;

        // the door frames around the opening
        box(left - .16, y, .16, 2.7, hexColor('#8a92a3'));
        box(left + shaft.w, y, .16, 2.7, hexColor('#8a92a3'));

        // hall lanterns light up once bought, a call arrow once signs are bought
        if (stats.arrows && waiting)
        {
            const anyUp = queue.some(p=> p.dest > floor), anyDown = queue.some(p=> p.dest < floor);
            const lampY = y + 2.38;
            const on = hexColor('#ffd166'), off = new Color(1, 1, 1, .12);
            drawTile(vec2(left - .55, lampY + .16), vec2(.36), icons.arrow, anyUp ? on : off, -PI / 2 + PI);
            drawTile(vec2(left - .55, lampY - .2), vec2(.36), icons.arrow, anyDown ? on : off, PI / 2 + PI);
        }

        // the wait time board
        if (stats.display)
        {
            box(shaft.x - .75, y + 2.55, 1.5, .38, hexColor('#0d1118'));
            if (waiting)
            {
                const longest = Math.round(queue.reduce((m, p)=> max(m, p.waited), 0));
                drawText(`${longest}s`, vec2(shaft.x, y + 2.73), .34, hexColor('#ff8f6b'));
            }
        }

        // mirrors and benches
        if (floor && stats.mirrors)
        {
            box(left - 1.35, y + 1, .55, 1.2, hexColor('#8a92a3'));
            drawRectGradient(vec2(left - 1.075, y + 1.6), vec2(.42, 1.06), hexColor('#eaf7ff'), hexColor('#a3c6d9'));
        }
        if (floor && stats.benches)
        {
            box(left + shaft.w + .8, y + .42, 1.6, .16, hexColor('#6e4d32'));
            box(left + shaft.w + .95, y, .12, .42, hexColor('#3e3f48'));
            box(left + shaft.w + 2.1, y, .12, .42, hexColor('#3e3f48'));
        }
    }
}

// the room's own furniture, drawn with simple rects, seeded so each stays the same
export function drawRoom(room, x, y, night)
{
    if (!room.floor)
        return drawLobbyRoom(room, x, y, night);

    const h = FLOOR_H - .14;
    if (!room.type)
    {
        // vacant
        box(x, y, ROOM_W, h, hexColor('#6b6f78'));
        box(x + 2, y + 1.1, 3, 1, hexColor('#e9e4cf'));
        drawText('FOR LEASE', vec2(x + 3.5, y + 1.6), .42, hexColor('#aa3a2a'));
        return;
    }

    const tenant = TENANT_TYPES[room.type];
    const wall = hexColor(tenant.wall);
    const dim = night * .22;
    const paint = dim ? wall.lerp(hexColor('#ffca7a'), dim) : wall;
    shadedBox(x, y, ROOM_W, h, paint.scale(.9, 1), paint.lerp(hexColor('#fff'), .14));
    shadedBox(x, y, ROOM_W, .5, wall.scale(.82, 1), wall.scale(.66, 1)); // skirting

    const random = new RandomGenerator(room.seed);
    const sky = skyColors(currentHour());
    const windowColor = sky.low.lerp(hexColor('#ffffff'), .25);

    // back windows show the sky, except for the few room types with busy walls
    if (room.type !== 'lawFirm')
        for (let wx = .7; wx < ROOM_W - 1; wx += 2.15)
        {
            box(x + wx - .06, y + 1.24, 1.42, 1.32, hexColor('#f2efe6'));
            shadedBox(x + wx, y + 1.3, 1.3, 1.2, sky.top.lerp(hexColor('#ffffff'), .3), windowColor);
            box(x + wx + .61, y + 1.3, .07, 1.2, hexColor('#f2efe6'));
            shadedBox(x + wx - .06, y + .14, 1.42, 1.1, DAYLIGHT, NO_DAYLIGHT); // daylight on the floor
        }

    if (room.type === 'apartment')
    {
        // bed, lamp, table
        const spread = hsl(random.float(), .45, .55);
        box(x + .5, y + .14, 2.2, .5, hexColor('#6e4d32'));
        box(x + .6, y + .5, 2, .3, spread);
        box(x + .55, y + .5, .5, .4, hexColor('#f4f1ea'));
        box(x + 4.9, y + .14, 1.3, .6, hexColor('#856045'));
        box(x + 5.4, y + .74, .12, .6, hexColor('#333'));
        drawTile(vec2(x + 5.46, y + 1.45), vec2(.5), icons.circle, hexColor('#ffe08a'));
        drawTile(vec2(x + 5.46, y + 1.45), vec2(1.2 + night), icons.glow, new Color(1, .9, .6, .15 + night * .3));
    }
    else if (room.type === 'office' || room.type === 'startup')
    {
        // a row of desks with glowing screens
        for (let d = 0; d < 3; ++d)
        {
            const dx = x + .7 + d * 2.1;
            box(dx, y + .14, 1.5, .58, hexColor(room.type === 'office' ? '#6b7582' : '#e9edf2'));
            box(dx + .45, y + .72, .6, .42, hexColor('#1f2530'));
            box(dx + .5, y + .76, .5, .33, hexColor(room.type === 'office' ? '#9ad6ff' : '#c6f2bd'));
        }
    }
    else if (room.type === 'cafe')
    {
        // counter, stools, tables and an awning
        box(x + .3, y + .14, 2.2, .8, hexColor('#7a4f30'));
        box(x + .3, y + .9, 2.2, .12, hexColor('#efe6cf'));
        drawTile(vec2(x + 1.4, y + 1.25), vec2(.5), icons.circle, hexColor('#c84e35'));
        for (let t = 0; t < 2; ++t)
        {
            const tx = x + 3.7 + t * 1.7;
            box(tx - .35, y + .66, .9, .1, hexColor('#5c3b23'));
            box(tx + .04, y + .14, .12, .54, hexColor('#5c3b23'));
        }
        for (let s = 0; s < 7; ++s)
            box(x + s, y + 2.45, .5, .4, hexColor(s % 2 ? '#f4f1ea' : '#c84e35'));
    }
    else if (room.type === 'gym')
    {
        // weights and a treadmill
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
    else if (room.type === 'boutique')
    {
        // clothes rail and mannequins
        box(x + .6, y + 1.45, 2.8, .06, hexColor('#cfb36a'));
        for (let c = 0; c < 7; ++c)
            box(x + .75 + c * .38, y + .62, .3, .84, hsl(random.float(), .55, .6));
        for (let m = 0; m < 2; ++m)
        {
            const mx = x + 4.4 + m * 1.2;
            box(mx, y + .14, .1, .5, hexColor('#cdb8a5'));
            box(mx - .16, y + .62, .42, .68, hsl(random.float(), .5, .55));
            drawTile(vec2(mx + .05, y + 1.44), vec2(.28), icons.circle, hexColor('#e9dccb'));
        }
    }
    else if (room.type === 'lawFirm')
    {
        // bookshelves and a big desk
        for (let s = 0; s < 3; ++s)
        {
            const sy = y + .75 + s * .62;
            box(x + .3, sy, ROOM_W - .6, .07, hexColor('#4d3524'));
            for (let b = 0; b < 22; ++b)
                box(x + .4 + b * .29, sy + .07, .24, random.float(.28, .46), hsl(random.float(0, .15), .5, random.float(.25, .45)));
        }
        box(x + 2.2, y + .14, 2.6, .6, hexColor('#3f2a1c'));
    }
    else if (room.type === 'penthouse')
    {
        // a chandelier, art and a grand piano
        box(x + 3.44, y + 2.35, .12, .44, hexColor('#e3c878'));
        for (let c = -2; c <= 2; ++c)
            drawTile(vec2(x + 3.5 + c * .3, y + 2.3 - abs(c) * -.06), vec2(.17), icons.circle, hexColor('#ffe9a8'));
        drawTile(vec2(x + 3.5, y + 2.3), vec2(2.4), icons.glow, new Color(1, .9, .6, .25));
        box(x + .6, y + .14, 1.8, .54, hexColor('#15131e'));
        box(x + .6, y + .68, .9, .22, hexColor('#15131e'));
        box(x + 4.8, y + .14, 1.7, .42, hexColor('#a64d79'));
        box(x + 4.8, y + .56, .3, .3, hexColor('#a64d79'));
    }

    roomShade(x, y);

    // a sign with the tenant's name
    drawText(room.name, vec2(x + ROOM_W / 2, y + 2.66), .3, hexColor('#1b1e28'));

    // their recent reviews as a glowing lamp over the sign, if they are upset
    if (room.reviews >= 3 && room.starSum / room.reviews < 2.5)
        drawText('!', vec2(x + ROOM_W - .4, y + 2.5), .8, hexColor('#e0402f'), .08, hexColor('#fff'));
}

// soft shade under the ceiling and in the corners, so a room reads as a box and not a card
function roomShade(x, y)
{
    shadedBox(x, y + FLOOR_H - .75, ROOM_W, .6, SHADE, NO_SHADE);
    drawRectGradient(vec2(x + .2, y + FLOOR_H / 2), vec2(FLOOR_H - .2, .4), NO_SHADE, SHADE, PI / 2 * -1);
    drawRectGradient(vec2(x + ROOM_W - .2, y + FLOOR_H / 2), vec2(FLOOR_H - .2, .4), NO_SHADE, SHADE, PI / 2);
}

export function drawLobbyRoom(room, x, y, night)
{
    const h = FLOOR_H - .14;
    box(x, y, ROOM_W, h, hexColor('#d7c6a3').lerp(hexColor('#ffca7a'), night * .2));
    box(x, y, ROOM_W, .25, hexColor('#7c6a52'));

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
        box(doorX, y + .1, 1.6, 2.4, hexColor('#a7d6ea'));
        box(doorX + .75, y + .1, .1, 2.4, hexColor('#5a6679'));
        box(doorX, y + 2.44, 1.6, .16, hexColor('#5a6679'));
    }

    // a plant and a reception desk
    const plantX = x + (outer && column === building.columns[0] ? 2.5 : 1);
    box(plantX, y + .12, .5, .5, hexColor('#a85f36'));
    drawTile(vec2(plantX + .25, y + 1.1), vec2(1, 1.1), icons.circle, hexColor('#4e8a55'));
    if (outer)
    {
        const deskX = x + (column === building.columns[0] ? 4.2 : 2.6);
        box(deskX, y + .12, 1.7, .8, hexColor('#8a5b38'));
        box(deskX, y + .88, 1.7, .1, hexColor('#efe7d3'));
    }
    roomShade(x, y);
    drawText('LOBBY', vec2(x + ROOM_W / 2, y + 2.66), .32, hexColor('#5b4b33'));
}
