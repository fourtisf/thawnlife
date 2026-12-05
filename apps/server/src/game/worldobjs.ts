/**
 * Shared world objects. Positions come from the state seed (`sectorDefs`); the live state (units
 * left, respawn time, occupant, Titan HP) is a sparse `WorldObject` row created the first time a
 * march needs the object. Marches lock the rows they touch (`SELECT … FOR UPDATE`, always after
 * the player's own city row), so two players cannot take the same units or kill the same camp.
 */
import { WORLD, pacingFor } from '@thawline/content';
import {
  newbieUntil,
  protectedUntil,
  objDef,
  sectorDefs,
  sectorKey,
  sectorOfId,
  stateSize,
  titanMaxHp,
  type CityTile,
  type ObjDef,
  type WorldObj,
  type WorldObjWire,
} from '@thawline/shared';
import { Prisma } from '@prisma/client';
import type { Db, Tx } from '../db';
import { GameError } from '../errors';
import { pvpData } from './pvp';
import type { StateInfo } from './states';
import { viewKey, type ViewCache } from './viewcache';

interface ObjRow {
  id: string;
  left: number | null;
  readyAt: Date | null;
  occ: string | null;
  hp: number | null;
  lv: number | null;
}

export const sectorOfObj = (id: string): string => {
  const s = sectorOfId(id);
  return s ? sectorKey(s.sx, s.sy) : '';
};

const objOf = (d: ObjDef, r: ObjRow | undefined): WorldObj => ({
  ...d,
  // a titan's level rises with each kill (M5)
  lv: r?.lv ?? d.lv,
  left: r?.left ?? null,
  readyAt: r?.readyAt ? r.readyAt.getTime() : null,
  occ: r?.occ ?? null,
  hp: r ? r.hp : d.k === 'titan' ? titanMaxHp(d.lv) : null,
});

/** The live part of an object, for change detection. */
export const objSig = (o: WorldObj): string => `${o.left}|${o.readyAt}|${o.occ}|${o.hp}|${o.lv}`;

/**
 * Lock and load objects by id (unknown ids are skipped). Rows are created on first use. Ids are
 * locked in sorted order.
 */
export async function lockObjects(tx: Tx, s: StateInfo, ids: string[]): Promise<WorldObj[]> {
  const defs = [...new Set(ids)]
    .sort()
    .map((id) => objDef(s.seed, id))
    .filter((d): d is ObjDef => !!d);
  if (!defs.length) return [];
  await tx.worldObject.createMany({
    data: defs.map((d) => ({
      stateId: s.id,
      id: d.id,
      sector: sectorOfObj(d.id),
      hp: d.k === 'titan' ? titanMaxHp(d.lv) : null,
    })),
    skipDuplicates: true,
  });
  const rows = await tx.$queryRaw<ObjRow[]>`
    SELECT "id", "left", "readyAt", "occ", "hp", "lv" FROM "WorldObject"
    WHERE "stateId" = ${s.id} AND "id" IN (${Prisma.join(defs.map((d) => d.id))})
    ORDER BY "id" FOR UPDATE`;
  const byId = new Map(rows.map((r) => [r.id, r]));
  return defs.map((d) => objOf(d, byId.get(d.id)));
}

export async function saveObject(tx: Tx, stateId: number, o: WorldObj): Promise<void> {
  await tx.worldObject.update({
    where: { stateId_id: { stateId, id: o.id } },
    data: {
      left: o.left,
      readyAt: o.readyAt === null ? null : new Date(o.readyAt),
      occ: o.occ,
      hp: o.hp,
      lv: o.k === 'titan' ? o.lv : null,
    },
  });
}

// ------------------------------------------------------------------ view

interface SectorView {
  objs: WorldObjWire[];
  cities: Omit<CityTile, 'me'>[];
}

const wireObj = (o: WorldObj, now: number): WorldObjWire => {
  // a refill or respawn whose time has come shows as available
  const back = o.readyAt !== null && o.readyAt <= now;
  return {
    id: o.id,
    k: o.k,
    t: o.t,
    lv: o.lv,
    x: o.x,
    y: o.y,
    left: back && o.k === 'node' ? null : o.left,
    readyAt: back ? null : o.readyAt,
    busy: !!o.occ && !(back && o.k === 'dig'),
    hp: o.hp,
  };
};

/** A city is hidden from the map once its chief has been away this long with a low furnace. */
const STALE_MS = 3 * 86_400_000;
const STALE_FURNACE = 5;

async function buildSector(db: Db, s: StateInfo, sx: number, sy: number, now: number): Promise<SectorView> {
  const key = sectorKey(sx, sy);
  const defs = sectorDefs(s.seed, sx, sy);
  const rows = await db.worldObject.findMany({
    where: { stateId: s.id, sector: key },
    select: { id: true, left: true, readyAt: true, occ: true, hp: true, lv: true },
  });
  const byId = new Map(rows.map((r) => [r.id, r]));
  const per = WORLD.state.citiesPerSector;
  const base = (sy * s.sectorsX + sx) * per;
  const cities = await db.city.findMany({
    where: {
      stateId: s.id,
      slot: { gte: base, lt: base + per },
      // abandoned starter cities (gone for days, furnace still low) stay off the map
      NOT: {
        furnaceLvl: { lt: STALE_FURNACE },
        player: { is: { lastSeenAt: { lt: new Date(now - STALE_MS) } } },
      },
    },
    select: {
      playerId: true,
      slot: true,
      power: true,
      furnaceLvl: true,
      shieldUntil: true,
      profile: true,
      pvp: true,
      player: {
        select: {
          name: true,
          createdAt: true,
          meta: { select: { chiefLv: true } },
          member: { select: { alliance: { select: { tag: true } } } },
        },
      },
    },
  });
  return {
    objs: defs.objs.map((d) => wireObj(objOf(d, byId.get(d.id)), now)),
    cities: cities.flatMap((c) => {
      const pos = defs.slots[(c.slot ?? 0) - base];
      if (c.slot === null || !pos) return [];
      return [
        {
          slot: c.slot,
          x: pos.x,
          y: pos.y,
          name: c.player.name,
          power: c.power,
          furnaceLvl: c.furnaceLvl,
          chiefLv: c.player.meta?.chiefLv ?? 1,
          id: c.playerId,
          tag: c.player.member?.alliance.tag ?? null,
          protectedUntil: protectedUntil(
            c.shieldUntil.getTime(),
            newbieUntil(
              c.player.createdAt.getTime(),
              pvpData(c.pvp).givenUp,
              pacingFor(c.profile === 'demo' ? 'demo' : 'production'),
            ),
          ),
        },
      ];
    }),
  };
}

export interface ViewBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Objects and cities of every sector touching the box (sector views cached for a few seconds). */
export async function worldView(
  db: Db,
  cache: ViewCache,
  s: StateInfo,
  box: ViewBox,
  /** The viewer's own city, fresh from the database (cached sector views may predate it). */
  mine: Omit<CityTile, 'me'> | null,
  now: number,
): Promise<{ objs: WorldObjWire[]; cities: CityTile[] }> {
  if (box.w > WORLD.view.maxW || box.h > WORLD.view.maxH || box.w < 0 || box.h < 0)
    throw new GameError('view_too_big');
  const size = stateSize(s);
  const { w, h } = WORLD.sector;
  const x0 = Math.max(0, Math.floor(Math.max(0, box.x) / w));
  const y0 = Math.max(0, Math.floor(Math.max(0, box.y) / h));
  const x1 = Math.min(s.sectorsX - 1, Math.floor(Math.min(size.w - 1, box.x + box.w) / w));
  const y1 = Math.min(s.sectorsY - 1, Math.floor(Math.min(size.h - 1, box.y + box.h) / h));
  const objs: WorldObjWire[] = [];
  const cities: CityTile[] = [];
  for (let sy = y0; sy <= y1; sy++)
    for (let sx = x0; sx <= x1; sx++) {
      const k = viewKey(s.id, sectorKey(sx, sy));
      let v: SectorView | null = null;
      const hit = await cache.get(k);
      if (hit) {
        try {
          v = JSON.parse(hit) as SectorView;
        } catch {
          v = null;
        }
      }
      if (!v) {
        v = await buildSector(db, s, sx, sy, now);
        await cache.set(k, JSON.stringify(v), WORLD.view.cacheSec);
      }
      objs.push(...v.objs);
      for (const c of v.cities) if (c.slot !== mine?.slot) cities.push({ ...c, me: false });
      if (mine && Math.floor(mine.slot / WORLD.state.citiesPerSector) === sy * s.sectorsX + sx)
        cities.push({ ...mine, me: true });
    }
  return { objs, cities };
}
