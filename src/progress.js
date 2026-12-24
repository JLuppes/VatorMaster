/*
    Vator Master - run state and economy
    The run object, upgrade levels turned into gameplay stats, reviews and payouts,
    and the end of day books.
*/

import { abs, clamp, lerp, particleEffect, randPick, vec2 } from 'littlejsengine';
import { building, cabs, gameState, run, setRun, sfx, stats, upgradeLevel } from './state.js';
import {
    MAINTENANCE, MAX_LANES, MAX_STRIKES, PAY_BY_STARS, POLICIES, RATING_RATE, ratingFloorForDay,
    REVIEW_TEXT, START_MONEY, START_RATING, TENANT_TYPES, VIP_FEE_MULT, VIP_INFLUENCE,
} from './constants.js';
import { addFloors, buildingCabCount, roomColumns, setTenant, widenBuilding } from './building.js';
import { FloatText } from './people.js';
import { applyPendingConstruction } from './cabs.js';
import { phoneNotifyReview } from './phone.js';

export function newRun()
{
    setRun({
        day:          1,
        money:        START_MONEY,
        rating:       START_RATING,
        strikes:      0,
        levels:       {},
        boughtCabs:   0,
        boughtShafts: 0,
        pending:      [],         // structural purchases waiting for tonight
        policy:       0,          // index into POLICIES
        priority:     0,          // auto cabs: 0 nearest, 1 longest wait, 2 VIP first
        parking:      0,          // idle auto cabs: 0 stay, 1 lobby, 2 middle
        dwell:        1,          // door hold: 0 short, 1 normal, 2 long
        vipsArrived:  false,
        totalEarned:  0,
        feed:         [],         // newest first
        report:       undefined,  // last end of day report
        news:         [],         // what changed overnight
    });
    resetDayStats();
    computeStats();
}

export function resetDayStats()
{
    run.today = {trips: 0, quits: 0, starSum: 0, income: 0, vipTrips: 0, vipStarSum: 0, waitSum: 0, best: undefined, worst: undefined};
}

export function computeStats()
{
    const L = upgradeLevel;
    stats.speed      = [2.7, 3.5, 4.6, 5.8, 7.5][L('cables')];
    stats.accel      = stats.speed * 1.5;
    stats.jolt       = [.2, .11, .05, 0][L('brakes')];
    stats.doorTime   = [.7, .48, .3][L('doors')];
    stats.capacity   = [4, 6, 8, 10, 12][L('capacity')];
    stats.rideFactor = [1, .8, .62][L('comfort')];
    stats.waitFactor = [1, .88, .76][L('signs')] * (L('display') ? .85 : 1);
    stats.patience   = [1, 1.2, 1.45][L('lobby')];
    stats.arrows     = L('signs') >= 1;
    stats.destBoards = L('signs') >= 2;
    stats.lanterns   = L('lanterns') >= 1;
    stats.display    = L('display') >= 1;
    stats.mirrors    = L('lobby') >= 1;
    stats.benches    = L('lobby') >= 2;
    stats.music      = L('comfort') >= 1;
    stats.buttons    = L('buttons') >= 1;
    stats.dispatch   = L('dispatch') >= 1;
    stats.group      = L('group') >= 1;
    stats.tuning     = L('tuning') >= 1;
    stats.boardTime  = .2;
    stats.minDwell   = [.25, .6, 1.4][stats.tuning ? run.dwell : 1];
}

export const currentPolicy = ()=> POLICIES[run.policy];

// move a new run and its small tower on to where a level starts, run once they both exist
export function applyScenario(scenario)
{
    run.scenario = scenario;
    run.startDay = run.day = scenario.day || 1;
    run.money = scenario.money ?? START_MONEY;
    run.levels = {...scenario.levels};
    run.vipsArrived = run.day > 3;
    computeStats();

    if (scenario.floors)
        addFloors(scenario.floors - building.floors);
    for (let i = scenario.widen || 0; i--;)
        widenBuilding();
    if (run.vipsArrived)
    {
        const top = building.floors - 1;
        setTenant(roomColumns()[0].cells[top], 'penthouse');
    }

    // the rest of the tower goes through the same construction as a purchase
    const shafts = scenario.shafts || 1, totalCabs = scenario.cabs || 1;
    run.pending = [...Array(shafts - 1).fill('addShaft'), ...Array(totalCabs - shafts).fill('addCab')];
    applyPendingConstruction();
    if (scenario.auto)
        for (const cab of cabs)
            cab.config.mode = 'auto';
}

///////////////////////////////////////////////////////////////////////////////
// Upgrade shop

export function upgradeNextLevel(up)
{
    // repeat upgrades use their one level forever, with a rising price
    return up.repeat ? up.levels[0] : up.levels[upgradeLevel(up.id)];
}

export function upgradeCost(up)
{
    const level = upgradeNextLevel(up);
    if (!level)
        return 0;
    if (up.id === 'addCab')
        return level.cost + run.boughtCabs * 400;
    if (up.id === 'addShaft')
        return level.cost + run.boughtShafts * 1800;
    return level.cost;
}

// can this be bought at all right now, ignoring the price? a reason string if it cannot
export function upgradeBlocked(up)
{
    if (up.id === 'addCab')
    {
        const pendingCabs = run.pending.filter(id=> id === 'addCab').length;
        const free = building.shafts.reduce((sum, s)=> sum + MAX_LANES - s.cabCount, 0);
        const pendingShafts = run.pending.filter(id=> id === 'addShaft').length;
        if (pendingCabs >= free + pendingShafts * (MAX_LANES - 1))
            return 'All lanes full';
    }
    if (up.id === 'addShaft' && building.shafts.length + run.pending.filter(id=> id === 'addShaft').length >= 3)
        return 'Tower is full';
    return '';
}

export const upgradeVisible = (up)=> (!up.needs || up.needs()) && !!upgradeNextLevel(up);

export function buyUpgrade(up)
{
    const cost = upgradeCost(up);
    if (run.money < cost || upgradeBlocked(up))
        return false;

    run.money -= cost;
    if (up.repeat)
    {
        up.id === 'addCab' ? ++run.boughtCabs : ++run.boughtShafts;
        run.pending.push(up.id);

        // with nobody in the building the crew can work right away
        if (gameState === 'night')
            applyPendingConstruction();
    }
    else
    {
        run.levels[up.id] = upgradeLevel(up.id) + 1;
        computeStats();
    }
    sfx.buy.play();
    return true;
}

///////////////////////////////////////////////////////////////////////////////
// Reviews and payment

export function payShareForStars(stars)
{
    const whole = clamp(Math.floor(stars), 0, 4);
    return lerp(PAY_BY_STARS[whole], PAY_BY_STARS[whole + 1], stars - whole);
}

// the pay multiplier for the building's reputation: .8 at 1 star to 1.25 at 5 stars
export const reputationPay = ()=> lerp(.8, 1.25, (run.rating - 1) / 4);

// a person finished their trip (or gave up), work out the stars and pay them out
export function submitReview(person, quit, silent)
{
    const policy = currentPolicy();
    const tenant = TENANT_TYPES[person.tenantType];
    const floorsTravelled = abs(person.dest - person.origin);

    let stars = 1, reason = 'quit';
    if (!quit)
    {
        // how long it felt, compared to what this person thinks is reasonable
        const felt = person.waited * stats.waitFactor + .5 * person.rideTime * stats.rideFactor;
        const expected = person.patience + .5 * floorsTravelled;
        const crowd = person.vip && person.peakCrowd > 3 ?
            (person.peakCrowd - 3) * (upgradeLevel('comfort') >= 2 ? .08 : .18) : 0;
        stars = 5.3 - 3.4 * felt / expected - person.jolts * stats.jolt - crowd;
        stars = clamp(stars, 1, 5);

        // what the comment is about
        if (person.wentWrongWay && stars < 4)
            reason = 'wrong';
        else if (person.jolts * stats.jolt > .5 && stars < 4)
            reason = 'rough';
        else if (crowd > .3)
            reason = 'crowded';
        else
            reason = stars >= 4.2 ? 'fast' : stars >= 3 ? 'fine' : stars >= 2 ? 'slow' : 'awful';
    }

    // money is paid per review
    const feeMult = person.vip ? VIP_FEE_MULT * policy.vipPay : policy.regPay;
    const pay = quit ? 0 : Math.round(tenant.fee * feeMult * payShareForStars(stars) * reputationPay());

    // reviews move the building rating, VIPs by much more
    const influence = person.vip ? VIP_INFLUENCE * policy.vipInfluence : 1;
    run.rating = clamp(run.rating + (stars - run.rating) * RATING_RATE * influence, 1, 5);

    run.money += pay;
    run.totalEarned += pay;
    const today = run.today;
    today.income += pay;
    today.starSum += stars;
    today.waitSum += person.waited;
    quit ? ++today.quits : ++today.trips;
    if (person.vip)
    {
        ++today.vipTrips;
        today.vipStarSum += stars;
    }

    if (person.room)
    {
        person.room.starSum += stars;
        ++person.room.reviews;
    }

    // the app feed
    const textKey = person.vip && reason !== 'quit' ? (stars >= 3.5 ? 'vipGood' : stars < 2.5 ? 'vipBad' : reason) : reason;
    const review =
    {
        name:  person.name,
        vip:   person.vip,
        stars,
        pay,
        text:  randPick(REVIEW_TEXT[textKey]),
        where: tenant.label,
    };
    run.feed.unshift(review);
    run.feed.length > 40 && run.feed.pop();
    if (!today.best || stars > today.best.stars)
        today.best = review;
    if (!today.worst || stars < today.worst.stars)
        today.worst = review;
    phoneNotifyReview(review);

    if (silent)
        return;

    // floating feedback in the tower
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
// End of the day books

export const dailyBills = ()=> Math.round(MAINTENANCE.base + MAINTENANCE.perFloor * building.floors +
    MAINTENANCE.perCab * buildingCabCount() + MAINTENANCE.perShaft * (building.shafts.length - 1));

export function makeDayReport()
{
    const today = run.today;
    const reviews = today.trips + today.quits;
    const bills = dailyBills();
    run.money -= bills;

    const floorRating = ratingFloorForDay(run.day);
    const lowRating = run.rating < floorRating;
    const broke = run.money < 0;
    const goodDay = run.rating >= 4.2 && !broke;
    if (lowRating || broke)
        ++run.strikes;
    else if (goodDay && run.strikes)
        --run.strikes;

    run.report =
    {
        day:         run.day,
        trips:       today.trips,
        quits:       today.quits,
        income:      today.income,
        bills,
        net:         today.income - bills,
        avgStars:    reviews ? today.starSum / reviews : 0,
        avgWait:     reviews ? today.waitSum / reviews : 0,
        vipTrips:    today.vipTrips,
        vipStars:    today.vipTrips ? today.vipStarSum / today.vipTrips : 0,
        best:        today.best,
        worst:       today.worst,
        floorRating,
        lowRating,
        broke,
        goodDay:     goodDay && run.strikes >= 0,
        struck:      lowRating || broke,
        fired:       run.strikes >= MAX_STRIKES,
    };
}
