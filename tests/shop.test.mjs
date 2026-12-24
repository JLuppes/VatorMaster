import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addRider, constants, game, progress, quietRandom, setLevels, state } from './helpers.mjs';

const upgrade = (id) => constants.UPGRADES.find((up) => up.id === id);
const addCab = upgrade('addCab'), addShaft = upgrade('addShaft');
quietRandom();
game.initSave();

function start()
{
    game.startRun(constants.SCENARIOS[0]);
    state.run.money = 1e5;
}

function buy(up, count = 1)
{
    while (count--)
        assert.equal(progress.buyUpgrade(up), true);
}

function assertBlocked(up, reason)
{
    const { money, pending } = state.run, waiting = [...pending];
    assert.equal(progress.upgradeBlocked(up), reason);
    assert.equal(progress.buyUpgrade(up), false);
    assert.equal(state.run.money, money);
    assert.deepEqual(state.run.pending, waiting);
}

test('cabs are sold until every lane is spoken for, and a shaft on order makes room', () =>
{
    start();
    buy(addCab, constants.MAX_LANES - 1);
    assertBlocked(addCab, 'All lanes full');
    buy(addShaft);
    buy(addCab, constants.MAX_LANES - 1);
    assertBlocked(addCab, 'All lanes full');

    game.finishDay();
    assert.deepEqual(state.building.shafts.map((shaft) => shaft.cabCount), [constants.MAX_LANES, constants.MAX_LANES]);
    assert.equal(state.cabs.length, constants.MAX_LANES * 2);
});

test('a tower holds three shafts, counting the ones on order', () =>
{
    start();
    buy(addShaft, 2);
    assertBlocked(addShaft, 'Tower is full');
    game.finishDay();
    assert.equal(state.building.shafts.length, 3);
    assertBlocked(addShaft, 'Tower is full');
});

test('each cab and shaft costs more than the last', () =>
{
    start();
    for (const [up, rise] of [[addCab, 400], [addShaft, 1800]])
    {
        const cost = progress.upgradeCost(up), { money } = state.run;
        buy(up);
        assert.equal(state.run.money, money - cost);
        assert.equal(progress.upgradeCost(up), cost + rise);
    }
});

test('an upgrade leaves the shop once its last level is owned', () =>
{
    start();
    for (const up of constants.UPGRADES.filter(({ repeat }) => !repeat))
    {
        // the other upgrades meet whatever it needs
        setLevels({ signs: 1, buttons: 1, dispatch: 1, [up.id]: up.levels.length - 1 });
        assert.equal(progress.upgradeVisible(up), true, up.id);
        buy(up);
        assert.equal(progress.upgradeVisible(up), false, up.id);
    }
});

test('each policy sets what VIPs and regulars pay and how much they count', () =>
{
    // the pay and rating change of a perfect trip, always from the same rating
    const review = (policy, vip) =>
    {
        game.startRun(constants.SCENARIOS[0]);
        Object.assign(state.run, { policy, rating: 3 });
        progress.submitReview(addRider(0, 3, { vip, type: 'penthouse' }), false, true);
        return { pay: state.run.feed[0].pay, change: state.run.rating - 3 };
    };
    const regular = review(0, false), vip = review(0, true);
    assert.ok(regular.change > 0 && vip.change > regular.change && vip.pay > regular.pay);

    constants.POLICIES.forEach((policy, i) =>
    {
        // pay is in whole dollars, so it can be one off
        const near = (actual, expected, slack, what) =>
            assert.ok(Math.abs(actual - expected) <= slack, `${policy.name} ${what}: ${actual} is not ${expected}`);
        near(review(i, false).pay, regular.pay * policy.regPay, 1, 'regular pay');
        near(review(i, true).pay, vip.pay * policy.vipPay, 1, 'VIP pay');
        near(review(i, false).change, regular.change, 1e-9, 'regular influence');
        near(review(i, true).change, vip.change * policy.vipInfluence, 1e-9, 'VIP influence');
    });
});
