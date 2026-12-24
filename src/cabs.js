/*
    Vator Master - the cabs
    A cab moves between stops, opens its doors, and lets riders off and on. In manual
    mode the stop list is whatever the player clicked, in click order. Cab Buttons add
    riders' floors and sort the stops into a sweep, and Auto Dispatch answers hall calls.
*/

import {
    abs, clamp, Color, drawRect, drawText, drawTile, EngineObject, lerp, max, min,
    mod, particleEffect, randInt, time, timeDelta, timeReal, vec2,
} from 'littlejsengine';
import {
    building, cabs, icons, run, selectedCab, setCabs, setSelectedCab, sfx, stats, upgradeLevel,
} from './state.js';
import { CAB_COLORS, CAB_H, CAB_LETTERS, CAB_W, FLOOR_H, MAX_LANES } from './constants.js';
import {
    addRoomColumn, addShaftColumn, box, floorY, hexColor, isFarView, label, laneX, layoutBuilding,
    pickTenantType, setTenant, shade,
} from './building.js';
import { markFirstBoarding } from './game.js';

export class Cab extends EngineObject
{
    constructor(shaft, lane, index, config)
    {
        super(vec2(laneX(shaft, lane), 0), vec2(CAB_W, CAB_H));
        this.shaft    = shaft;
        this.lane     = lane;
        this.index    = index;
        this.config   = config;         // {mode, zone}, kept from night to night
        this.letter   = CAB_LETTERS[index];
        this.cabColor = hexColor(CAB_COLORS[index % CAB_COLORS.length]);
        this.riders   = [];
        this.stops    = [];             // floors to visit
        this.autoStops = new Set;       // stops made by dispatch, dropped if nobody is left there
        this.state    = 'idle';         // idle, moving, opening, open, closing
        this.doorOpen = 0;              // 0 shut to 1 open
        this.speedY   = 0;
        this.dir      = 0;              // -1, 0 or 1, where it is going next
        this.dwell    = 0;
        this.actionTimer = 0;
        this.boarding = 0;              // people walking in right now
        this.idleTime = 0;
        this.parkFloor = undefined;
        this.committed = undefined;     // the stop it is heading for
        this.bounce   = 0;
        this.planTick = randInt(15);
        this.renderOrder = 5;
        shaft.cabs.push(this);
    }

    get floorNow() { return clamp(Math.round(this.pos.y / FLOOR_H), 0, building.floors - 1); }
    get atFloor()  { return abs(this.pos.y - floorY(this.floorNow)) < .03; }
    get queueHere() { return this.shaft.queues[this.floorNow]; }
    get hasRoom()  { return this.riders.length + this.boarding < stats.capacity; }

    ///////////////////////////////////////////////////////////////////////////
    // Choosing where to go

    // the player clicked this floor for this cab
    command(floor)
    {
        const index = this.stops.indexOf(floor);
        if (index >= 0)
        {
            this.stops.splice(index, 1); // clicking a stop again cancels it
            this.autoStops.delete(floor);
            sfx.cancel.play(undefined, .5);
            return;
        }
        this.autoStops.delete(floor);
        if (this.state === 'idle' && this.atFloor && this.floorNow === floor)
            this.openDoors();
        else if (this.state === 'open' && this.floorNow === floor)
            this.dwell = max(this.dwell, stats.minDwell);
        else
            this.stops.push(floor);
        sfx.click.play(undefined, .5);
    }

    // the next stop, in click order by hand, or in one sweep with Cab Buttons
    nextStop()
    {
        if (!this.stops.length)
            return undefined;
        if (!stats.buttons)
            return this.stops[0];

        // how far it would travel before it could stop, anything closer is behind it
        const y = this.pos.y, brake = this.speedY * this.speedY / (2 * stats.accel);
        const nearest = (dir)=>
        {
            let best, bestDistance = Infinity;
            for (const floor of this.stops)
            {
                const distance = (floorY(floor) - y) * dir;
                if (distance > -.02 && distance < bestDistance && (this.dir !== dir || distance >= brake - .02 || floor === this.committed))
                    best = floor, bestDistance = distance;
            }
            return best;
        };
        const forward = this.dir || 1;
        return nearest(forward) ?? nearest(-forward) ?? this.stops[0];
    }

    // can this person get on right now?
    canBoard(person)
    {
        if (!this.hasRoom)
            return false;
        if (!stats.lanterns || !this.dir)
            return true;
        return Math.sign(person.dest - this.floorNow) === this.dir;
    }

    planStops()
    {
        // riders press their own floor
        if (stats.buttons)
            for (const rider of this.riders)
                if (!this.stops.includes(rider.dest) && (rider.dest !== this.floorNow || this.state === 'moving'))
                    this.stops.push(rider.dest);

        if (this.config.mode !== 'auto' || !stats.dispatch || --this.planTick > 0)
            return;
        this.planTick = 15;

        // drop calls that someone else answered, or that gave up
        for (const floor of [...this.autoStops])
            if (!this.shaft.queues[floor].length && !this.riders.some(r=> r.dest === floor))
            {
                this.autoStops.delete(floor);
                const index = this.stops.indexOf(floor);
                index >= 0 && this.stops.splice(index, 1);
            }

        if (!this.hasRoom)
            return;

        if (!this.stops.length)
        {
            const call = this.bestCall();
            if (call !== undefined)
                this.addCall(call);
        }
        else
        {
            // pick up anyone on the way who is going the same way
            const next = this.nextStop();
            const dir = Math.sign(floorY(next) - this.pos.y);
            if (dir)
                for (let floor = this.floorNow + dir; floor !== next && floor >= 0 && floor < building.floors; floor += dir)
                {
                    const distance = (floorY(floor) - this.pos.y) * dir;
                    if (distance > this.speedY * this.speedY / (2 * stats.accel) + .3 && this.callAllowed(floor) &&
                        this.shaft.queues[floor].some(p=> Math.sign(p.dest - floor) === dir))
                        this.addCall(floor);
                }
        }
    }

    addCall(floor)
    {
        if (!this.stops.includes(floor) && !(this.state !== 'moving' && floor === this.floorNow && this.atFloor))
        {
            this.stops.push(floor);
            this.autoStops.add(floor);
        }
        else if (floor === this.floorNow && this.state === 'idle')
            this.openDoors();
    }

    // zones and group control limit which calls a cab may take
    callAllowed(floor)
    {
        if (!this.shaft.queues[floor].length)
            return false;
        if (stats.tuning)
        {
            const middle = building.floors >> 1;
            if (this.config.zone === 'low' && floor > middle)
                return false;
            if (this.config.zone === 'high' && floor && floor <= middle)
                return false;
        }
        if (stats.group)
            for (const other of this.shaft.cabs)
                if (other !== this && other.config.mode === 'auto' && other.stops.includes(floor))
                    return false;
        return true;
    }

    bestCall()
    {
        let best, bestScore = Infinity;
        for (let floor = 0; floor < building.floors; ++floor)
        {
            if (!this.callAllowed(floor))
                continue;
            const queue = this.shaft.queues[floor];
            const distance = abs(floorY(floor) - this.pos.y) / FLOOR_H;
            const longest = queue.reduce((m, p)=> max(m, p.waited), 0);
            let score = distance - longest * .12 - queue.length * .3;
            if (stats.tuning && run.priority === 1)
                score = -longest;
            else if (stats.tuning && run.priority === 2 && queue.some(p=> p.vip))
                score -= 100;
            if (score < bestScore)
                best = floor, bestScore = score;
        }
        return best;
    }

    ///////////////////////////////////////////////////////////////////////////
    // The state machine

    update()
    {
        this.planStops();
        this.bounce = lerp(this.bounce, 0, .15);
        this.dir = this.computeDir();

        if (this.state === 'idle')
            this.updateIdle();
        else if (this.state === 'moving')
            this.updateMoving();
        else if (this.state === 'opening')
        {
            this.doorOpen += timeDelta / stats.doorTime;
            if (this.doorOpen >= 1)
            {
                this.doorOpen = 1;
                this.state = 'open';
                this.dwell = stats.minDwell;
                this.actionTimer = 0;
            }
        }
        else if (this.state === 'open')
            this.updateOpen();
        else if (this.state === 'closing')
        {
            this.doorOpen -= timeDelta / stats.doorTime;
            if (this.queueHere.some(p=> this.canBoard(p)) && this.doorOpen > .1)
                this.state = 'opening';
            else if (this.doorOpen <= 0)
            {
                this.doorOpen = 0;
                this.state = 'idle';
            }
        }
    }

    computeDir()
    {
        const next = this.nextStop();
        if (next === undefined)
            return 0;
        const delta = floorY(next) - this.pos.y;
        return abs(delta) < .03 ? 0 : Math.sign(delta);
    }

    updateIdle()
    {
        const next = this.nextStop();
        if (next !== undefined)
        {
            this.idleTime = 0;
            this.parkFloor = undefined;
            if (next === this.floorNow && this.atFloor)
            {
                this.stops.splice(this.stops.indexOf(next), 1);
                this.autoStops.delete(next);
                this.openDoors();
            }
            else
                this.state = 'moving';
            return;
        }

        // someone pressed the call button where the cab already is
        if (this.atFloor && this.queueHere.some(p=> this.canBoard(p)))
        {
            this.idleTime = 0;
            return this.openDoors();
        }

        // parking, for cabs with nothing to do
        this.idleTime += timeDelta;
        if (this.config.mode === 'auto' && stats.tuning && run.parking && this.idleTime > 1.5 && !this.riders.length)
        {
            const park = run.parking === 1 ? 0 : building.floors >> 1;
            if (park !== this.floorNow || !this.atFloor)
            {
                this.parkFloor = park;
                this.state = 'moving';
            }
        }
    }

    updateMoving()
    {
        const next = this.nextStop();
        const target = next ?? this.parkFloor;
        this.committed = next; // it is braking for this one, so it keeps it even if the timing is a hair over

        // the only thing it was going to was cancelled: settle on the nearest floor ahead
        const targetY = target === undefined ?
            floorY(clamp(Math.round(this.pos.y / FLOOR_H + this.speedY * .25), 0, building.floors - 1)) : floorY(target);

        const delta = targetY - this.pos.y;
        const wanted = Math.sign(delta) * min(stats.speed, Math.sqrt(2 * stats.accel * abs(delta)));
        const step = stats.accel * timeDelta;
        this.speedY += clamp(wanted - this.speedY, -step, step);
        this.pos.y += this.speedY * timeDelta;

        if (abs(delta) < .04 && abs(this.speedY) < .65)
        {
            this.pos.y = targetY;
            this.speedY = 0;
            if (next === undefined)
            {
                this.parkFloor = undefined;
                this.state = 'idle';
                return;
            }
            this.stops.splice(this.stops.indexOf(next), 1);
            this.autoStops.delete(next);
            this.committed = undefined;
            this.arrive();
        }
    }

    arrive()
    {
        for (const rider of this.riders)
            ++rider.jolts;
        this.bounce = stats.jolt * .9;

        // cheap brakes throw sparks off the rails
        if (stats.jolt > .1)
            for (const side of [-1, 1])
                particleEffect('sparks', vec2(this.pos.x + side * CAB_W / 2, this.pos.y + .2), {scale: .3, emitTime: .12});
        sfx.ding.play(this.pos, .35);
        this.openDoors();
    }

    openDoors()
    {
        this.state = 'opening';
        sfx.door.play(this.pos, .12);
    }

    updateOpen()
    {
        // a stop was clicked for where it already is
        const here = this.stops.indexOf(this.floorNow);
        if (here >= 0)
        {
            this.stops.splice(here, 1);
            this.autoStops.delete(this.floorNow);
            this.dwell = max(this.dwell, stats.minDwell);
        }

        this.actionTimer -= timeDelta;
        if (this.actionTimer <= 0)
        {
            const leaving = this.riders.find(r=> r.dest === this.floorNow);
            if (leaving)
            {
                this.riders.splice(this.riders.indexOf(leaving), 1);
                leaving.stepOut(this.pos.x);
                this.actionTimer = stats.boardTime;
                this.dwell = max(this.dwell, stats.boardTime);
                return;
            }

            const queue = this.queueHere;
            const boarder = queue.find(p=> this.canBoard(p));
            if (boarder)
            {
                queue.splice(queue.indexOf(boarder), 1);
                boarder.state = 'board';
                boarder.cab = this;
                ++this.boarding;
                this.actionTimer = stats.boardTime;
                this.dwell = max(this.dwell, stats.boardTime);
                return;
            }
        }

        if (!this.boarding)
        {
            this.dwell -= timeDelta;
            if (this.dwell <= 0 && this.actionTimer <= 0)
                this.state = 'closing';
        }
    }

    riderBoarded(person)
    {
        --this.boarding;
        person.state = 'ride';
        this.riders.push(person);
        markFirstBoarding();
    }

    ///////////////////////////////////////////////////////////////////////////
    // Drawing

    render()
    {
        const x = this.pos.x, y = this.pos.y - this.bounce * .3;
        const shaftTop = floorY(building.floors);

        // cable and counterweight
        drawRect(vec2(x, (y + CAB_H + shaftTop) / 2), vec2(.05, shaftTop - y - CAB_H), hexColor(upgradeLevel('cables') >= 2 ? '#8a7650' : '#4f576c'));
        const weightY = shaftTop - y - CAB_H - 1.6;
        box(x + CAB_W / 2 - .22, clamp(weightY, .2, shaftTop - 1.8), .18, 1.5, hexColor('#333a4d'));

        // over the cable so it does not cut through them, under the cab so it passes in front
        this.drawMarkers();

        // light spills into the shaft, and the selected cab gets a white edge
        drawTile(vec2(x, y + CAB_H / 2), vec2(4.4, 4.8).scale(isFarView() ? 1.6 : 1), icons.glow, new Color(1, .86, .58, .2 + .2 * this.doorOpen));
        if (cabs[selectedCab] === this)
            box(x - CAB_W / 2 - .12, y - .1, CAB_W + .24, CAB_H + .24, new Color(1, 1, 1, .8 + .2 * Math.sin(timeReal * 4)));

        // shell with a roof beam and a sill, and a warm lit interior
        const inner = CAB_W - .24, left = x - inner / 2, bottom = y + .14, height = CAB_H - .4;
        box(x - CAB_W / 2, y + .02, CAB_W, CAB_H, this.cabColor);
        box(x - CAB_W / 2, y + .02, CAB_W, .12, this.cabColor.scale(.6, 1));
        box(left, bottom, inner, height, hexColor('#e2c594'));
        shade(left, bottom, inner, height, hexColor('#fff4d8'));
        box(left, bottom + .78, inner, .05, hexColor('#b08f5e')); // handrail
        box(left, bottom, inner, .08, hexColor('#7d5b3a'));

        // riders stand in a row and squeeze up as it fills
        const count = this.riders.length;
        const spread = min(.36, (CAB_W - .6) / max(count - 1, 1));
        this.riders.forEach((rider, i)=>
        {
            const offset = (i - (count - 1) / 2) * spread;
            rider.drawFigure(x + offset, y + .18 + (i % 2) * .05);
        });

        // doors slide apart, tinted glass so the riders still show
        const doorWidth = inner / 2 * (1 - this.doorOpen);
        if (doorWidth > .01)
        {
            const glass = this.cabColor.lerp(hexColor('#333a4c'), .25).scale(1, .3);
            const rim = this.cabColor.scale(.62, 1);
            box(left, bottom, doorWidth, height, glass);
            box(left + inner - doorWidth, bottom, doorWidth, height, glass);
            box(left + doorWidth - .05, bottom, .05, height, rim);
            box(left + inner - doorWidth, bottom, .05, height, rim);
        }

        // the letter and load on the roof, only the letter from far away, red when full
        const full = count >= stats.capacity, fullColor = hexColor('#ff8f6b');
        if (isFarView())
            label(this.letter, x, y + CAB_H + .65, .8, full ? fullColor : this.cabColor, 10);
        else
        {
            label(this.letter, x - .55, y + CAB_H + .3, .56, this.cabColor, 10);
            label(`${count}/${stats.capacity}`, x + .3, y + CAB_H + .27, .46, full ? fullColor : hexColor('#f7f1e3'), 9);
            if (this.config.mode === 'auto')
                drawText('AUTO', vec2(x, y + CAB_H - .12), .28, hexColor('#1d2a3a'));
        }

        // bossa nova
        if (stats.music && count && Math.sin(time * 2 + this.index) > .7)
            label('♪', x + CAB_W / 2 - .2, y + CAB_H + .2 + mod(time, 1) * .3, .46, hexColor('#ffe9a8'));
    }

    // Two separate things are marked on the lane at each floor, so they never read as each other:
    // gold figures low down, one for each rider who wants that floor, counted by eye with no number
    // a cab colored badge up high for a queued stop, its number is the step in the queue
    drawMarkers()
    {
        const x = this.pos.x, badgeHeight = 2.05;

        // a line from the cab to the badge it is headed for
        const next = this.nextStop();
        if (next !== undefined)
        {
            const fromY = this.pos.y + CAB_H / 2, toY = floorY(next) + badgeHeight;
            const selected = cabs[selectedCab] === this;
            drawRect(vec2(x, (fromY + toY) / 2), vec2(selected ? .16 : .09, abs(toY - fromY)), this.cabColor.scale(1, selected ? .85 : .4));
        }

        const wants = new Map;
        for (const rider of this.riders)
            wants.set(rider.dest, (wants.get(rider.dest) || 0) + 1);
        for (const [floor, count] of wants)
            this.drawRiderFigures(floorY(floor), count, !this.stops.includes(floor));

        // stops are in click order by hand, so those get a number, a sorted sweep only gets a dot
        this.stops.forEach((floor, i)=>
        {
            // text draws above every cab, so a badge the cab is passing in front of is left out
            const y = floorY(floor) + badgeHeight;
            if (abs(y - this.pos.y - CAB_H / 2) < CAB_H / 2 + .45)
                return;
            drawTile(vec2(x, y), vec2(.86), icons.circle, this.cabColor);
            drawTile(vec2(x, y), vec2(.62), icons.circle, hexColor('#1e2330'));
            if (stats.buttons)
                drawTile(vec2(x, y), vec2(.26), icons.circle, this.cabColor);
            else
                drawText('' + (i + 1), vec2(x, y - .02), .54, this.cabColor, 0, undefined, 'center', undefined, 'bold');
        });
    }

    // one small figure a rider, up to two rows of six as that is the largest cab
    drawRiderFigures(y, count, needsStop)
    {
        const perRow = 6, spacing = min(.42, (CAB_W - .1) / min(count, perRow));
        const pulse = needsStop ? .9 + .2 * Math.sin(timeReal * 6) : 1;
        if (needsStop)
            drawTile(vec2(this.pos.x, y + .55), vec2(1.9, 1.3), icons.glow, new Color(1, .68, .3, .55));
        for (let i = 0; i < count; ++i)
        {
            const row = Math.floor(i / perRow);
            const inRow = min(count - row * perRow, perRow);
            const figureX = this.pos.x + (i % perRow - (inRow - 1) / 2) * spacing;
            const figureY = y + .14 + row * .62;
            const gold = hexColor('#ffd166');
            drawRect(vec2(figureX, figureY + .14), vec2(.25 * pulse, .3 * pulse), gold);
            drawTile(vec2(figureX, figureY + .42), vec2(.25 * pulse), icons.circle, gold);
        }
    }
}

// build (or rebuild) every cab from the shafts, at night
export function rebuildCabs()
{
    run.cabConfigs = run.cabConfigs || [];
    for (const cab of cabs)
        cab.destroy();
    setCabs([]);
    for (const shaft of building.shafts)
    {
        shaft.cabs = [];
        for (let lane = 0; lane < shaft.cabCount; ++lane)
        {
            const index = cabs.length;
            run.cabConfigs[index] = run.cabConfigs[index] || {mode: 'manual', zone: 'all'};
            cabs.push(new Cab(shaft, lane, index, run.cabConfigs[index]));
        }
    }
    setSelectedCab(min(selectedCab, cabs.length - 1));
}

// apply structural purchases, once the tower is empty
export function applyPendingConstruction()
{
    for (const id of run.pending)
    {
        if (id === 'addCab')
        {
            const shaft = building.shafts.find(s=> s.cabCount < MAX_LANES);
            shaft && ++shaft.cabCount;
        }
        else if (id === 'addShaft')
        {
            addShaftColumn(1);
            const column = addRoomColumn(true);
            for (let floor = 1; floor < building.floors; ++floor)
                setTenant(column.cells[floor], pickTenantType(floor));
        }
    }
    run.pending = [];
    layoutBuilding();
    rebuildCabs();
}
