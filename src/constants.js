/*
    Vator Master - tuning data
    Everything a designer is likely to tweak lives here: geometry, day timing,
    tenants and their demand, the upgrade catalog, and review text.
*/

import { min } from 'littlejsengine';
import { upgradeLevel } from './state.js';

///////////////////////////////////////////////////////////////////////////////
// World geometry, in world units (a person is about 1.2 tall)

export const FLOOR_H     = 3;      // floor to floor height
export const SLAB        = .24;    // floor thickness, it hangs down from the floor line
export const ROOM_H      = FLOOR_H - SLAB; // what shows of a room between two slabs
export const ROOM_W      = 7;      // width of one rentable room
export const LANE_W      = 2.1;    // width of one cab lane in a shaft
export const CAB_W       = 1.8;
export const CAB_H       = 2.45;
export const WALK_SPEED  = 2.4;    // units per second
export const MAX_LANES   = 3;      // cabs per shaft
export const MAX_SHAFTS  = 3;
export const MAX_FLOORS  = 30;

///////////////////////////////////////////////////////////////////////////////
// Day timing

export const DAY_START_HOUR = 7;
export const DAY_END_HOUR   = 19;
export const DAY_SECONDS    = 150;  // real seconds in a working day at normal speed
export const CLOSING_GRACE  = 14;   // seconds after closing time to finish the last trips
export const RUSH_HOURS     = [[7.5, 10], [11.5, 14], [16.5, 19]]; // from and to, as marked on the day bar

///////////////////////////////////////////////////////////////////////////////
// Economy and rating

export const START_MONEY   = 120;
export const START_RATING  = 3.5;
export const VIP_FEE_MULT  = 6;     // a VIP pays this many times their tenant's fee
export const VIP_INFLUENCE = 3.5;    // a VIP review moves the building rating this much more
export const RATING_RATE   = .01;   // how far one review moves the rating
export const MAX_STRIKES   = 3;     // board warnings before you are fired
export const MAX_FEED      = 40;    // reviews kept on the phone

// lowest building rating the board accepts at the end of a given day
export const ratingFloorForDay = (day)=> min(1.8 + day * .07, 3.4);

// star rating to share of the fee actually tipped through the app
export const PAY_BY_STARS = [0, 0, .7, 1.6, 2.6, 3.9]; // index is whole stars, values between are blended

///////////////////////////////////////////////////////////////////////////////
// Tenants
//
// demand entries give the trips a room makes in one day, as a bell around an hour:
//   in    - arrives from the lobby, goes to this room
//   out   - leaves this room, goes to the lobby
//   visit - comes from anywhere else in the building to this room
//   back  - leaves this room to anywhere else in the building
// patience is how many seconds someone will stand at the doors before taking the stairs
// vip is the chance that any one trip is a VIP

export const TENANT_TYPES =
{
    apartment:
    {
        label: 'Apartments', fee: 4, patience: 34, vip: 0, wall: '#e6cfa6',
        outfits: ['#5f86b3', '#b36a5f', '#6d9e6f', '#a583b8', '#c9a24f'],
        names: ['Maple Flats', 'Birch Units', 'Cozy Corner', 'Linden Rooms'],
        demand:
        [
            {kind:'out',   hour: 8.5,  width: 1,   trips: 2.4},
            {kind:'back',  hour: 12.5, width: 2,   trips: .6},
            {kind:'in',    hour: 13,   width: 3,   trips: .6},
            {kind:'in',    hour: 17.4, width: 1.1, trips: 2.4},
        ],
    },
    office:
    {
        label: 'Offices', fee: 5, patience: 26, vip: .02, wall: '#c9d6de',
        outfits: ['#3c4a63', '#54606f', '#34505e', '#5c5468'],
        names: ['Dunder & Co.', 'Papertrail Inc.', 'Grid Partners', 'Northside Data'],
        demand:
        [
            {kind:'in',    hour: 8.4,  width: .9,  trips: 3.4},
            {kind:'out',   hour: 12,   width: .6,  trips: .9},
            {kind:'in',    hour: 13,   width: .6,  trips: .9},
            {kind:'out',   hour: 17.2, width: .9,  trips: 3.4},
        ],
    },
    cafe:
    {
        label: 'Cafe', fee: 3, patience: 22, vip: 0, wall: '#e9b98f',
        outfits: ['#c4674a', '#d18b3f', '#5f9a8c', '#8f6fb0'],
        names: ['Daily Grind', 'Bean There', 'Lunch Box', 'Second Cup'],
        demand:
        [
            {kind:'visit', hour: 9,    width: 1,   trips: 1.2},
            {kind:'visit', hour: 12.2, width: .8,  trips: 3.4},
            {kind:'back',  hour: 13.2, width: .9,  trips: 3.4},
            {kind:'back',  hour: 10,   width: 1,   trips: 1.2},
        ],
    },
    gym:
    {
        label: 'Gym', fee: 4, patience: 30, vip: 0, wall: '#b6d6c0',
        outfits: ['#e0625e', '#3fa7a0', '#e5a13c', '#6173c9'],
        names: ['Iron Loft', 'Lift Fit', 'Cardio Deck'],
        demand:
        [
            {kind:'visit', hour: 7.8,  width: .7,  trips: 1.6},
            {kind:'back',  hour: 9,    width: .8,  trips: 1.6},
            {kind:'visit', hour: 17.2, width: .9,  trips: 2},
            {kind:'back',  hour: 18.3, width: .6,  trips: 2},
        ],
    },
    boutique:
    {
        label: 'Boutique', fee: 5, patience: 24, vip: .06, wall: '#e7c3d4',
        outfits: ['#b0578c', '#6a5fb3', '#4f95b0', '#b38a4f'],
        names: ['Velvet & Vine', 'Atelier 9', 'Threadline'],
        demand:
        [
            {kind:'visit', hour: 13.5, width: 2.2, trips: 2.8},
            {kind:'back',  hour: 14.5, width: 2.2, trips: 2.8},
        ],
    },
    startup:
    {
        label: 'Startup', fee: 6, patience: 20, vip: .04, wall: '#cfc6ec',
        outfits: ['#5b4fd1', '#2e9fbf', '#d14f9d', '#48b07a'],
        names: ['Synergr', 'Pivotly', 'Lambda Snacks', 'Disruptr'],
        demand:
        [
            {kind:'in',    hour: 10,   width: 1.4, trips: 3.6},
            {kind:'back',  hour: 13,   width: 2,   trips: 1.4},
            {kind:'out',   hour: 18.4, width: 1,   trips: 3.6},
        ],
    },
    lawFirm:
    {
        label: 'Law Firm', fee: 9, patience: 20, vip: .4, wall: '#8f6f54',
        outfits: ['#23252e', '#2e2b3b', '#33302a'],
        names: ['Stern & Stern', 'Baxter Holt LLP', 'Vance Partners'],
        demand:
        [
            {kind:'in',    hour: 8.8,  width: .9,  trips: 2},
            {kind:'out',   hour: 12.4, width: 1.2, trips: .8},
            {kind:'in',    hour: 14,   width: 1.2, trips: .8},
            {kind:'out',   hour: 17.8, width: .9,  trips: 2},
        ],
    },
    penthouse:
    {
        label: 'Penthouse', fee: 12, patience: 18, vip: .9, wall: '#4c4468',
        outfits: ['#1e1b2b', '#3e2f5b', '#5b1f3a'],
        names: ['The Aurelian', 'Sky Suite', 'The Monarch'],
        demand:
        [
            {kind:'out',   hour: 10,   width: 1.6, trips: 1.4},
            {kind:'in',    hour: 15,   width: 2,   trips: 1},
            {kind:'out',   hour: 17,   width: 1,   trips: .6},
            {kind:'in',    hour: 18.4, width: .6,  trips: 1},
        ],
    },
};

// Building the tower starts as: floor 1 up, [left room, right room]
export const START_TENANTS =
[
    ['cafe',      'apartment'],
    ['office',    'apartment'],
    ['apartment', 'office'],
    ['office',    'apartment'],
    ['apartment', 'apartment'],
];

// The traffic of the first days, one cab has to be able to cope. After these it grows a little each day.
export const EARLY_DEMAND = [.32, .4, .5, .64, .8, 1];

// What the owners do overnight, keyed by the day that is about to start.
export const GROWTH_PLAN =
{
    3:  {floors: 1},
    4:  {vip: true},
    5:  {floors: 1},
    6:  {floors: 1},
    7:  {floors: 1},
    8:  {floors: 1},
    9:  {widen: true},
    11: {floors: 2},
    13: {floors: 2},
    14: {widen: true},
    15: {floors: 2},
};

///////////////////////////////////////////////////////////////////////////////
// Upgrades
//
// Levels are bought in order. stats in progress.js turns levels into numbers.
// needs() hides an upgrade until it makes sense.

export const UPGRADE_CATS =
[
    {id:'cab',    label:'CABS'},
    {id:'floor',  label:'FLOORS & SIGNS'},
    {id:'auto',   label:'AUTOMATION'},
    {id:'bank',   label:'SHAFTS'},
];

export const UPGRADES =
[
    {id:'brakes', cat:'cab', levels:
    [
        {name:'Smoother Brakes',   cost: 90,   desc:'Each stop rattles riders less. Rougher stops cost you stars.'},
        {name:'Soft-Stop Brakes',  cost: 320,  desc:'Stops barely register.'},
        {name:'Mag-Lev Brakes',    cost: 900,  desc:'No stop penalty at all.'},
    ]},
    {id:'cables', cat:'cab', levels:
    [
        {name:'Faster Cables',     cost: 140,  desc:'Cabs travel about 30% faster.'},
        {name:'Steel Core Cables', cost: 420,  desc:'Cabs travel about 70% faster than stock.'},
        {name:'Carbon Cables',     cost: 1100, desc:'Cabs travel over twice as fast as stock.'},
        {name:'Hyper Hoist',       cost: 2600, desc:'Nearly three times stock speed.'},
    ]},
    {id:'doors', cat:'cab', levels:
    [
        {name:'Quick Doors',       cost: 110,  desc:'Doors open and close faster, so stops are shorter.'},
        {name:'Snap Doors',        cost: 380,  desc:'Doors are hardly a delay at all.'},
    ]},
    {id:'capacity', cat:'cab', levels:
    [
        {name:'Roomier Cabs',      cost: 180,  desc:'Carry 6 riders instead of 4.'},
        {name:'Large Cabs',        cost: 520,  desc:'Carry 8 riders.'},
        {name:'Freight Frames',    cost: 1200, desc:'Carry 10 riders.'},
        {name:'Double Deck Fit',   cost: 2500, desc:'Carry 12 riders.'},
    ]},
    {id:'comfort', cat:'cab', levels:
    [
        {name:'Elevator Music',    cost: 130,  desc:'Rides feel 20% shorter. The bossa nova is doing a lot.'},
        {name:'Climate & Carpet',  cost: 600,  desc:'Rides feel nearly 40% shorter, and crowding bothers VIPs less.'},
    ]},
    {id:'signs', cat:'floor', levels:
    [
        {name:'Call Arrows',        cost: 70,  desc:'Waiting people show which way they are headed. Waits feel 12% shorter.'},
        {name:'Destination Boards', cost: 420, desc:'Waiting people show their exact floor. Waits feel 24% shorter.'},
    ]},
    {id:'lobby', cat:'floor', levels:
    [
        {name:'Hallway Mirrors',   cost: 110,  desc:'People complain less when they can look at themselves. Patience +20%.'},
        {name:'Waiting Benches',   cost: 380,  desc:'Patience +45% in all.'},
    ]},
    {id:'lanterns', cat:'floor', needs: ()=> upgradeLevel('signs') >= 1, levels:
    [
        {name:'Direction Lanterns', cost: 260, desc:'People only board a cab already going their way, so no one rides the wrong way.'},
    ]},
    {id:'display', cat:'floor', needs: ()=> upgradeLevel('signs') >= 1, levels:
    [
        {name:'Wait Displays',     cost: 520,  desc:'A wait time on every floor. Waits feel another 15% shorter.'},
    ]},
    {id:'buttons', cat:'auto', levels:
    [
        {name:'Cab Buttons',       cost: 340,  desc:'Riders press their own floor, and each cab sorts its stops into one sweep.'},
    ]},
    {id:'dispatch', cat:'auto', needs: ()=> upgradeLevel('buttons') >= 1, levels:
    [
        {name:'Auto Dispatch',     cost: 1000, desc:'Cabs can answer hall calls themselves. Switch each one to AUTO in the CONTROL tab.'},
    ]},
    {id:'group', cat:'auto', needs: ()=> upgradeLevel('dispatch') >= 1, levels:
    [
        {name:'Group Control',     cost: 1700, desc:'Auto cabs in a shaft share calls, so two never chase the same person.'},
    ]},
    {id:'tuning', cat:'auto', needs: ()=> upgradeLevel('dispatch') >= 1, levels:
    [
        {name:'Algorithm Tuning',  cost: 650,  desc:'Set call priority, parking, door hold and per-cab zones in the CONTROL tab.'},
    ]},
    {id:'addCab', cat:'bank', repeat: true, levels:
    [
        {name:'Add a Cab', cost: 450, desc:'Cheap capacity in a lane of an existing shaft. Same queue, same walk. Adds to daily bills.'},
    ]},
    {id:'addShaft', cat:'bank', repeat: true, levels:
    [
        {name:'Sink a New Shaft', cost: 2200, desc:'A new shaft with one cab at the far side of the tower: shorter walks and a second queue, but it adds rooms and high bills.'},
    ]},
];

export const MAINTENANCE = {base: 15, perFloor: 5, perCab: 14, perShaft: 30};

///////////////////////////////////////////////////////////////////////////////
// Clientele policy, the pros and cons choice about who the building is for

export const POLICIES =
[
    {
        id: 'equal', name: 'Equal', desc: 'Everyone pays and waits by the same rules.',
        vipPay: 1, vipInfluence: 1, vipPatience: 1, regPay: 1, regPatience: 1,
    },
    {
        id: 'concierge', name: 'Concierge',
        desc: 'VIPs pay 60% more and wait longer, but their reviews count more, and everyone else pays 20% less and is quicker to quit.',
        vipPay: 1.6, vipInfluence: 1.5, vipPatience: 1.25, regPay: .8, regPatience: .85,
    },
    {
        id: 'people', name: 'People First',
        desc: 'Regulars pay 25% more and stay calmer. VIPs pay 40% less and lose patience sooner, but their reviews count less.',
        vipPay: .6, vipInfluence: .5, vipPatience: .8, regPay: 1.25, regPatience: 1.1,
    },
];
export const POLICY_SWITCH_COST = 100;

///////////////////////////////////////////////////////////////////////////////
// Levels for the picker, the first is the real start of the game. Leave out a field for the
// standard value. Each is a tower part way through a game, and the growth plan carries on from its day.
//   day, money, floors, widen (times the tower has annexed its neighbors), shafts, cabs (in total),
//   levels (upgrade levels by id), auto (every cab starts in AUTO)

export const SCENARIOS =
[
    {
        id: 'dayOne', name: 'Day One',
        desc: 'The real start: 6 floors, one cab, $120.',
    },
    {
        id: 'twoCabs', name: 'Two Cabs',
        desc: 'The same small tower with a second cab to juggle.',
        cabs: 2,
    },
    {
        id: 'growing', name: 'Growing Tower',
        desc: 'Day 4, 9 floors, 2 cabs and the first VIPs.',
        day: 4, money: 600, floors: 9, cabs: 2,
        levels: {signs: 1, brakes: 1, cables: 1, lobby: 1},
    },
    {
        id: 'crunch', name: 'Manual Crunch',
        desc: 'Day 8, 13 floors, a wide tower, and 3 cabs still run by hand.',
        day: 8, money: 1500, floors: 13, widen: 1, cabs: 3,
        levels: {signs: 1, brakes: 2, cables: 2, capacity: 2, lobby: 1, comfort: 1, doors: 1, buttons: 1},
    },
    {
        id: 'automation', name: 'Automation Lab',
        desc: 'Day 10, 15 floors, 3 auto cabs with tuning unlocked.',
        day: 10, money: 3000, floors: 15, widen: 1, cabs: 3, auto: true,
        levels: {signs: 2, brakes: 2, cables: 2, capacity: 2, lobby: 2, comfort: 1, doors: 1, buttons: 1, dispatch: 1, group: 1, tuning: 1, lanterns: 1},
    },
    {
        id: 'skyline', name: 'Skyline',
        desc: 'Day 15, 26 floors, 3 shafts and 6 auto cabs. Late game stress test.',
        day: 15, money: 6000, floors: 26, widen: 2, shafts: 3, cabs: 6, auto: true,
        levels: {signs: 2, brakes: 3, cables: 4, capacity: 3, lobby: 2, comfort: 2, doors: 2, buttons: 1, dispatch: 1, group: 1, tuning: 1, lanterns: 1, display: 1},
    },
];

///////////////////////////////////////////////////////////////////////////////
// Colors for cabs, cycled as cabs are added

export const CAB_COLORS = ['#ffd166', '#7bdff2', '#f7a6c4', '#b5e48c', '#cdb4ff', '#ffad7a', '#9ad1ff', '#e9edc9'];
export const CAB_LETTERS = 'ABCDEFGHIJKL';

///////////////////////////////////////////////////////////////////////////////
// The app's reviews

export const FIRST_NAMES = ['Dana','Marcus','Priya','Tom','Lena','Omar','Jules','Ana','Kit','Noor','Sam','Hugo','Ivy','Raj','Mei','Cole','Tess','Ravi','Gwen','Abe','Zoe','Luis','Nell','Theo'];
export const LAST_INITIALS = 'ABCDEFGHJKLMNPRSTVWZ';

export const REVIEW_TEXT =
{
    fast:    ['Barely had to wait!', 'Door to door in no time.', 'Now THAT is an elevator.', 'Smooth. Fast. Perfect.', 'Honestly impressed.'],
    fine:    ['Got me there.', 'No complaints.', 'Decent ride.', 'Fine, I guess.', 'It is an elevator.'],
    slow:    ['Took a while.', 'Late for my meeting again.', 'What is the holdup?', 'Could be quicker.', 'I aged in that lobby.'],
    awful:   ['Unacceptable wait.', 'Writing to management.', 'I could have climbed it faster.', 'Never again. (I live here.)', 'Who runs this thing?'],
    rough:   ['My coffee is on my shirt.', 'Those stops!', 'Every stop rattled my teeth.', 'Feels like a bus.'],
    crowded: ['Packed like sardines.', 'Too many elbows.', 'Did not pay for this crowd.'],
    wrong:   ['Went the wrong way first?!', 'Toured the whole building.', 'Why did we go UP?'],
    quit:    ['Took the stairs. Thanks for nothing.', 'Gave up and walked.', 'Stairs it is. One star.', 'Waited forever. Left.'],
    vipGood: ['Acceptable service. Consider my lease renewed.', 'My assistant will send a note of thanks.', 'Finally, someone competent.'],
    vipBad:  ['My lawyers will hear about this.', 'Do you know who I am?', 'I am reconsidering this lease.'],
};
