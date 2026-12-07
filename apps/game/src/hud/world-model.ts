/**
 * Pure view-models for the world screens (M4): the map's pickable objects, the info card, the
 * march list and dialog, mail, battle reports, the frontier story and the codex. Derived from the
 * shared world rules; no DOM, unit-tested headless.
 */
import { GAME_DATA, PVP, WORLD, dataText, en, t, type I18nKey } from '@thawline/content';
import {
  FISH,
  TROOP_TYPES,
  aggregate,
  armyPower,
  beastArmy,
  beastReward,
  busyHeroes,
  chapterState,
  fishOdds,
  gatherLoad,
  marchCap,
  marchProgress,
  marchRemain,
  nodeLeft,
  objDef,
  objUp,
  ownedHeroes,
  pickTroops,
  setDone,
  siteId,
  threat,
  titanArmy,
  troopCount,
  typeCount,
  worldBonus,
  type BattleReport,
  type ChapterState,
  type CityTile,
  type HeroId,
  type MailCat,
  type MailWire,
  type MarchKind,
  type MarchWire,
  type RallyWire,
  type RivalDef,
  type ScoutReport,
  type SiteDef,
  type Threat,
  type TroopType,
  type Troops,
  type TypeCounts,
  type WireReward,
  type WorldData,
  type WorldObj,
} from '@thawline/shared';
import type { ArtifactId, ArtifactSetId, BeastKind, NodeKind } from '@thawline/content';
import type { City } from '../sim/city';
import type { WorldInfo } from '../sim/world';
import { campLv } from '../sim/army';
import { leadBonus } from './army-model';
import { esc, fmtDec, fmtHours, fmtMin, fmtN, fmtT, ic } from './format';
import { power } from './model';
import { cityCard, homePvp, rivalCard, shieldAction, whoName } from './pvp-model';

/** Other chiefs' cities on the state map (their banners and card icons). */
export const CITY_COL = '#8fd3ff';

/** Translate a key that is built at run time (unknown keys fall back to the key itself). */
export function tk(key: string, vars?: Record<string, string | number>): string {
  return key in en ? t(key as I18nKey, vars) : key;
}

// ------------------------------------------------------------------ names

export const nodeName = (n: NodeKind | string): string => tk('world.node.' + n);
export const beastName = (b: BeastKind | string): string => tk('world.beast.' + b);
export const beastTip = (b: BeastKind | string): string => tk(`world.beast.${b}.tip`);
export const chapterTitle = (ch: number): string => tk(`story.c${ch}.title`);
export const artName = (id: string): string => tk('art.' + id);
export const setName = (s: string): string => tk('art.set.' + s);
export const setBonus = (s: string): string => tk(`art.set.${s}.bonus`);
export const fishName = (i: number): string => tk('fish.' + i);
export const rarityName = (r: string): string => tk('fish.rarity.' + r);
export const rarityColor = (r: string): string => GAME_DATA.fishing.rarityColors[r] ?? '#9fb0bf';

/** Threat colours: text (card, dialog) and the ring around a beast camp. */
export const THREAT_TEXT: Record<Threat, string> = { easy: '#9ff0c0', even: '#ffe08a', risky: '#ff9cad' };
export const THREAT_RING: Record<Threat, string> = { easy: '#7fe0a0', even: '#ffd27a', risky: '#ff6a7e' };

export const threatHtml = (th: Threat): string =>
  `<span style="color:${THREAT_TEXT[th]}">${esc(t(`world.threat.${th}`))}</span>`;

// ------------------------------------------------------------------ loot

/** Item chips for any wire reward (world loot carries tokens, bait and Chief XP too). */
export function lootHtml(r: WireReward | null | undefined): string {
  if (!r) return '';
  const o: string[] = [];
  const add = (type: string, v: number | undefined) => {
    if (v) o.push(`<span class="it">${ic(type)} ${fmtN(v)}</span>`);
  };
  add('wood', r.w);
  add('coal', r.c);
  add('meat', r.m);
  add('alloy', r.a);
  add('gem', r.g);
  add('tome', r.t);
  add('food', r.pf);
  add('tok', r.tok);
  add('bait', r.bait);
  add('xp', r.xp);
  add('acoin', r.acoin);
  if (r.s5) o.push(`<span class="it">${ic('speed')} ${r.s5}× ${fmtMin(5)}</span>`);
  if (r.s60) o.push(`<span class="it">${ic('speed')} ${r.s60}× ${fmtHours(1)}</span>`);
  if (r.sh)
    for (const [k, n] of Object.entries(r.sh))
      if (n)
        o.push(
          `<span class="it">${ic('shard')} ${n} ${esc(GAME_DATA.heroes[k as HeroId]?.name ?? k)}</span>`,
        );
  return o.join('');
}

/** The fly-out part of a wire reward (resources the HUD pills show). */
export const flyPart = (r: WireReward | null | undefined) =>
  r ? { w: r.w, c: r.c, m: r.m, g: r.g, a: r.a, t: r.t } : null;

// ------------------------------------------------------------------ map objects

export type MapObj =
  | { k: 'home'; id: 'home'; x: number; y: number }
  | { k: 'node' | 'beast' | 'titan' | 'dig'; id: string; x: number; y: number; o: WorldObj }
  | { k: 'site'; id: string; x: number; y: number; ch: number }
  | { k: 'city'; id: string; x: number; y: number; tile: CityTile }
  | { k: 'rival'; id: string; x: number; y: number; r: RivalDef };

export interface MapSource {
  objects(): ReadonlyMap<string, WorldObj>;
  cities(): readonly CityTile[];
  rivals(): readonly RivalDef[];
}

/** Everything the map draws and the player can tap (home last, so it is drawn on top). */
export function mapObjects(info: WorldInfo, D: WorldData, src: MapSource): MapObj[] {
  const out: MapObj[] = [];
  for (const o of src.objects().values()) out.push({ k: o.k, id: o.id, x: o.x, y: o.y, o });
  for (const s of D.sites) out.push({ k: 'site', id: siteId(s.ch), x: s.x, y: s.y, ch: s.ch });
  for (const r of src.rivals()) out.push({ k: 'rival', id: r.id, x: r.x, y: r.y, r });
  for (const tile of src.cities())
    if (!tile.me) out.push({ k: 'city', id: 'city:' + tile.slot, x: tile.x, y: tile.y, tile });
  out.push({ k: 'home', id: 'home', x: info.home.x, y: info.home.y });
  return out;
}

const pickR = (k: MapObj['k']): number =>
  k === 'titan' ? 60 : k === 'rival' || k === 'home' || k === 'city' ? 44 : 30;

/** Prototype `WM.pick`: the nearest object to a tap, within its radius. */
export function pickObj(list: readonly MapObj[], wx: number, wy: number, z: number): MapObj | null {
  let best: MapObj | null = null;
  let bd = (46 / Math.min(1, z)) ** 2;
  for (const o of list) {
    const r = pickR(o.k);
    const dy = o.k === 'titan' ? 30 : 10;
    const d = (wx - o.x) ** 2 + (wy - (o.y - dy)) ** 2;
    if (d < Math.max(bd, r * r) && d < (r + 30) ** 2) {
      bd = d;
      best = o;
    }
  }
  return best;
}

// ------------------------------------------------------------------ marches

/** Explore and Titan rallies are purple (prototype `rally` lines and tokens). */
const purple = (k: MarchKind): boolean => k === 'explore' || k === 'rally';
export const marchColor = (k: MarchKind): string =>
  k === 'gather' || k === 'dig' ? '#3fb0f0' : purple(k) ? '#b48cff' : '#ff8a4a';
export const marchLine = (k: MarchKind): string =>
  k === 'gather' || k === 'dig'
    ? 'rgba(60,170,240,.85)'
    : purple(k)
      ? 'rgba(190,140,255,.9)'
      : 'rgba(255,120,60,.9)';
export const marchGlyph = (k: MarchKind): string =>
  k === 'gather' || k === 'dig' ? '⛏' : purple(k) ? '✦' : '⚔';
const marchCls = (k: MarchKind): string => (k === 'dig' ? 'gather' : purple(k) ? 'rally' : k);

/** Name of a march target (prototype `marchLbl` object part). */
export function targetName(info: WorldInfo, objs: ReadonlyMap<string, WorldObj>, tid: string): string {
  const site = /^site:(\d)$/.exec(tid);
  if (site) return chapterTitle(Number(site[1]));
  const o = objs.get(tid) ?? (info.sectorsX > 1 ? objDef(info.seed, tid) : null);
  if (!o) return '';
  if (o.k === 'node') return `${nodeName(o.t ?? '')} ${t('world.lv', { lv: o.lv })}`;
  if (o.k === 'beast') return `${beastName(o.t ?? '')} ${t('world.lv', { lv: o.lv })}`;
  if (o.k === 'dig') return t('world.dig.name');
  return t('world.titan.name');
}

export interface MarchRow {
  id: string;
  k: MarchKind;
  cls: string;
  glyph: string;
  label: string;
  pct: number;
  remain: string;
  /** RECALL (gather, beast, dig, explore on the way). */
  recall: boolean;
  /** LEAVE: a Titan rally still gathering (`/march/recall` leaves it). */
  leave: boolean;
}

export function marchLabel(m: MarchWire, name: string): string {
  if (m.st === 'rally') return t('rally.st.gather', { t: name });
  const key =
    m.st === 'out'
      ? 'march.st.out'
      : m.st === 'back'
        ? 'march.st.back'
        : m.k === 'dig'
          ? 'march.st.dig'
          : 'march.st.work';
  return t(key, { t: name });
}

export function marchRows(
  info: WorldInfo,
  D: Pick<WorldData, 'marches'>,
  objs: ReadonlyMap<string, WorldObj>,
  now: number,
): MarchRow[] {
  return D.marches.map((m) => ({
    id: m.id,
    k: m.k,
    cls: marchCls(m.k),
    glyph: marchGlyph(m.k),
    label: marchLabel(
      m,
      m.k === 'pvp' && m.who
        ? whoName(m.who)
        : targetName(info, objs, m.tid) || (m.k === 'rally' ? t('world.titan.name') : ''),
    ),
    pct: Math.round(marchProgress(m as never, now) * 100),
    remain: fmtT(marchRemain(m as never, now) / 1000),
    // a rally leaves only while it gathers; once on the road it goes to the end; a raid that
    // reached its target is fighting and comes home with its result
    recall: m.k !== 'rally' && m.st !== 'back' && !(m.k === 'pvp' && now >= m.ta),
    leave: m.k === 'rally' && m.st === 'rally',
  }));
}

/** Seconds of travel from home (prototype `dist / marchSpd()`). */
export const travelSec = (info: WorldInfo, x: number, y: number): number =>
  Math.hypot(x - info.home.x, y - info.home.y) / Math.max(1, info.speed);

// ------------------------------------------------------------------ info card

export type CardIcon =
  | { kind: 'chief' }
  | { kind: 'ic'; ic: string }
  | { kind: 'beast'; t: string }
  | { kind: 'scene'; ch: number }
  | { kind: 'city'; tag: string; col: string };

export interface CardAction {
  a:
    | 'troops'
    | 'town'
    | 'gather'
    | 'attack'
    | 'explore'
    | 'read'
    | 'dig'
    | 'ally'
    | 'rally'
    | 'rallyJoin'
    | 'shield'
    | 'scout'
    | 'raid'
    | 'report';
  label: string;
  cls: 'ember' | 'ghost' | 'ice';
  disabled?: boolean;
  /** A price after the label (Peace Shield gems, scouting meat). */
  cost?: { ic: string; n: number };
}

export interface CardView {
  icon: CardIcon;
  kicker: string;
  title: string;
  info: string;
  /** Plain-text tip (💡 is added by the screen). */
  tip?: string;
  /** Loot preview. */
  loot?: WireReward | null;
  hp?: { pct: number; text: string };
  pill?: { text: string; cls: 'good' | 'bad' };
  /** A status line above the buttons (my city: Peace Shield, protection or none). */
  status?: { text: string; cls: 'good' | 'bad' };
  actions: CardAction[];
  /** A city or rival: the player or rival id SCOUT and RAID go to. */
  target?: string;
  /** Titan: the gathering rally a JOIN RALLY button joins. */
  rallyId?: string;
}

export interface CardInput {
  c: City;
  info: WorldInfo;
  D: WorldData;
  now: number;
  /** Rallies gathering in my alliance (online). */
  rallies?: readonly RallyWire[];
  /** My fresh scout report of a player (online). */
  scout?: (id: string) => ScoutReport | null;
}

/** The rally gathering on a titan, if any. */
export const rallyOn = (
  rallies: readonly RallyWire[] | undefined,
  tid: string,
  now: number,
): RallyWire | null =>
  rallies?.find((r) => r.tid === tid && r.status === 'gather' && r.gatherEndsAt > now) ?? null;

const resName = (n: string): string => tk('world.res.' + n);

/** The info card for a tapped object (prototype `WM.card`, `siteCard`, `digCard`). */
export function cardView(x: CardInput, o: MapObj): CardView {
  const { c, info, D, now } = x;
  const away = t('world.away', { t: fmtT(travelSec(info, o.x, o.y)) });
  const mine = (tid: string) => D.marches.some((m) => m.tid === tid);
  switch (o.k) {
    case 'home': {
      const pv = homePvp(c.pvp, now);
      const tag = c.ally?.id ? c.ally.tag : null;
      const name = c.chiefName.trim() || t('army.profile.defaultName');
      return {
        icon: { kind: 'chief' },
        kicker: t('world.home.kicker', { n: info.stateId }),
        title: tag ? `${name} · [${tag}]` : name,
        info: t('world.home.info', {
          power: fmtN(power(c)),
          troops: fmtN(troopCount(c.army.troops)),
        }),
        ...(pv.tip ? { tip: pv.tip } : {}),
        status: pv.status,
        actions: [
          { a: 'troops', label: t('world.home.troops'), cls: 'ghost' },
          shieldAction(),
          { a: 'town', label: t('world.home.enter'), cls: 'ember' },
        ],
      };
    }
    case 'node': {
      const w = o.o;
      const left = nodeLeft(w, now);
      const here = mine(w.id);
      return {
        icon: { kind: 'ic', ic: w.t === 'meat' ? 'meat' : (w.t ?? 'wood') },
        kicker: t('world.node.kicker', { lv: w.lv }),
        title: nodeName(w.t ?? ''),
        info:
          (left > 0
            ? t('world.node.left', { n: fmtN(left), res: resName(w.t ?? '') })
            : t('world.node.depleted')) +
          ' · ' +
          away,
        ...(here
          ? { pill: { text: t('world.node.here'), cls: 'good' as const } }
          : w.occ
            ? { pill: { text: t('world.node.busy'), cls: 'bad' as const } }
            : {}),
        actions:
          here || w.occ
            ? []
            : [{ a: 'gather', label: t('world.node.gather'), cls: 'ember', disabled: left <= 0 }],
      };
    }
    case 'beast': {
      const w = o.o;
      const up = objUp(w, now);
      const bt = (w.t ?? 'wolf') as BeastKind;
      const ep = armyPower(beastArmy(bt, w.lv));
      const th = threat(armyPower(c.army.troops), ep);
      return {
        icon: { kind: 'beast', t: bt },
        kicker: t('world.beast.kicker', { lv: w.lv }),
        title: beastName(bt),
        info:
          (up
            ? t('world.beast.info', { power: fmtN(ep), threat: t(`world.threat.${th}`) })
            : t('world.beast.cleared')) +
          ' · ' +
          away,
        tip: beastTip(bt),
        loot: beastReward(w.lv),
        actions: [{ a: 'attack', label: t('world.beast.attack'), cls: 'ember', disabled: !up || mine(w.id) }],
      };
    }
    case 'titan': {
      const w = o.o;
      const max = Math.max(1, titanMax(w));
      const hp = Math.min(max, w.hp ?? max);
      const base = {
        icon: { kind: 'beast', t: 'titan' } as const,
        kicker: t('world.titan.kicker', { lv: w.lv }),
        title: t('world.titan.name'),
        hp: { pct: (hp / max) * 100, text: t('world.titan.hp', { hp: fmtN(hp), max: fmtN(max) }) },
      };
      if (!c.ally?.id)
        return {
          ...base,
          info: t('world.titan.desc'),
          actions: [{ a: 'ally', label: t('world.titan.joinFirst'), cls: 'ghost' }],
        };
      const r = rallyOn(x.rallies, w.id, now);
      const inIt = D.marches.some((m) => m.k === 'rally' && (m.tid === w.id || (!!r && m.rid === r.id)));
      if (inIt)
        return {
          ...base,
          info: r
            ? t('rally.gathering', { n: r.members.length, t: fmtT((r.gatherEndsAt - now) / 1000) })
            : t('world.titan.desc'),
          pill: { text: t('rally.mine'), cls: 'good' },
          actions: [],
        };
      if (r)
        return {
          ...base,
          info: t('rally.gathering', { n: r.members.length, t: fmtT((r.gatherEndsAt - now) / 1000) }),
          actions: [{ a: 'rallyJoin', label: t('rally.join'), cls: 'ember' }],
          rallyId: r.id,
        };
      return {
        ...base,
        info: t('world.titan.desc') + ' · ' + away,
        actions: [{ a: 'rally', label: t('world.titan.rally'), cls: 'ember' }],
      };
    }
    case 'site': {
      const st = chapterState(D, o.ch, c.furnace.lvl);
      const lvl = GAME_DATA.story[o.ch]?.furnaceLvl ?? 0;
      const onWay = mine(o.id);
      const infoTxt =
        st === 'done'
          ? t('world.site.done')
          : st === 'ready'
            ? t('world.site.ready')
            : st === 'locked'
              ? t('world.site.locked')
              : st === 'heat'
                ? t('world.site.heat', { lvl })
                : t('world.site.open', { t: fmtT(travelSec(info, o.x, o.y)), n: WORLD.march.scouts });
      const actions: CardAction[] =
        st === 'done' || st === 'ready'
          ? [{ a: 'read', label: t('world.site.read'), cls: 'ember' }]
          : st === 'open' && !onWay
            ? [{ a: 'explore', label: t('world.site.explore'), cls: 'ember' }]
            : [];
      return {
        icon: { kind: 'scene', ch: o.ch },
        kicker: t('world.site.kicker', { n: o.ch + 1 }),
        title: chapterTitle(o.ch),
        info: infoTxt,
        ...(st === 'open' && onWay ? { pill: { text: t('world.site.onWay'), cls: 'good' as const } } : {}),
        actions,
      };
    }
    case 'dig': {
      const w = o.o;
      const up = objUp(w, now) && !w.occ;
      const onWay = mine(w.id);
      return {
        icon: { kind: 'ic', ic: 'gem' },
        kicker: t('world.dig.kicker'),
        title: t('world.dig.name'),
        info: up
          ? t('world.dig.info', { t: fmtT(travelSec(info, o.x, o.y)), n: WORLD.march.scouts })
          : t('world.dig.gone'),
        tip: t('world.dig.tip'),
        ...(onWay ? { pill: { text: t('world.dig.onWay'), cls: 'good' as const } } : {}),
        actions: up && !onWay ? [{ a: 'dig', label: t('world.dig.dig'), cls: 'ember' }] : [],
      };
    }
    case 'city': {
      const tl = o.tile;
      return {
        icon: { kind: 'city', tag: tl.tag ?? tl.name.slice(0, 3).toUpperCase(), col: CITY_COL },
        kicker: t('world.city.kicker', { fl: tl.furnaceLvl }),
        ...cityCard({
          now,
          myArmyPow: armyPower(c.army.troops),
          away,
          tile: tl,
          myTag: c.ally?.id ? c.ally.tag : null,
          scoutAt: c.pvp.scouts[tl.id],
          report: x.scout?.(tl.id) ?? null,
        }),
      };
    }
    case 'rival': {
      const r = o.r;
      return {
        icon: { kind: 'city', tag: r.tag, col: r.col },
        kicker: t('world.rival.kicker', { fl: r.fl }),
        ...rivalCard(c, r, {
          now,
          myArmyPow: armyPower(c.army.troops),
          away,
          scoutAt: c.pvp.scouts[r.id],
        }),
      };
    }
  }
}

const titanMax = (w: WorldObj): number =>
  Math.round(WORLD.titan.hp.base * Math.pow(WORLD.titan.hp.growth, w.lv - 1));

// ------------------------------------------------------------------ march dialog

/** Proportional scale-down when the sliders exceed the march cap (prototype `refresh`). */
export function capCounts(n: TypeCounts, cap: number): TypeCounts {
  const tot = n.shield + n.lance + n.bow;
  if (tot <= cap) return { ...n };
  const sc = cap / tot;
  return {
    shield: Math.floor(n.shield * sc),
    lance: Math.floor(n.lance * sc),
    bow: Math.floor(n.bow * sc),
  };
}

export interface MarchDialogView {
  kind: string;
  title: string;
  travel: string;
  /** "Carry load" (gather) or "Enemy power" (beast). */
  sideLabel: string;
  side: string;
  power: number;
  threat: Threat | null;
  count: string;
  cap: number;
  /** The army as picked: total attack and health, with the lead hero's and sets' bonuses. */
  atk: number;
  hp: number;
  /** Per troop type: how many are picked of how many at home, and their attack and health. */
  rows: { k: TroopType; name: string; n: number; max: number; atk: number; hp: number }[];
  /** The heroes to lead it; `atk`/`hp` are their leader bonus in whole percent. */
  heroes: { id: HeroId; name: string; on: boolean; busy: boolean; atk: number; hp: number }[];
  tip: string | null;
}

/** A raid's target in the march dialog (a city online, a rival in local play). */
export interface RaidDialogTarget {
  /** Player id (online) or rival id (local). */
  id: string;
  x: number;
  y: number;
  title: string;
  /** Enemy power from a fresh scout report, null when unknown. */
  ep: number | null;
}

export interface MarchDialogInput {
  c: City;
  info: WorldInfo;
  k: 'gather' | 'beast' | 'rally' | 'pvp';
  o: WorldObj;
  /** Raid mode: the target (`o` then only carries its position). */
  raid?: RaidDialogTarget | null;
  n: TypeCounts;
  hero: HeroId | null;
  now: number;
  /** Rally mode: the rally to join (null: start one; it gathers for the pacing's `rallyGatherSec`). */
  join?: RallyWire | null;
}

export const dialogCap = (c: City): number => marchCap(campLv(c), c.army.chiefLv, c.kindLvl('barracks'));

/** Free heroes first choice: the last one picked, the leader, then the first free (prototype). */
export function defaultHero(c: City, last: string | null): HeroId | null {
  const busy = busyHeroes(c.world);
  const free = ownedHeroes(c.army).filter((h) => !busy.has(h));
  if (last && free.includes(last as HeroId)) return last as HeroId;
  if (c.hero && free.includes(c.hero as HeroId)) return c.hero as HeroId;
  return free[0] ?? null;
}

/** Power of the march as picked, with the hero's and sets' bonuses (prototype dialog `mPow`). */
export function marchPower(c: City, tr: Troops, hero: HeroId | null): number {
  return marchStats(c, tr, hero).power;
}

export interface MarchStats {
  power: number;
  atk: number;
  hp: number;
  types: Record<TroopType, { atk: number; hp: number }>;
}

/** The march as picked: power, attack and health (each type and in all), bonuses included. */
export function marchStats(c: City, tr: Troops, hero: HeroId | null): MarchStats {
  const b = worldBonus({ ironLv: c.allyTech().iron, now: c.now() }, c.army, c.world, hero);
  const g = aggregate(tr);
  const types = {} as MarchStats['types'];
  let atk = 0;
  let hp = 0;
  for (const k of TROOP_TYPES) {
    types[k] = { atk: Math.round(g[k].a * b.atk), hp: Math.round(g[k].h * b.hp) };
    atk += types[k].atk;
    hp += types[k].hp;
  }
  return { power: Math.round((armyPower(tr) * (b.atk + b.hp)) / 2), atk, hp, types };
}

export function marchDialog(x: MarchDialogInput): MarchDialogView {
  const { c, info, k, o, now } = x;
  const A = c.army;
  const cap = dialogCap(c);
  const n = capCounts(x.n, cap);
  const tr = pickTroops(A.troops, n);
  const ms = marchStats(c, tr, x.hero);
  const power = ms.power;
  if (k === 'pvp') return raidDialog(x, n, cap, ms);
  const ep =
    k === 'beast'
      ? armyPower(beastArmy(o.t as BeastKind, o.lv))
      : k === 'rally'
        ? armyPower(titanArmy(o.lv))
        : null;
  const left = nodeLeft(o, now);
  const trip = fmtT(travelSec(info, o.x, o.y));
  const gather = x.join ? Math.max(0, (x.join.gatherEndsAt - now) / 1000) : c.pacing.rallyGatherSec;
  return {
    kind: t(
      k === 'gather'
        ? 'march.kind.gather'
        : k === 'rally'
          ? x.join
            ? 'rally.joinKicker'
            : 'rally.kicker'
          : 'march.kind.beast',
    ),
    title:
      k === 'rally'
        ? `${t('world.titan.name')} ${t('world.lv', { lv: o.lv })}`
        : targetName(info, new Map([[o.id, o]]), o.id),
    travel: k === 'rally' ? t('rally.extra', { t: trip, g: fmtT(gather) }) : trip,
    sideLabel: t(k === 'gather' ? 'march.load' : 'march.enemy'),
    side:
      k === 'gather'
        ? `${fmtN(Math.min(gatherLoad(o.t as NodeKind, tr), left))} ${resName(o.t ?? '')}`
        : fmtN(ep ?? 0),
    power,
    threat: ep !== null ? threat(power, ep) : null,
    count: t('march.count', { n: fmtN(n.shield + n.lance + n.bow), max: fmtN(cap) }),
    cap,
    atk: ms.atk,
    hp: ms.hp,
    rows: dialogRows(c, n, ms),
    heroes: dialogHeroes(c, x.hero),
    tip: k === 'beast' ? beastTip(o.t ?? '') : k === 'rally' ? t('world.titan.desc') : null,
  };
}

const dialogRows = (c: City, n: TypeCounts, ms: MarchStats): MarchDialogView['rows'] =>
  TROOP_TYPES.map((tt) => ({
    k: tt,
    name: dataText.troopName(tt),
    n: n[tt],
    max: typeCount(c.army.troops, tt),
    atk: ms.types[tt].atk,
    hp: ms.types[tt].hp,
  }));

const dialogHeroes = (c: City, hero: HeroId | null): MarchDialogView['heroes'] => {
  const busy = busyHeroes(c.world);
  return ownedHeroes(c.army).map((id) => ({
    id,
    name: GAME_DATA.heroes[id].name.split(' ')[0] ?? id,
    on: hero === id,
    busy: busy.has(id),
    ...leadBonus(c.army, id),
  }));
};

/** The raid dialog (prototype `openMarch('pvp')`): enemy power only from a fresh scout. */
function raidDialog(x: MarchDialogInput, n: TypeCounts, cap: number, ms: MarchStats): MarchDialogView {
  const power = ms.power;
  const { c, info, o, now } = x;
  const r = x.raid;
  const ep = r?.ep ?? null;
  const prot = Math.max(c.pvp.shieldUntil, c.pvp.newbieUntil) > now;
  return {
    kind: t('pvp.march.kind'),
    title: r?.title ?? '',
    travel: fmtT(travelSec(info, o.x, o.y)),
    sideLabel: t('march.enemy'),
    side: ep !== null ? fmtN(ep) : t('pvp.march.unknown'),
    power,
    threat: ep !== null ? threat(power, ep) : null,
    count: t('march.count', { n: fmtN(n.shield + n.lance + n.bow), max: fmtN(cap) }),
    cap,
    atk: ms.atk,
    hp: ms.hp,
    rows: dialogRows(c, n, ms),
    heroes: dialogHeroes(c, x.hero),
    tip: prot ? `${t('pvp.march.ends')} ${t('pvp.march.tip')}` : t('pvp.march.tip'),
  };
}

/** A raid target as a map object (the march dialog's position). */
export const raidTarget = (r: RaidDialogTarget): WorldObj => ({
  id: r.id,
  k: 'node',
  t: null,
  lv: 0,
  x: r.x,
  y: r.y,
  left: null,
  readyAt: null,
  occ: null,
  hp: null,
});

/** The titan a rally targets, as a map object (the march dialog's target). */
export const rallyTarget = (r: RallyWire): WorldObj => ({
  id: r.tid,
  k: 'titan',
  t: null,
  lv: r.titanLv,
  x: r.x,
  y: r.y,
  left: null,
  readyAt: null,
  occ: null,
  hp: null,
});

// ------------------------------------------------------------------ mail

/** A params value starting with '@' is an i18n key; other values interpolate as they are. */
export function resolveParams(p: Record<string, string | number> | null): Record<string, string | number> {
  const out: Record<string, string | number> = {};
  if (!p) return out;
  for (const [k, v] of Object.entries(p)) out[k] = typeof v === 'string' && v.startsWith('@') ? '' : v;
  for (const [k, v] of Object.entries(p))
    if (typeof v === 'string' && v.startsWith('@')) out[k] = tk(v.slice(1), out);
  return out;
}

export const mailTitle = (m: Pick<MailWire, 'title' | 'params'>): string =>
  tk(m.title, resolveParams(m.params));
export const mailBody = (m: Pick<MailWire, 'body' | 'params'>): string =>
  m.body ? tk(m.body, resolveParams(m.params)) : '';

export type MailTab = 'all' | 'report' | 'system' | 'alliance';
export const MAIL_TABS: readonly MailTab[] = ['all', 'report', 'system', 'alliance'];

/** Which tab a category shows under (reward and event mails go to SYSTEM). */
export const mailTabOf = (cat: MailCat | string): Exclude<MailTab, 'all'> =>
  cat === 'report' ? 'report' : cat === 'alliance' ? 'alliance' : 'system';

export const mailIcon = (cat: MailCat | string): string =>
  cat === 'report' ? '⚔' : cat === 'alliance' ? '⚑' : cat === 'event' ? '★' : '✦';

export const mailCatName = (cat: MailCat | string): string =>
  tk('mail.cat.' + (cat === 'reward' ? 'system' : cat));

export const filterMail = (mails: readonly MailWire[], tab: MailTab): MailWire[] =>
  tab === 'all' ? [...mails] : mails.filter((m) => mailTabOf(m.cat) === tab);

// ------------------------------------------------------------------ battle report

export interface ReportRow {
  k: TroopType;
  name: string;
  total: number;
  lost: number;
  wounded: number;
}

export interface ReportView {
  win: boolean;
  head: string;
  sub: string;
  /** Column titles ("Your march" / "Enemy"; a defence: "Defenders" / "Raiders"). */
  mineLabel: string;
  enemyLabel: string;
  mine: { power: string; rows: ReportRow[] };
  enemy: { power: string; rows: ReportRow[] };
  spoils: WireReward | null;
  lose: string | null;
  /** A raid on my city: what the raiders carried off. */
  lost?: WireReward | null;
  /** Titan rally: "TIER n" and the kill banner. */
  tier?: string;
  kill?: { title: string; sub: string } | null;
}

export const reportRows = (tr: Troops, lost: Troops | null, wounded: Troops | null): ReportRow[] =>
  TROOP_TYPES.filter((k) => typeCount(tr, k) > 0).map((k) => ({
    k,
    name: dataText.troopName(k),
    total: typeCount(tr, k),
    lost: lost ? typeCount(lost, k) : 0,
    wounded: wounded ? typeCount(wounded, k) : 0,
  }));

const res3 = (r: { w: number; c: number; m: number } | undefined): WireReward | null =>
  r && r.w + r.c + r.m > 0 ? { w: r.w, c: r.c, m: r.m } : null;

/** A raid report (mine: `pvp`) or a raid on my city (`def`). */
function raidReport(r: BattleReport, hero: string | null): ReportView {
  const who = whoName(r.city ?? { name: '', tag: null });
  const towers = r.pvp?.towers ?? 0;
  const pct = Math.round(towers * PVP.raid.towerPerLvl * 100);
  const cols = {
    mine: {
      power: t('report.power', { n: fmtN(r.minePow) }),
      rows: reportRows(r.mine, r.lostMine, r.wounded),
    },
    enemy: {
      power: t('report.power', { n: fmtN(r.enemyPow) }),
      rows: reportRows(r.enemy, r.lostEnemy, null),
    },
  };
  if (r.kind === 'def') {
    const sub = t('report.def.sub', { who });
    const lost = res3(r.pvp?.lost ?? r.pvp?.plunder);
    return {
      win: r.win,
      head: t(r.win ? 'report.def.held' : 'report.def.raided'),
      sub: towers ? t('report.def.towers', { sub, n: pct }) : sub,
      mineLabel: t('report.def.mine'),
      enemyLabel: t('report.def.enemy'),
      ...cols,
      spoils: null,
      lose: r.win ? t('report.def.heldNote') : t('report.def.tip'),
      lost,
    };
  }
  const target = t('report.pvp.sub', { who, lv: r.target.lv });
  const sub = hero ? t('report.ledBy', { target, hero }) : target;
  return {
    win: r.win,
    head: t(r.win ? 'report.victory' : 'report.defeat'),
    sub: towers ? `${sub} · ${t('report.pvp.towers', { n: pct })}` : sub,
    mineLabel: t('report.mine'),
    enemyLabel: t('report.pvp.enemy'),
    ...cols,
    spoils: r.reward,
    lose: r.win ? null : t('report.pvp.lose'),
  };
}

export function reportView(r: BattleReport): ReportView {
  const hero = r.hero ? (GAME_DATA.heroes[r.hero]?.name ?? null) : null;
  if (r.kind === 'pvp' || r.kind === 'def') return raidReport(r, hero);
  const target = t('report.target', { name: beastName(r.target.t), lv: r.target.lv });
  const ra = r.kind === 'rally' ? r.rally : undefined;
  if (ra) {
    const title = t('report.rallyTitle', { lv: r.target.lv, dmg: fmtN(ra.dmg) });
    return {
      win: true,
      head: t('report.rally'),
      sub: t('report.rallySub', { title, n: ra.members }),
      mineLabel: t('report.mine'),
      enemyLabel: t('report.enemy'),
      mine: {
        power: t('report.power', { n: fmtN(r.minePow) }),
        rows: reportRows(r.mine, r.lostMine, r.wounded),
      },
      enemy: {
        power: t('report.power', { n: fmtN(r.enemyPow) }),
        rows: reportRows(r.enemy, r.lostEnemy, null),
      },
      spoils: r.reward,
      lose: ra.kill ? null : t('report.titanHp', { hp: fmtN(ra.hpLeft), max: fmtN(ra.maxHp) }),
      tier: t('report.tier', { n: ra.tier }),
      kill: ra.kill ? { title: t('report.titanDown'), sub: t('report.titanDownSub') } : null,
    };
  }
  return {
    win: r.win,
    head: t(r.win ? 'report.victory' : 'report.defeat'),
    sub: hero ? t('report.ledBy', { target, hero }) : target,
    mineLabel: t('report.mine'),
    enemyLabel: t('report.enemy'),
    mine: {
      power: t('report.power', { n: fmtN(r.minePow) }),
      rows: reportRows(r.mine, r.lostMine, r.wounded),
    },
    enemy: {
      power: t('report.power', { n: fmtN(r.enemyPow) }),
      rows: reportRows(r.enemy, r.lostEnemy, null),
    },
    spoils: r.reward,
    lose: r.win ? null : t('report.loseBeast'),
  };
}

// ------------------------------------------------------------------ story & codex

export interface StoryRow {
  ch: number;
  title: string;
  status: string;
  st: ChapterState;
  btn: { label: string; cls: 'ember' | 'ghost'; act: 'read' | 'map' } | null;
}

export const choiceTitle = (ch: number, k: number): string => tk(`story.c${ch}.k${k}.t`);
export const choiceDesc = (ch: number, k: number): string => tk(`story.c${ch}.k${k}.d`);
export const chapterText = (ch: number): string[] =>
  [0, 1, 2, 3]
    .map((i) => `story.c${ch}.p${i}`)
    .filter((k) => k in en)
    .map((k) => tk(k));

export function storyRows(D: Pick<WorldData, 'story'>, furnaceLvl: number): StoryRow[] {
  return GAME_DATA.story.map((c, ch) => {
    const st = chapterState(D, ch, furnaceLvl);
    const k = D.story.choice[ch];
    const status =
      st === 'done'
        ? t('story.st.done', { t: k != null ? choiceTitle(ch, k) : '' })
        : st === 'ready'
          ? t('story.st.ready')
          : st === 'open'
            ? t('story.st.open')
            : st === 'heat'
              ? t('story.st.heat', { lvl: c.furnaceLvl })
              : t('story.st.locked');
    return {
      ch,
      title: t('story.row', { n: ch + 1, title: chapterTitle(ch) }),
      status,
      st,
      btn:
        st === 'done' || st === 'ready'
          ? {
              label: t(st === 'ready' ? 'story.read' : 'story.reread'),
              cls: st === 'ready' ? 'ember' : 'ghost',
              act: 'read',
            }
          : st === 'open'
            ? { label: t('story.worldMap'), cls: 'ghost', act: 'map' }
            : null,
    };
  });
}

// ------------------------------------------------------------------ guidance, search, places

/** A chief who never chose a name: `Chief 4821`, the same number every time. */
export function unnamedChief(id: string): string {
  let h = 7;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return t('world.city.unnamed', { n: 1000 + (h % 9000) });
}

/** Map units per coordinate step shown to the player (`X 123 · Y 45`). */
export const COORD_STEP = 10;
export const coordText = (x: number, y: number): string =>
  t('world.coord', { x: Math.round(x / COORD_STEP), y: Math.round(y / COORD_STEP) });

const dist2 = (a: { x: number; y: number }, b: { x: number; y: number }): number =>
  (a.x - b.x) ** 2 + (a.y - b.y) ** 2;

/** How a beast camp compares with the troops at home. */
export const beastThreat = (o: WorldObj, myPower: number): Threat =>
  threat(myPower, armyPower(beastArmy((o.t ?? 'wolf') as BeastKind, o.lv)));

/**
 * Good first targets near home, starred on the map: the closest beast camp the troops at home would
 * beat (easy or even) and the closest resource with something left. Ids, at most two.
 */
export function suggestTargets(
  objs: readonly MapObj[],
  home: { x: number; y: number },
  myPower: number,
  now: number,
): string[] {
  let beast: MapObj | null = null;
  let node: MapObj | null = null;
  for (const o of objs) {
    if (o.k !== 'beast' && o.k !== 'node') continue;
    if (!objUp(o.o, now) || o.o.occ) continue;
    if (o.k === 'beast') {
      if (myPower <= 0 || beastThreat(o.o, myPower) === 'risky') continue;
      if (!beast || dist2(o, home) < dist2(beast, home)) beast = o;
    } else {
      if (nodeLeft(o.o, now) <= 0) continue;
      if (!node || dist2(o, home) < dist2(node, home)) node = o;
    }
  }
  return [beast, node].flatMap((o) => (o ? [o.id] : []));
}

/** What the map search looks for: a monster camp or a kind of resource. */
export type FindKind = 'beast' | NodeKind;
export const FIND_KINDS: readonly FindKind[] = ['beast', 'wood', 'coal', 'meat', 'alloy'];

/**
 * The search: the nearest camp or resource of that kind at that level that is there now; when none
 * has that level, the nearest of the closest level. Null when the loaded map has none.
 */
export function findTarget(
  objs: readonly MapObj[],
  from: { x: number; y: number },
  kind: FindKind,
  lv: number,
  now: number,
): MapObj | null {
  let best: MapObj | null = null;
  let key = Infinity;
  for (const o of objs) {
    if (o.k !== 'beast' && o.k !== 'node') continue;
    if (kind === 'beast' ? o.k !== 'beast' : o.k !== 'node' || (o.o.t ?? 'wood') !== kind) continue;
    if (!objUp(o.o, now) || (o.k === 'node' && nodeLeft(o.o, now) <= 0)) continue;
    // the level first, then the distance
    const k = Math.abs(o.o.lv - lv) * 1e12 + dist2(o, from);
    if (k < key) {
      key = k;
      best = o;
    }
  }
  return best;
}

/** A saved place on the map (bookmarks live on this device). */
export interface Bookmark {
  name: string;
  x: number;
  y: number;
}
export const BOOKMARK_CAP = 20;

/** Add a place (the same spot again moves it to the top), newest first, at most 20. */
export function addBookmark(list: readonly Bookmark[], b: Bookmark): Bookmark[] {
  const rest = list.filter((m) => Math.hypot(m.x - b.x, m.y - b.y) > 30);
  return [b, ...rest].slice(0, BOOKMARK_CAP);
}

/** Site label under the map marker (prototype `drawSite` label). */
export function siteLabel(
  D: Pick<WorldData, 'story'>,
  s: SiteDef,
  furnaceLvl: number,
): { st: ChapterState; sub: string } {
  const st = chapterState(D, s.ch, furnaceLvl);
  const sub =
    st === 'heat'
      ? t('world.site.heat', { lvl: GAME_DATA.story[s.ch]?.furnaceLvl ?? 0 })
      : st === 'locked'
        ? t('world.site.after', { n: s.ch })
        : st === 'done'
          ? t('world.site.done')
          : t('world.site.chapter', { n: s.ch + 1 });
  return { st, sub };
}

export interface CodexSet {
  id: ArtifactSetId;
  name: string;
  bonus: string;
  col: string;
  done: boolean;
  items: { id: ArtifactId; name: string; own: boolean }[];
}

export function codexSets(arts: readonly ArtifactId[]): CodexSet[] {
  return (Object.keys(WORLD.artifacts.sets) as ArtifactSetId[]).map((s) => ({
    id: s,
    name: setName(s),
    bonus: setBonus(s),
    col: GAME_DATA.artifacts[s].col,
    done: setDone(arts, s),
    items: WORLD.artifacts.sets[s].map((id) => ({ id, name: artName(id), own: arts.includes(id) })),
  }));
}

export function codexFish(
  fish: readonly number[],
): { name: string; rarity: string; col: string; n: number }[] {
  return FISH.map((f, i) => ({
    name: (fish[i] ?? 0) > 0 ? fishName(i) : t('codex.unknown'),
    rarity: rarityName(f.r),
    col: rarityColor(f.r),
    n: fish[i] ?? 0,
  }));
}

/** "Odds: Frost Minnow 52% · …" shown before casting. */
export function oddsText(hutLv: number): string {
  const p = fishOdds(hutLv);
  return t('fish.odds', {
    list: FISH.map((_, i) => {
      const pct = (p[i] ?? 0) * 100;
      return `${fishName(i)} ${pct < 10 ? fmtDec(pct, 1) : Math.round(pct)}%`;
    }).join(' · '),
  });
}
