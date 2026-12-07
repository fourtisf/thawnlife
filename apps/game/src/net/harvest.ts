/**
 * Collects what the client sim gathered, delivered, opened and killed between harvest reports
 * (`POST /city/harvest`, every ~10 s). The server validates each report against plausibility caps.
 */
import { CITY } from '@thawline/content';
import type { HarvestReportBody } from '@thawline/shared';
import type { EnemyKind, Item, SimLog } from '../sim/types';

/** Unreported effects the client already shows; added on top of server state when reconciling. */
export interface PendingEffects {
  wood: number;
  coal: number;
  meat: number;
  stats: { wood: number; mined: number; fed: number; kills: number; chests: number };
}

export class HarvestLog implements SimLog {
  /** Last seq the server acknowledged (from `city.harvestSeq`). */
  seq = 0;
  private chops = new Map<number, number>();
  private mines = new Map<number, number>();
  private chiefChops = 0;
  private chiefMines = 0;
  private dw = 0;
  private dc = 0;
  private chests: number[] = [];
  private wolves = 0;
  private wraiths = 0;
  private dirtySince = 0;
  private inflight: HarvestReportBody | null = null;
  /** Something the player waits to see (chest loot): report now instead of on the cadence. */
  onUrgent?: () => void;

  constructor(private readonly now: () => number = () => Date.now()) {}

  gathered(kind: 'tree' | 'coal', index: number, byChief: boolean): void {
    this.touch();
    const m = kind === 'tree' ? this.chops : this.mines;
    m.set(index, (m.get(index) ?? 0) + 1);
    if (byChief) {
      if (kind === 'tree') this.chiefChops++;
      else this.chiefMines++;
    }
  }

  delivered(item: Item): void {
    this.touch();
    if (item === 'wood') this.dw++;
    else this.dc++;
  }

  chestOpened(index: number): void {
    this.touch();
    if (!this.chests.includes(index)) this.chests.push(index);
    this.onUrgent?.();
  }

  killed(kind: EnemyKind): void {
    this.touch();
    if (kind === 'wolf') this.wolves++;
    else this.wraiths++;
  }

  private touch(): void {
    if (!this.dirtySince) this.dirtySince = this.now();
  }

  get empty(): boolean {
    return !this.dirtySince && !this.inflight;
  }

  /** Age of the oldest unreported fact (ms), 0 when empty. */
  age(): number {
    if (this.inflight) return Infinity;
    return this.dirtySince ? this.now() - this.dirtySince : 0;
  }

  /** Effects of the unsent buffer plus an unacknowledged report. */
  pending(): PendingEffects {
    const f = this.inflight;
    const dw = this.dw + (f?.delivered.w ?? 0);
    const dc = this.dc + (f?.delivered.c ?? 0);
    const wolves = this.wolves + (f?.kills.wolf ?? 0);
    const kills = wolves + this.wraiths + (f?.kills.wraith ?? 0);
    return {
      wood: dw,
      coal: dc * CITY.gather.coalPerLump,
      meat: wolves * CITY.kills.wolfMeat,
      stats: {
        wood: this.chiefChops + (f?.chiefChops ?? 0),
        mined: this.chiefMines + (f?.chiefMines ?? 0),
        fed: dc,
        kills,
        chests: this.chests.length + (f?.chests.length ?? 0),
      },
    };
  }

  /**
   * The report to send: the unacknowledged one again (same seq, the server dedupes it), else
   * everything collected so far.
   */
  next(): HarvestReportBody | null {
    if (this.inflight) return this.inflight;
    this.inflight = this.take();
    return this.inflight;
  }

  /** The server answered the report with this seq (applied or duplicate). */
  ack(seq: number): void {
    if (this.inflight?.seq === seq) this.inflight = null;
    if (seq > this.seq) this.seq = seq;
  }

  get hasInflight(): boolean {
    return !!this.inflight;
  }

  private take(): HarvestReportBody | null {
    if (this.empty) return null;
    const r: HarvestReportBody = {
      seq: ++this.seq,
      chops: split([...this.chops], CITY.gather.logsPerTree),
      mines: split([...this.mines], CITY.gather.coalPerRichRock),
      chiefChops: this.chiefChops,
      chiefMines: this.chiefMines,
      delivered: { w: this.dw, c: this.dc },
      chests: this.chests,
      kills: { wolf: this.wolves, wraith: this.wraiths },
    };
    this.chops = new Map();
    this.mines = new Map();
    this.chiefChops = this.chiefMines = this.dw = this.dc = this.wolves = this.wraiths = 0;
    this.chests = [];
    this.dirtySince = 0;
    return r;
  }
}

/**
 * The schema caps one entry at a full tree / rich rock; a regrown spot chopped twice within a
 * window is sent as two entries.
 */
function split(entries: [number, number][], max: number): [number, number][] {
  const out: [number, number][] = [];
  for (const [i, n] of entries) {
    let left = n;
    while (left > 0) {
      const k = Math.min(max, left);
      out.push([i, k]);
      left -= k;
    }
  }
  return out;
}
