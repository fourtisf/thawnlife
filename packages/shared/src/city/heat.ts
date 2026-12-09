/**
 * Heat + thaw model (prototype HEAT section). Heat sources paint a heat field and a heat-power
 * field over the grid; a cell can thaw when it is inside a source's radius and the source's power
 * is at least the cell's hardness (deep ice needs power 4 or 7).
 *
 * The client animates the thaw front cell by cell (`thawStep`, random spread like the prototype).
 * The server never animates: it uses `steadyWarm`, the state the animation converges to.
 */
import { CITY, GAME_DATA } from '@thawline/content';
import { clamp } from '../math';
import { C, GH, GW, N, cellAt, idx } from './grid';
import type { Rng } from '../rng';

export interface HeatSource {
  x: number;
  y: number;
  /** Radius in tiles. */
  r: number;
  /** Heat power (thaws cells whose hardness ≤ power). */
  power: number;
}

export interface PylonHeatInput {
  x: number;
  y: number;
  lvl: number;
  /** Built and holding coal in its buffer. */
  active: boolean;
}

export interface HeatInputs {
  furnaceLvl: number;
  fuel: number;
  storm: boolean;
  overdrive: boolean;
  pylons: PylonHeatInput[];
  /** Insulated Pipes research level. */
  pipesLvl: number;
  /** Sera's Firestorm aura centre, if active. */
  seraAura?: { x: number; y: number } | null;
  /** Furnace position (defaults to the city centre). */
  furnaceX: number;
  furnaceY: number;
}

const FRT = GAME_DATA.meta.furnaceHeatRadiusTiles;
/** Furnace heat radius in tiles for a level (prototype `FRv`). */
export const furnaceRadiusTiles = (lvl: number): number => FRT[clamp(lvl, 1, FRT.length - 1)]!;
/** Pylon heat radius in tiles (prototype `pylR`). */
export const pylonRadiusTiles = (lvl: number, pipesLvl: number): number =>
  CITY.pylon.radiusBase + CITY.pylon.radiusPerLvl * (lvl - 1) + CITY.pylon.radiusPerPipes * pipesLvl;

export function heatSources(i: HeatInputs): HeatSource[] {
  const h = CITY.heat;
  const stormMul = i.storm ? h.stormRadiusMul : 1;
  const out: HeatSource[] = [
    {
      x: i.furnaceX,
      y: i.furnaceY - 10,
      r:
        furnaceRadiusTiles(i.furnaceLvl) *
        (i.fuel > 0 ? 1 : h.fuelOutRadiusMul) *
        stormMul *
        (i.overdrive ? h.overdriveRadiusMul : 1),
      power: i.furnaceLvl,
    },
  ];
  for (const p of i.pylons)
    if (p.active)
      out.push({ x: p.x, y: p.y - 10, r: pylonRadiusTiles(p.lvl, i.pipesLvl) * stormMul, power: p.lvl + 1 });
  if (i.seraAura)
    out.push({
      x: Math.round(i.seraAura.x / C) * C,
      y: Math.round(i.seraAura.y / C) * C,
      r: h.seraAuraRadius,
      power: h.seraAuraPower,
    });
  return out;
}

/** Stable signature so callers only recompute the field when a source meaningfully changed. */
export const heatSignature = (L: HeatSource[]): string =>
  L.map((s) => [s.x, s.y, s.r, s.power].map((v) => Math.round(v * 2)).join(',')).join('|');

export interface HeatField {
  heat: Float32Array;
  pow: Uint8Array;
}

export const createHeatField = (): HeatField => ({ heat: new Float32Array(N), pow: new Uint8Array(N) });

export function recomputeHeat(field: HeatField, noise: Float32Array, L: HeatSource[]): HeatField {
  const { heat, pow } = field;
  heat.fill(0);
  pow.fill(0);
  for (const s of L) {
    const cx = s.x / C;
    const cy = s.y / C;
    const r = s.r;
    const p = s.power;
    if (r <= 0) continue;
    const R = Math.ceil(r + 2);
    const x0 = Math.max(0, Math.floor(cx - R));
    const x1 = Math.min(GW - 1, Math.ceil(cx + R));
    const y0 = Math.max(0, Math.floor(cy - R));
    const y1 = Math.min(GH - 1, Math.ceil(cy + R));
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const i = idx(x, y);
        const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy) + noise[i]!;
        if (d < r) {
          const hv = 1 - d / (r + 0.001);
          if (hv > heat[i]!) heat[i] = hv;
          if (p > pow[i]!) pow[i] = p;
        }
      }
  }
  return field;
}

/** A cell can be (or stay) thawed. */
export const cellOk = (f: HeatField, hard: Uint8Array, i: number): boolean =>
  f.heat[i]! > 0 && f.pow[i]! >= hard[i]!;

const warmNb = (warm: Uint8Array, i: number) => {
  const x = i % GW;
  return (
    (x > 0 && warm[i - 1] === 1) ||
    (x < GW - 1 && warm[i + 1] === 1) ||
    (i >= GW && warm[i - GW] === 1) ||
    (i < N - GW && warm[i + GW] === 1)
  );
};
const coldNb = (warm: Uint8Array, i: number) => {
  const x = i % GW;
  return (
    (x > 0 && warm[i - 1] !== 1) ||
    (x < GW - 1 && warm[i + 1] !== 1) ||
    (i >= GW && warm[i - GW] !== 1) ||
    (i < N - GW && warm[i + GW] !== 1)
  );
};

/** Initial warm area on a fresh city: every heated cell that is not deep ice (prototype boot). */
export function initialWarm(f: HeatField, hard: Uint8Array): Uint8Array {
  const warm = new Uint8Array(N);
  for (let i = 0; i < N; i++) if (f.heat[i]! > 0 && !hard[i]) warm[i] = 1;
  return warm;
}

export interface ThawStepResult {
  thawed: number[];
  frozen: number[];
}

/**
 * One 0.1 s thaw tick (prototype `updThaw`): source cells thaw instantly, ok cells next to warm
 * ground thaw with a heat-weighted chance, and cells that lost heat refreeze from the cold edge.
 * Mutates `warm`.
 */
export function thawStep(
  warm: Uint8Array,
  f: HeatField,
  hard: Uint8Array,
  sources: HeatSource[],
  storm: boolean,
  rng: Rng,
): ThawStepResult {
  const h = CITY.heat;
  const thawed: number[] = [];
  const frozen: number[] = [];
  for (const s of sources)
    if (s.r > 0) {
      const i = cellAt(s.x, s.y);
      if (f.pow[i]! >= hard[i]! && warm[i] !== 1) {
        warm[i] = 1;
        thawed.push(i);
      }
    }
  const pf = storm ? h.refreezeStormChance : h.refreezeChance;
  const tl: number[] = [];
  const fl: number[] = [];
  for (let i = 0; i < N; i++) {
    const hv = f.heat[i]!;
    const ok = hv > 0 && f.pow[i]! >= hard[i]!;
    if (warm[i] !== 1) {
      if (
        ok &&
        warmNb(warm, i) &&
        rng() < (hard[i] ? h.thawDeepChance : h.thawBaseChance) + h.thawHeatChance * hv
      )
        tl.push(i);
    } else if (!ok && coldNb(warm, i) && rng() < pf) fl.push(i);
  }
  for (const i of tl)
    if (warm[i] !== 1) {
      warm[i] = 1;
      thawed.push(i);
    }
  for (const i of fl)
    if (warm[i] === 1) {
      warm[i] = 0;
      frozen.push(i);
    }
  return { thawed, frozen };
}

/**
 * The warm area `thawStep` converges to: every ok cell connected (4-neighbour, through ok cells)
 * to a heat source's own cell or to a cell that is already warm. Cells that are not ok go cold.
 */
export function steadyWarm(
  f: HeatField,
  hard: Uint8Array,
  sources: HeatSource[],
  prev?: Uint8Array,
): Uint8Array {
  const out = new Uint8Array(N);
  const stack: number[] = [];
  const push = (i: number) => {
    if (out[i] === 1 || !cellOk(f, hard, i)) return;
    out[i] = 1;
    stack.push(i);
  };
  for (const s of sources) if (s.r > 0) push(cellAt(s.x, s.y));
  if (prev) for (let i = 0; i < N; i++) if (prev[i] === 1) push(i);
  while (stack.length) {
    const i = stack.pop()!;
    const x = i % GW;
    if (x > 0) push(i - 1);
    if (x < GW - 1) push(i + 1);
    if (i >= GW) push(i - GW);
    if (i < N - GW) push(i + GW);
  }
  return out;
}

/** A deep-ice zone counts as melted once the cell at its centre is warm (prototype WORLD UPDATES). */
export const deepMelted = (warm: Uint8Array, zone: { x: number; y: number }): boolean =>
  warm[cellAt(zone.x, zone.y)] === 1;
