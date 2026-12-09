/**
 * The single-player city simulation (M1). Owns all gameplay state and advances it with
 * `update(dt)` in the prototype's system order. Presentation is reached only through `Presenter`.
 *
 * In M2 the server becomes authoritative: this class keeps running for optimistic rendering and
 * feel, while resources/timers are reconciled from server snapshots.
 */
import {
  CITY,
  CITY_PLOTS,
  GAME_DATA,
  dataText,
  QUEST_BINDINGS,
  pacingFor,
  type OfferTrigger,
  type Pacing,
  type PacingProfile,
} from '@thawline/content';
import {
  C,
  DRILL_COAL_INDEX,
  GW,
  H,
  HX,
  HY,
  N,
  W,
  cellAt,
  clamp,
  coalCapacity,
  countWarm,
  createHeatField,
  D2,
  fuelMax,
  generateCity,
  heatSources,
  heatSignature,
  initialWarm,
  newArmy,
  newColossus,
  noTech,
  ownedHeroes,
  plotOpen,
  questLater,
  recomputeHeat,
  survivorBeds,
  vipLevel,
  type AllianceSync,
  type ArmyData,
  type CityLayout,
  type ColossusState,
  type TechLevels,
  type GameEvent,
  type LiveData,
  type DailyState,
  type SigninState,
  type LiveSync,
  type WorldData,
  type HeatField,
  type HeroId,
  type HeatSource,
  type PvpEvent,
  type PvpSync,
  needsWarmLand,
} from '@thawline/shared';
import type { LocalBoss } from './boss';
import { newFight, type ColossusEnd, type ColossusFight } from './colossus';
import type { Presenter } from './presenter';
import { defaultWorldInfo, freshWorld, type LocalWorld, type WorldInfo } from './world';
import { noPvp, type LocalPvp } from './pvp';
import type {
  Blizzard,
  Bolt,
  Building,
  Chest,
  Coal,
  Deep,
  Den,
  Enemy,
  Ice,
  Item,
  Player,
  Pod,
  ResearchQueue,
  Reward,
  Rock,
  SimLog,
  CityAction,
  Stats,
  Tree,
  Worker,
} from './types';

export interface Solid {
  t: 'r' | 'c';
  x: number;
  y: number;
  w?: number;
  h?: number;
  r?: number;
  id?: string;
}

export interface InputState {
  /** Normalised move vector (-1..1). */
  ix: number;
  iy: number;
}

export type ResearchLevels = Record<keyof typeof GAME_DATA.research, number>;

/** Plot price paid by walking in (prototype `BDEF[kind].base`; no coal floor, unlike upgrades). */
const plotCostOf = (def: { base: { w: number; c: number } }) => ({ w: def.base.w, c: def.base.c });

export const PLOT_BY_ID = new Map(CITY_PLOTS.map((p) => [p.id, p]));

/** Daily tasks and achievements in local play (the server keeps its own rows). */
export interface LocalProgress {
  daily: DailyState | null;
  /** Tiers claimed per achievement id. */
  ach: Record<string, number>;
}

export class City {
  readonly layout: CityLayout;
  readonly pacing: Pacing;
  readonly heat: HeatField = createHeatField();
  warm: Uint8Array;
  warmN = 0;
  srcs: HeatSource[] = [];
  heatSig = '';
  heatT = 0;
  thawT = 0;
  revealT = 0;
  /** Cells thawed/frozen since the renderer last looked (for the ground mask). */
  dirtyCells: number[] = [];

  // resources
  wood: number = CITY.start.wood;
  coal: number = CITY.start.coal;
  meat: number = CITY.start.meat;
  gems: number = CITY.start.gems;
  fuel: number = CITY.start.fuel;
  tomes = 0;
  sp5 = 0;
  sp60 = 0;
  alloy = 0;
  petFood = 0;
  burnT = 0;
  feedT = 0;
  accW = 0;
  accC = 0;
  accM = 0;
  eatAcc = 0;
  sickT = 6;
  hungerWarn = false;
  rates = { w: 0, c: 0, m: 0 };

  carry: Item[] = [];
  pendingIn = 0;
  cap: number = CITY.gather.carryBase;

  // clocks & camera feel
  time = 0;
  day: number = CITY.dayStart;
  shake = 0;
  flash = 0;
  hitStop = 0;
  zk = 0;
  fullT = 0;
  hintT = 0;
  overdrive = 0;
  seraAura = 0;
  cds = { flare: 0, over: 0, ult: 0 };
  readonly cdMax = { flare: CITY.skills.flare.cd, over: CITY.skills.over.cd, ult: CITY.skills.ult.cd };

  // progression
  /** Heroes, troops, expedition, Chief level, gear, pets and skins (shared `ArmyData`). */
  army: ArmyData = newArmy(Date.now());
  /** Seconds until the next army settle (sim/army `updArmy`). */
  armyT = 0;
  chiefName = '';
  /** Owned heroes (derived from the army). */
  get heroes(): Set<string> {
    return new Set<string>(ownedHeroes(this.army));
  }
  /** The leader hero: its passive applies to the city and its ultimate to the HERO button. */
  get hero(): string | null {
    return this.army.leader;
  }
  set hero(id: string | null) {
    this.army.leader = id as HeroId | null;
  }
  res: ResearchLevels = {
    axes: 0,
    pack: 0,
    saws: 0,
    pipes: 0,
    alloy: 0,
    medic: 0,
    arrows: 0,
    torch: 0,
    hardy: 0,
  };
  resQ: ResearchQueue | null = null;
  st: Stats = { wood: 0, mined: 0, fed: 0, rescued: 0, storms: 0, kills: 0, chests: 0, research: 0, deep: 0 };
  quest = 0;
  qBase = 0;
  qDone = false;
  qDoneT = 0;
  hope: number = CITY.start.hope;
  hopeT = 0;
  hopeWarn = false;
  laws = new Set<string>();
  /** Wall-clock ms when the next law may be signed. */
  lawCD = 0;
  roles: Item[] = [];
  vipPts = 0;
  monthly = false;
  starter = false;
  builder2 = false;
  passPrem = false;
  /** Local test builds only: the First Top-Up Gift (0 never paid, 1 waiting, 2 claimed). */
  lfirst: 0 | 1 | 2 = 0;

  bliz: Blizzard;

  // world map (M4)
  /** Marches, story, artifacts, fish caught and frontier sites (shared `WorldData`). */
  world: WorldData = freshWorld(Date.now());
  /** State, home and march numbers (online from the server; local play from the prototype map). */
  worldInfo: WorldInfo;
  /** Local play only: live map objects, the mailbox and an id counter. */
  lw: LocalWorld | null = null;
  /** Seconds until the next local march settle (sim/world `updWorld`). */
  worldT = 0;
  /** Festival tokens and fishing bait. */
  tokens = 0;
  bait = 8;
  /** World counters (beasts, fish, gathered, marches, dig, explore). */
  st2: Record<string, number> = {};
  mailUnread = 0;

  // alliance (M5)
  /** The server's alliance summary (null in local play and outside an alliance before a sync). */
  ally: AllianceSync | null = null;
  allianceCoins = 0;
  /** Member names (from `/alliance/me`) for the Colossus' "X attacks!" floats. */
  allyNames: string[] = [];
  /** Frost Colossus schedule: local play keeps it in the save, online it comes from the sync. */
  colossus: ColossusState = newColossus();
  /** Online: the server's damage cap for a fight (local play computes its own). */
  colCap = 0;
  /** The fight in progress on this device (`sim/colossus`). */
  col: ColossusFight = newFight();
  /** A fight ended: the game finishes it with the server or locally and shows the result. */
  onColossusEnd?: (e: ColossusEnd) => void;
  /** Ice Wyrm, the weekly alliance boss, in local play (online it comes with `ally.boss`). */
  lboss: LocalBoss | null = null;

  // PvP (M6)
  /** Peace Shield, newbie protection, raids on their way here and recent scouts (online: the server's). */
  pvp: PvpSync = noPvp();
  /** Local play only: rival memory, scouts and raids on rivals, the NPC raid timer (saved). */
  lpvp: LocalPvp | null = null;
  /** A raid set off for this city, was called off, or scouts came (online pushes; local NPC raids). */
  onPvpEvent?: (e: PvpEvent) => void;

  // shop and live ops (M7)
  /** HUD badges: first top-up, the offer on screen, Pass and Hall claims, the free spin (online: the server's). */
  live: LiveSync = {
    firstTopUp: 0,
    offer: null,
    passXp: 0,
    passClaimable: 0,
    hallPoints: 0,
    hallClaimable: 0,
    wheelFree: false,
    fundClaimable: 0,
  };
  /** Monthly Card end (ms), null when none. */
  monthlyUntil: number | null = null;
  /** Local play only: Frost Pass, Hall of Chiefs, festival and wheel progress (saved). */
  llive: LiveData | null = null;
  /** The 7-day sign-in: days claimed and the UTC day of the last claim (the server's, or local). */
  signin: SigninState = { day: 0, last: '' };
  /** Local play only: today's daily tasks and the achievement tiers claimed (saved). */
  lprog: LocalProgress | null = null;
  /** A moment that may show an offer (prototype `trigOffer` call sites); online it is reported. */
  onOffer?: (t: OfferTrigger) => void;

  // city map
  trees: Tree[];
  coals: Coal[];
  ices: Ice[];
  chests: Chest[];
  pod: Pod;
  dens: Den[];
  deeps: Deep[];
  rocks: Rock[];
  tents: { x: number; y: number }[];
  readonly B: Record<string, Building> = {};
  readonly plots: Building[] = [];
  furnace!: Building;
  workers: Worker[] = [];
  enemies: Enemy[] = [];
  bolts: Bolt[] = [];
  solids: Solid[] = [];

  P: Player = {
    x: HX + 20,
    y: HY + 150,
    vx: 0,
    vy: 0,
    flip: false,
    up: false,
    walk: 0,
    moving: false,
    hp: 100,
    maxhp: 100,
    down: 0,
    fireCD: 0,
    hit: 0,
    stepT: 0,
    foot: false,
    feedT: 0,
    payT: 0,
    lagX: 0,
    cast: 0,
    act: null,
  };
  input: InputState = { ix: 0, iy: 0 };
  // presentation hooks (set by the game; all optional)
  onImpact?: (
    type: 'tree' | 'coal',
    o: Tree | Coal,
    byChief: boolean,
    dir: number,
    near: boolean,
    groundY: number,
    ax: number,
  ) => void;
  onStormEnd?: (r: { w: number; c: number; g: number; s5: number }, kills: number) => void;
  onThaw?: (thawed: number[], frozen: number[]) => void;
  onTreeLanded?: (t: Tree) => void;
  onQuestComplete?: (i: number, reward: Reward) => void;
  onQuestStart?: (i: number) => void;
  onBuildingChanged?: (b: Building) => void;
  /** Server mode: gameplay facts for the harvest report (null in local play). */
  log: SimLog | null = null;
  /** Server mode: intents the sim applied optimistically, forwarded to the API. */
  onAction?: (a: CityAction) => void;
  /** Server mode: random loot (chests, kill gems) is rolled by the server, not locally. */
  serverAuth = false;
  /** Local play: settled marches, reports and story finds (the same events the server pushes). */
  onWorldEvents?: (events: GameEvent[]) => void;

  /** Non-gameplay randomness (sprite jitter, spawn spread); the server never relies on it. */
  rand: () => number = Math.random;
  /** Wall clock in ms (injectable for tests and server reconciliation). */
  now: () => number = () => Date.now();

  constructor(
    readonly seed: number,
    readonly fx: Presenter,
    profile: PacingProfile = 'production',
  ) {
    this.pacing = pacingFor(profile);
    this.worldInfo = defaultWorldInfo(seed);
    this.layout = generateCity(seed);
    const L = this.layout;
    this.trees = L.trees.map((t, i) => ({
      ...t,
      i,
      logs: CITY.gather.logsPerTree,
      stumpT: 0,
      shake: 0,
      fade: 1,
      claimBy: null,
      pop: 1,
      sa: 0,
      sv: 0,
      notch: 0,
      notchDir: 1,
      fallT: 0,
      fallDir: 1,
      landed: false,
    }));
    this.coals = L.coals.map((c, i) => ({
      ...c,
      i,
      coal: coalCapacity(c),
      regen: 0,
      found: false,
      shake: 0,
      claimBy: null,
    }));
    this.ices = L.ices.map((o, i) => ({ ...o, i, found: false, crack: 0, done: false }));
    this.chests = L.chests.map((o, i) => ({ ...o, i, found: false, opened: false }));
    this.pod = { ...L.pod, found: false, opened: false, t: 0 };
    this.dens = L.dens.map((d) => ({ ...d }));
    this.deeps = L.deeps.map((d) => ({ ...d, done: false }));
    this.rocks = L.rocks;
    this.tents = L.tents;
    this.bliz = {
      state: 'calm',
      t: this.pacing.blizzardFirstSec,
      dur: 1,
      level: 1,
      intensity: 0,
      queue: [],
      spawnT: 0,
      gap: 3,
      warned: false,
      kills: 0,
    };
    this.initBuildings();
    recomputeHeat(this.heat, L.noise, heatSources(this.heatInputs()));
    this.warm = initialWarm(this.heat, L.hard);
    this.warmN = countWarm(this.warm);
    this.rebuildSolids();
  }

  private initBuildings(): void {
    const F = CITY.furnace;
    this.furnace = this.addB('furnace', {
      kind: 'furnace',
      spr: 'furnace',
      x: HX,
      y: HY,
      fw: 128,
      fh: 46,
      built: true,
      lvl: 1,
      name: dataText.building('furnace'),
      hp: CITY.start.furnaceHp,
      maxhp: F.hpBase + F.hpPerLvl,
    });
    this.furnace.maxhp = CITY.start.furnaceHp;
    for (const p of CITY_PLOTS) {
      const kind = p.kind;
      const base = GAME_DATA.buildings.others[kind];
      const b = this.addB(p.id, {
        kind,
        spr: p.spr,
        x: HX + p.dx,
        y: HY + p.dy,
        fw: p.fw,
        fh: p.fh,
        unlockQ: p.unlockQ,
        unlockF: p.unlockF,
        name: dataText.plotName(p.id),
        desc: dataText.plotDesc(p.id),
        built: p.unlockQ === null,
        lvl: p.unlockQ === null ? 1 : 0,
        cost: p.unlockQ === null ? null : { ...plotCostOf(base) },
      });
      if (b.cost) this.plots.push(b);
    }
  }

  addB(id: string, o: Partial<Building> & Pick<Building, 'kind' | 'x' | 'y'>): Building {
    const b: Building = {
      id,
      spr: o.kind,
      fw: 60,
      fh: 40,
      built: false,
      lvl: 0,
      unlockQ: 0,
      name: '',
      desc: '',
      cost: null,
      pw: 0,
      pc: 0,
      anim: 0,
      cd: 0,
      frozen: false,
      buf: 0,
      pull: 0,
      build: null,
      ...o,
    };
    this.B[id] = b;
    return b;
  }

  // ------------------------------------------------------------------ queries
  get pacingProfile(): 'demo' | 'production' {
    return this.pacing.blizzardFirstSec === 210 ? 'demo' : 'production';
  }
  isWarmCell(i: number): boolean {
    return this.warm[i] === 1;
  }
  isWarm(x: number, y: number): boolean {
    return this.warm[cellAt(x, y)] === 1;
  }
  pct(): number {
    return (this.warmN / N) * 100;
  }
  vipLv(): number {
    return vipLevel(this.vipPts);
  }
  law(id: string): boolean {
    return this.laws.has(id);
  }
  pylons(): Building[] {
    return Object.values(this.B).filter((b) => b.kind === 'pylon');
  }
  towers(): Building[] {
    return Object.values(this.B).filter((b) => b.kind === 'tower');
  }
  /**
   * Summed level of the built plots of a kind (a second Sawmill adds its level to the first).
   * `warm` (the default) leaves out buildings under the ice, as production does.
   */
  kindLvl(kind: string, warm = true): number {
    let n = 0;
    for (const id in this.B) {
      const b = this.B[id]!;
      if (b.kind === kind && b.built && !(warm && b.frozen)) n += b.lvl;
    }
    return n;
  }
  survCap(): number {
    return survivorBeds(this.kindLvl('shelter', false), this.law('tents'));
  }
  fuelMax(): number {
    // a Coal Shed under the ice still holds its coal
    return fuelMax(this.furnace.lvl, this.kindLvl('coalshed', false));
  }
  near(x: number, y: number): boolean {
    return D2(x, y, this.P.x, this.P.y) < 440 * 440;
  }
  plotUnlocked(b: Building): boolean {
    return plotOpen(b, this.quest, this.furnace.lvl);
  }
  plotLand(b: Building): boolean {
    if (!needsWarmLand(b.kind)) return true;
    return (
      this.isWarm(b.x, b.y - 6) &&
      this.isWarm(b.x - b.fw / 2, b.y - 6) &&
      this.isWarm(b.x + b.fw / 2, b.y - 6)
    );
  }
  plotRect(b: Building): { x: number; y: number; w: number; h: number } {
    return { x: b.x, y: b.y - b.fh / 2 + 10, w: Math.max(b.fw, 70) + 20, h: Math.max(b.fh, 50) + 30 };
  }
  feedZone(): { x: number; y: number; w: number; h: number } {
    const z = CITY.feedZone;
    return { x: HX + z.dx, y: HY + z.dy, w: z.w, h: z.h };
  }
  backPos(): { x: number; y: number } {
    return { x: this.P.x + (this.P.flip ? 5 : -5), y: this.P.y - 44 - this.carry.length * 5.2 };
  }
  treeReady(t: Tree): boolean {
    return t.stumpT <= 0 && t.logs > 0 && this.isWarm(t.x, t.y);
  }
  coalReady(c: Coal): boolean {
    return (
      c.found &&
      c.coal > 0 &&
      this.isWarm(c.x, c.y) &&
      !(this.B.drill!.built && c === this.coals[DRILL_COAL_INDEX])
    );
  }
  heatInputs() {
    return {
      furnaceLvl: this.furnace?.lvl ?? 1,
      fuel: this.fuel,
      storm: this.bliz?.state === 'storm',
      overdrive: this.overdrive > 0,
      pylons: this.pylons().map((b) => ({ x: b.x, y: b.y, lvl: b.lvl, active: b.built && b.buf > 0 })),
      pipesLvl: this.res.pipes,
      seraAura: this.seraAura > 0 ? { x: this.P.x, y: this.P.y } : null,
      furnaceX: HX,
      furnaceY: HY,
    };
  }

  // ------------------------------------------------------------------ mutation helpers
  thawCell(i: number): boolean {
    if (this.warm[i] === 1) return false;
    this.warm[i] = 1;
    this.warmN++;
    this.dirtyCells.push(i);
    return true;
  }
  freezeCell(i: number): boolean {
    if (this.warm[i] !== 1) return false;
    this.warm[i] = 0;
    this.warmN--;
    this.dirtyCells.push(i);
    return true;
  }
  invalidateHeat(): void {
    this.heatSig = '';
  }
  updateHeatField(force = false): void {
    const L = heatSources(this.heatInputs());
    const sig = heatSignature(L);
    if (force || sig !== this.heatSig) {
      this.heatSig = sig;
      recomputeHeat(this.heat, this.layout.noise, L);
    }
    this.srcs = L;
  }

  addRes(w: number, c: number, g: number, m: number): void {
    if (w) {
      this.wood += w;
      this.fx.bump('wood');
    }
    if (c) {
      this.coal += c;
      this.fx.bump('coal');
    }
    if (g) {
      this.gems += g;
      this.fx.bump('gems');
    }
    if (m) {
      this.meat += m;
      this.fx.bump('meat');
    }
  }
  grant(r: Reward | null | undefined): void {
    if (!r) return;
    this.addRes(r.w ?? 0, r.c ?? 0, r.g ?? 0, r.m ?? 0);
    if (r.t) this.tomes += r.t;
    if (r.s5) this.sp5 += r.s5;
    if (r.s60) this.sp60 += r.s60;
    if (r.a) this.alloy += r.a;
    if (r.pf) this.petFood += r.pf;
  }

  rebuildSolids(): void {
    const s: Solid[] = [];
    for (const id in this.B) {
      const b = this.B[id]!;
      if (!b.built && !b.build) continue;
      s.push({ t: 'r', x: b.x, y: b.y - b.fh / 2, w: b.fw, h: b.fh, id });
    }
    for (const t of this.tents) s.push({ t: 'r', x: t.x, y: t.y - 12, w: 60, h: 22 });
    for (const t of this.trees) if (t.stumpT <= 0) s.push({ t: 'c', x: t.x, y: t.y - 4, r: 10 });
    for (const c of this.coals)
      if (c.found && !(this.B.drill!.built && c === this.coals[DRILL_COAL_INDEX]))
        s.push({ t: 'c', x: c.x, y: c.y - 8, r: 20 * c.s });
    for (const o of this.ices) if (!o.done) s.push({ t: 'c', x: o.x, y: o.y - 8, r: 22 });
    for (const o of this.chests) if (!o.opened) s.push({ t: 'c', x: o.x, y: o.y - 6, r: o.big ? 20 : 15 });
    s.push({ t: 'c', x: this.pod.x, y: this.pod.y - 8, r: 24 });
    for (const d of this.dens) s.push({ t: 'c', x: d.x, y: d.y - 14, r: 40 });
    for (const r of this.rocks) s.push({ t: 'c', x: r.x, y: r.y - 6, r: 16 * r.s });
    this.solids = s;
  }

  resolveCircle(e: { x: number; y: number }, r: number): void {
    for (const s of this.solids) {
      if (s.t === 'r') {
        const w = s.w!;
        const h = s.h!;
        const px = clamp(e.x, s.x - w / 2, s.x + w / 2);
        const py = clamp(e.y, s.y - h / 2, s.y + h / 2);
        const dx = e.x - px;
        const dy = e.y - py;
        const d2 = dx * dx + dy * dy;
        if (d2 < r * r) {
          if (d2 < 0.0001) e.y = s.y + h / 2 + r;
          else {
            const d = Math.sqrt(d2);
            e.x = px + (dx / d) * r;
            e.y = py + (dy / d) * r;
          }
        }
      } else {
        const sr = s.r!;
        const dx = e.x - s.x;
        const dy = e.y - s.y;
        const rr2 = (r + sr) * (r + sr);
        const d2 = dx * dx + dy * dy;
        if (d2 < rr2 && d2 > 0.0001) {
          const d = Math.sqrt(d2);
          e.x = s.x + (dx / d) * (r + sr);
          e.y = s.y + (dy / d) * (r + sr);
        }
      }
    }
    e.x = clamp(e.x, 14, W - 14);
    e.y = clamp(e.y, 20, H - 10);
  }

  /** Alliance tech levels (zeros outside an alliance). */
  allyTech(): TechLevels {
    return this.ally?.id ? this.ally.tech : noTech();
  }

  /** Quest progress value (prototype `qVal`). */
  questValue(i = this.quest): number {
    const b = QUEST_BINDINGS[i];
    if (!b) return 0;
    const raw = questMetric(this, i);
    return b.metric.m === 'stat' && b.metric.rel ? raw - this.qBase : raw;
  }
}

/** Raw metric for quest `i` (before the relative base is subtracted). */
export function questMetric(c: City, i: number): number {
  const b = QUEST_BINDINGS[i];
  if (!b) return 0;
  const m = b.metric;
  switch (m.m) {
    case 'stat':
      return c.st[m.key];
    case 'built':
      return c.B[m.id]?.built ? 1 : 0;
    case 'buildingLvl':
      return c.B[m.id]?.lvl ?? 0;
    case 'furnaceAtLeast':
      return c.furnace.lvl >= m.lvl ? 1 : 0;
    case 'furnaceLvl':
      return c.furnace.lvl;
    case 'hasHero':
      return c.heroes.has(m.hero) ? 1 : 0;
    case 'heroCount':
      return c.heroes.size;
    case 'maxStar':
      return Math.max(1, ...Object.values(c.army.heroes).map((h) => (h && h.stars > 0 ? h.stars : 1)));
    case 'expeditionCleared':
      return c.army.stage - 1;
    case 'gearForged':
      return Object.values(c.army.gear).some((v) => v > 0) ? 1 : 0;
    case 'stat2':
      return m.key === 'trained' ? c.army.counts.trained : (c.st2[m.key] ?? 0);
    case 'storyExplored':
      // found counts too (read or not), as on the server
      return c.world.story.done.length + c.world.story.pending.length;
    case 'freePylons':
      return c.pylons().filter((b) => b.id !== 'pylonA').length;
    case 'thawPct':
      return Math.floor(c.pct());
    case 'lawSigned':
      return c.laws.size;
    case 'inAlliance':
      return c.ally?.id ? 1 : 0;
    case 'colossusBestK':
      // the prototype counts a live fight's damage too; online the server decides from its best
      return Math.floor(Math.max(c.colossus.best, !c.serverAuth && c.col.actor ? c.col.dmg : 0) / 1000);
    default:
      // Systems that arrive in later milestones (alliance, colossus, world map, fishing, story)
      // report 0 here; see `questAvailable`.
      return 0;
  }
}

/**
 * False for quests whose system is not in the game yet (shared `questLater`, as the server), or
 * needs the server (alliances) while playing locally.
 */
export const questAvailable = (i: number, offline = false): boolean => {
  const b = QUEST_BINDINGS[i];
  return !!b && !questLater(b.metric, offline);
};

export const GRID = { C, GW };
