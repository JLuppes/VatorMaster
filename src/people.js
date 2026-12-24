/*
    Vator Master - the people
    A person walks to a shaft, queues, boards, rides, walks off and reviews the trip.
    Or they lose patience, take the stairs and leave a one star review.
*/

import {
    abs, clamp, Color, drawRect, drawText, drawTile, EngineObject, hsl, lerp, max, min,
    particleEffect, percent, PI, rand, randInt, randPick, time, timeDelta, Timer, vec2,
} from 'littlejsengine';
import { building, crowd, icons, run, sfx, stats } from './state.js';
import {
    DAY_END_HOUR, DAY_SECONDS, DAY_START_HOUR, EARLY_DEMAND, FIRST_NAMES, FLOOR_H,
    LAST_INITIALS, ROOM_W, TENANT_TYPES, WALK_SPEED,
} from './constants.js';
import { currentPolicy, submitReview } from './progress.js';
import { phoneNotifyReview } from './phone.js';
import { allRooms, floorLabel, floorY, isFarView, label, roomColumns } from './building.js';
import { box, hexColor } from './draw.js';

export const SKIN_TONES = ['#f2cfb3', '#e0ac85', '#c68a5e', '#8d5a3a', '#5f3c26'];

export class Person extends EngineObject
{
    constructor(x, origin, dest, room, tenantType, vip, exitX)
    {
        super(vec2(x, floorY(origin)), vec2(.6, 1.3));
        this.origin     = origin;
        this.dest       = dest;
        this.room       = room;         // the room whose trip this is, it collects the review
        this.tenantType = tenantType;
        this.vip        = vip;
        this.exitX      = exitX;        // where they walk to after stepping out

        const tenant = TENANT_TYPES[tenantType], policy = currentPolicy();
        this.patience = tenant.patience * stats.patience *
            (vip ? .85 * policy.vipPatience : policy.regPatience) * rand(.85, 1.15);
        this.name   = `${randPick(FIRST_NAMES)} ${LAST_INITIALS[randInt(LAST_INITIALS.length)]}.`;
        this.outfit = hexColor(randPick(tenant.outfits));
        this.skin   = hexColor(randPick(SKIN_TONES));
        this.hair   = hsl(rand(.02, .12), .5, rand(.1, .4));

        this.waited = 0;
        this.rideTime = 0;
        this.jolts = 0;
        this.peakCrowd = 0;
        this.wentWrongWay = false;
        this.wrongTime = 0;
        this.fade = 0;
        this.walkPhase = rand(6);
        this.facing = 1;

        this.renderOrder = 10;
        this.state = 'walk';
        this.chooseShaft();
        crowd.push(this);
    }

    chooseShaft()
    {
        // nearest shaft, with long queues looking further away
        let best, bestScore = Infinity;
        for (const shaft of building.shafts)
        {
            const score = abs(this.pos.x - shaft.x) + shaft.queues[this.origin].length * .6;
            if (score < bestScore)
                best = shaft, bestScore = score;
        }
        this.shaft = best;
        this.side = this.pos.x < best.x ? -1 : 1;
    }

    queueSlotX()
    {
        // FIFO across both sides of the doors, each side stands in its own line
        const queue = this.shaft.queues[this.origin];
        let index = 0;
        for (const other of queue)
        {
            if (other === this)
                break;
            other.side === this.side && ++index;
        }
        const edge = this.shaft.x + this.side * (this.shaft.w / 2 + .16);
        return edge + this.side * (.34 + index * .44);
    }

    walkTo(x, speed = WALK_SPEED)
    {
        const delta = x - this.pos.x, step = speed * timeDelta;
        this.walking = abs(delta) > .02;
        if (!this.walking)
            return true;
        this.facing = delta > 0 ? 1 : -1;
        this.pos.x += clamp(delta, -step, step);
        this.walkPhase += timeDelta * 12;
        return abs(delta) <= step;
    }

    update()
    {
        if (this.state === 'walk')
        {
            if (this.walkTo(this.shaft.x + this.side * (this.shaft.w / 2 + .5 + this.shaft.queues[this.origin].length * .22)))
            {
                this.shaft.queues[this.origin].push(this);
                this.state = 'queue';
            }
        }
        else if (this.state === 'queue')
        {
            this.waited += timeDelta;
            this.walkTo(this.queueSlotX(), WALK_SPEED * .8);
            if (this.waited >= this.patience)
                this.giveUp();
        }
        else if (this.state === 'board')
        {
            if (this.walkTo(this.cab.pos.x, WALK_SPEED * 1.3))
                this.cab.riderBoarded(this);
        }
        else if (this.state === 'ride')
        {
            this.rideTime += timeDelta;
            this.pos.y = this.cab.pos.y;
            this.peakCrowd = max(this.peakCrowd, this.cab.riders.length);

            // going the wrong way for a while gets remembered
            const velocityY = this.cab.speedY;
            if (abs(velocityY) > .5 && Math.sign(velocityY) !== Math.sign(this.dest - this.pos.y / FLOOR_H))
            {
                this.wrongTime += timeDelta;
                if (this.wrongTime > 1)
                    this.wentWrongWay = true;
            }
        }
        else if (this.state === 'exit' || this.state === 'quit')
        {
            const done = this.walkTo(this.exitX, this.state === 'quit' ? WALK_SPEED * 1.35 : WALK_SPEED);
            const remaining = abs(this.exitX - this.pos.x);
            this.fade = clamp(1 - remaining / 1.2);
            if (done)
                this.leaveTower();
        }
    }

    giveUp()
    {
        const queue = this.shaft.queues[this.origin];
        queue.splice(queue.indexOf(this), 1);
        this.state = 'quit';
        this.exitX = this.pos.x < (building.left + building.right) / 2 ? building.left + .6 : building.right - .6;
        const review = submitReview(this, true);
        phoneNotifyReview(review);
        showReview(this, review, true);
    }

    // steps out of a cab onto the destination floor
    stepOut(x)
    {
        this.pos = vec2(x, floorY(this.dest));
        this.state = 'exit';
        this.cab = undefined;
        const review = submitReview(this, false);
        phoneNotifyReview(review);
        showReview(this, review, false);
    }

    leaveTower()
    {
        this.destroy();
        crowd.splice(crowd.indexOf(this), 1);
    }

    // the figure itself, feet at x, y
    drawFigure(x, y, alpha = 1)
    {
        const swing = this.walking ? Math.sin(this.walkPhase) * .1 : 0;
        const bob = this.walking ? abs(Math.cos(this.walkPhase)) * .04 : 0;
        const color = (c)=> alpha < 1 ? c.scale(1, alpha) : c;
        const waiting = this.state === 'queue', anger = waiting ? percent(this.waited / this.patience, .6, 1) : 0;
        if (anger)
            x += Math.sin(time * 26 + this.walkPhase) * .035 * anger;
        const outfit = color(this.outfit), legs = color(hexColor(this.vip ? '#14141b' : '#2b2f3d'));

        // a shadow at the feet and an edge lift people off the furniture, a light one while they wait
        const edge = waiting ? new Color(1, .96, .86, .95) : new Color(.06, .07, .13, .5 * alpha);
        drawTile(vec2(x, y + .02), vec2(.7, .14), icons.circle, new Color(.06, .07, .13, .5 * alpha));
        y += bob;
        drawTile(vec2(x, y + .66), vec2(.52, .74), icons.roundSquare, edge);
        drawTile(vec2(x, y + 1.13), vec2(.48), icons.circle, edge);

        // legs
        box(x - .15 + swing, y - bob, .13, .44, legs);
        box(x + .02 - swing, y - bob, .13, .44, legs);

        // body, and the near arm in step
        drawTile(vec2(x, y + .66), vec2(.42, .62), icons.roundSquare, outfit);
        if (this.vip)
            box(x - .04, y + .52, .08, .38, color(hexColor('#ffd166'))); // gold tie
        if (anger > .35)
        {
            // both arms up
            const wave = Math.sin(time * 14 + this.walkPhase) * .06;
            for (const side of [-1, 1])
                drawRect(vec2(x + side * .27, y + 1.05), vec2(.1, .44), outfit.scale(.76, 1), side * (.45 + wave));
        }
        else
            box(x + this.facing * .13 - .05, y + .46 - swing * .3, .1, .38, outfit.scale(.76, 1));

        // head and hair
        drawTile(vec2(x, y + 1.12), vec2(.38), icons.circle, color(this.skin).lerp(new Color(.93, .25, .16, alpha), anger * .75));
        drawTile(vec2(x - this.facing * .03, y + 1.23), vec2(.38, .22), icons.circle, color(this.hair));
        if (this.state === 'quit')
            drawTile(vec2(x, y + 1.12), vec2(.4), icons.circle, new Color(.9, .1, .05, .55 * alpha));
    }

    render()
    {
        if (this.state === 'ride')
            return; // the cab draws its riders

        const x = this.pos.x, y = this.pos.y;
        this.drawFigure(x, y, 1 - this.fade);
        if (this.state !== 'queue')
            return;

        // a patience bar once the wait starts to show
        const worn = this.waited / this.patience;
        if (worn > .25)
        {
            box(x - .24, y + 1.42, .48, .22, hexColor('#141822'));
            box(x - .2, y + 1.46, .4 * (1 - worn), .14, hsl(lerp(.33, 0, worn), .9, .58));
        }
        if (this.vip)
            drawTile(vec2(x + .3, y + 1.2), vec2(.34), icons.star, hexColor('#ffd166'));

        // what the signage upgrades tell the player, up close
        if (isFarView())
            return;
        const up = this.dest > this.origin;
        if (stats.destBoards)
            label(floorLabel(this.dest), x, y + 1.84, .46, hexColor(this.vip ? '#ffd166' : '#fff'));
        else if (stats.arrows)
        {
            box(x - .22, y + 1.6, .44, .46, hexColor('#141822'));
            drawTile(vec2(x, y + 1.83), vec2(.44), icons.arrow, hexColor(up ? '#7cf0a0' : '#ff9a6b'), up ? 0 : PI);
        }
    }
}

///////////////////////////////////////////////////////////////////////////////
// Money and stars rising from someone who just finished a trip

export class FloatText extends EngineObject
{
    constructor(text, pos, color)
    {
        super(pos.copy(), vec2(1));
        this.text = text;
        this.textColor = hexColor(color);
        this.life = new Timer(1.2);
        this.renderOrder = 20;
    }

    update()
    {
        this.pos.y += timeDelta * 1.1;
        this.life.elapsed() && this.destroy();
    }

    render()
    {
        const alpha = clamp(1 - this.life.getPercent()) * 1.6;
        drawText(this.text, this.pos, .72, this.textColor.scale(1, min(alpha, 1)), .09, new Color(.07, .09, .14, min(alpha, 1)));
    }
}

// floating feedback in the tower
function showReview(person, review, quit)
{
    const {stars, pay} = review;

    // out over the rooms, where it does not cover the cabs' labels
    const head = person.pos.add(vec2(person.side * (person.shaft.w / 2 + .9), 1.7));
    if (quit)
    {
        new FloatText('1★', head, '#ff6b5e');
        sfx.quit.play(undefined, .5);
    }
    else
    {
        new FloatText(`$${pay}`, head, stars >= 4 ? '#9bf07a' : stars >= 2.5 ? '#fff2b0' : '#ffb08a');
        if (stars >= 4.5)
            person.vip ? sfx.vipTip.play(undefined, .6) : sfx.tip.play(undefined, .35);
        if (stars >= 4.5)
            particleEffect('sparkle', person.pos.add(vec2(0, 1)), {scale: .7, emitTime: .25});
        if (person.vip && stars >= 4)
            particleEffect('confetti', person.pos.add(vec2(0, 1)), {scale: .6});
    }
}

///////////////////////////////////////////////////////////////////////////////
// Demand: turning the time of day into trips

// the day's traffic builds up, gently at first, with less per room as the tower gets big
export const demandScale = ()=> (run.day <= EARLY_DEMAND.length ? EARLY_DEMAND[run.day - 1] : 1 + (run.day - EARLY_DEMAND.length) * .05) *
    min(1, (12 / allRooms().length) ** .6);

export function spawnPeople(hour)
{
    const hoursPerTick = (DAY_END_HOUR - DAY_START_HOUR) / (DAY_SECONDS * 60);
    const scale = demandScale();
    for (const room of allRooms())
    {
        if (!room.type)
            continue;
        for (const demand of TENANT_TYPES[room.type].demand)
        {
            const offset = (hour - demand.hour) / demand.width;
            if (abs(offset) > 3)
                continue;
            const rate = demand.trips / (2.5 * demand.width) * Math.exp(-.5 * offset * offset);
            if (rand() < rate * hoursPerTick * scale)
                spawnTrip(room, demand.kind);
        }
    }
}

// another occupied floor in the building, for trips inside it
export function randomOtherFloor(floor)
{
    let other = floor;
    for (let tries = 6; tries-- && other === floor;)
        other = randInt(1, building.floors);
    return other === floor ? 0 : other;
}

export function spawnTrip(room, kind)
{
    const roomX = room.column.x + rand(1, ROOM_W - 1);
    const lobbyDoorX = ()=> rand() < .5 ? building.left + .8 : building.right - .8;
    const otherRoomX = ()=> randPick(roomColumns()).x + rand(1, ROOM_W - 1);

    let originFloor, destFloor, startX, exitX;
    if (kind === 'in')
    {
        originFloor = 0, destFloor = room.floor;
        startX = lobbyDoorX(), exitX = roomX;
    }
    else if (kind === 'out')
    {
        originFloor = room.floor, destFloor = 0;
        startX = roomX, exitX = lobbyDoorX();
    }
    else if (kind === 'visit')
    {
        originFloor = rand() < .5 ? 0 : randomOtherFloor(room.floor), destFloor = room.floor;
        startX = originFloor ? otherRoomX() : lobbyDoorX(), exitX = roomX;
    }
    else // back
    {
        originFloor = room.floor, destFloor = rand() < .5 ? 0 : randomOtherFloor(room.floor);
        startX = roomX, exitX = destFloor ? otherRoomX() : lobbyDoorX();
    }
    if (originFloor === destFloor)
        return;

    const vip = rand() < TENANT_TYPES[room.type].vip && (run.vipsArrived || run.day > 1);
    new Person(startX, originFloor, destFloor, room, room.type, vip, exitX);
}
