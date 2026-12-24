/*
    Vator Master - the building
    Layout (columns of rooms and shafts), tenants and overnight growth. towerView.js draws it.
    Columns run left to right and each room column holds a room per floor.
*/

import { max, rand, randInt, randPick, randWeighted } from 'littlejsengine';
import { building, run, setBuilding } from './state.js';
import {
    FLOOR_H, GROWTH_PLAN, LANE_W, MAX_FLOORS, ROOM_W, START_TENANTS, TENANT_TYPES,
} from './constants.js';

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

function makeRoom(column, floor)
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

function setTenant(room, type)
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

// seconds waited by whoever has been in this queue the longest
export const longestWait = (queue)=> queue.reduce((most, p)=> max(most, p.waited), 0);

///////////////////////////////////////////////////////////////////////////////
// Choosing tenants, and how the building changes overnight

function pickTenantType(floor)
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
function tenantTurnover()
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

function shuffleInPlace(items)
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
