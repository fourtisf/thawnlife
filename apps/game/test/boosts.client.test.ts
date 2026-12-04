/**
 * M10 client: combat boosts in local play (bought with gems, used, saved with the city, counted in
 * the Chief's hits and in world battles), their view models, and online the optimistic intent with
 * an Idempotency-Key.
 */
import { describe, expect, it } from 'vitest';
import { CITY, t } from '@thawline/content';
import { mulberry32, worldBonus } from '@thawline/shared';
import { boostItemViews, runningBoostViews } from '../src/hud/boost-model';
import { LocalArmyPort } from '../src/net/army-port';
import { useSkill } from '../src/sim/actions';
import { chiefMul } from '../src/sim/army';
import { City } from '../src/sim/city';
import { nullPresenter, type Presenter } from '../src/sim/presenter';
import { restore, snapshot } from '../src/sim/save';
import { spawnWolf } from '../src/sim/systems';

const T0 = 1_780_000_000_000;
const H = 3_600_000;

function setup() {
  const toasts: string[] = [];
  const fx: Presenter = { ...nullPresenter(), toast: (h) => void toasts.push(h) };
  const c = new City(99, fx, 'production');
  const clock = { now: T0 };
  c.now = () => clock.now;
  const port = new LocalArmyPort(c, () => undefined, mulberry32(1));
  return { c, toasts, clock, port };
}

describe('combat boosts, local play', () => {
  it('buy with gems, use, and refuse with a toast', () => {
    const { c, toasts, port } = setup();
    c.gems = 700;
    expect(port.act({ t: 'boosts.buy', id: 'banner', n: 1 })).toEqual({ id: 'banner', held: 1 });
    expect(c.gems).toBe(100);
    expect(port.act({ t: 'boosts.buy', id: 'banner', n: 1 })).toBeNull();
    expect(toasts.at(-1)).toBe(t('net.error.not_enough_gems'));
    expect(port.act({ t: 'boosts.use', id: 'horn' })).toBeNull();
    expect(toasts.at(-1)).toBe(t('net.error.boost_none'));
    expect(port.act({ t: 'boosts.use', id: 'banner' })).toMatchObject({
      kind: 'atk',
      v: 0.25,
      until: T0 + 4 * H,
    });
    expect(c.army.items).toEqual({});
  });

  it('count in world battles and in the Chief hits while they run', () => {
    const { c, clock } = setup();
    c.army.items = { banner: 1, fury: 1 };
    const base = worldBonus({ ironLv: 0, now: clock.now }, c.army, c.world, null);
    const port = new LocalArmyPort(c, () => undefined, mulberry32(1));
    port.act({ t: 'boosts.use', id: 'banner' });
    port.act({ t: 'boosts.use', id: 'fury' });
    expect(worldBonus({ ironLv: 0, now: clock.now }, c.army, c.world, null).atk - base.atk).toBeCloseTo(
      0.25,
      12,
    );
    expect(chiefMul(c)).toBeCloseTo(1.5, 12);
    spawnWolf(c, c.dens[0]!);
    const e = c.enemies.at(-1)!;
    e.x = c.P.x + 20;
    e.y = c.P.y;
    e.hp = e.maxhp = 1000;
    useSkill(c, 'flare');
    expect(1000 - e.hp).toBeCloseTo(CITY.skills.flare.dmg * 1.5, 9);
    clock.now += H;
    expect(chiefMul(c)).toBe(1);
    expect(worldBonus({ ironLv: 0, now: clock.now }, c.army, c.world, null).atk - base.atk).toBeCloseTo(
      0.25,
      12,
    );
  });

  it('items and running boosts survive a save and load; an old save loads with none', () => {
    const { c } = setup();
    c.army.items = { horn: 3 };
    c.army.boosts = { hp: { v: 0.1, until: T0 + H } };
    const snap = JSON.parse(JSON.stringify(snapshot(c))) as ReturnType<typeof snapshot>;
    const d = restore(snap, nullPresenter()).city;
    expect(d.army.items).toEqual({ horn: 3 });
    expect(d.army.boosts).toEqual({ hp: { v: 0.1, until: T0 + H } });
    const old = snap.army as unknown as Record<string, unknown>;
    delete old.items;
    delete old.boosts;
    const o = restore(snap, nullPresenter()).city;
    expect(o.army.items).toEqual({});
    expect(o.army.boosts).toEqual({});
  });
});

describe('boost view models', () => {
  it('shop cards: price, held, why USE is off', () => {
    const A = { items: { horn: 2, ward: 1 }, boosts: { atk: { v: 0.25, until: T0 + H } } };
    const v = boostItemViews(A, 500, T0);
    const horn = v.find((x) => x.id === 'horn')!;
    expect(horn).toMatchObject({ held: 2, canUse: false, useBlock: 'stronger', canBuy: true, gems: 150 });
    expect(horn.effect).toBe(t('boost.effect', { kind: t('boost.kind.atk'), pct: '10', time: '1h 00m' }));
    expect(v.find((x) => x.id === 'ward')).toMatchObject({ canUse: true, useBlock: null });
    expect(v.find((x) => x.id === 'banner')).toMatchObject({
      held: 0,
      canUse: false,
      useBlock: 'none',
      canBuy: false,
    });
  });

  it('running boosts with the time left, gone once they end', () => {
    const A = { boosts: { chief: { v: 0.5, until: T0 + 1800_000 } } };
    const r = runningBoostViews(A, T0);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ kind: 'chief', short: '+50%' });
    expect(r[0]!.line).toBe(t('boost.left', { kind: t('boost.kind.chief'), pct: '50', time: r[0]!.left }));
    expect(runningBoostViews(A, T0 + 1800_000)).toEqual([]);
  });
});
