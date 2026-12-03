/**
 * The prototype's world-map code (marches, beasts, rallies, fishing) running in a Node VM, shared
 * by the world and alliance tests.
 */
import vm from 'node:vm';
import type { Troops } from '../../src';
import { protoBlock, protoLine } from './prototype';

export interface ProtoObj {
  id: string;
  k: string;
  t?: string;
  lv?: number;
  x: number;
  y: number;
  ch?: number;
  name?: string;
  tag?: string;
  f?: number;
  fl?: number;
  w?: Record<string, number>;
  sh?: boolean;
}
export interface ProtoMarch {
  id: number;
  tr0?: number;
  allies?: number;
  k: string;
  tid: string;
  tr: Troops;
  t0: number;
  ta: number;
  tw?: number;
  tb0?: number;
  tb?: number;
  st: string;
  want?: number;
  res: Record<string, number> | null;
  art?: string | null;
}
export interface Proto {
  S: Record<string, unknown> & {
    marches: ProtoMarch[];
    troops: Troops;
    wounded: Troops;
    got: Record<string, number>;
  };
  B: Record<string, unknown>;
  WM: {
    objs: ProtoObj[];
    gen(): void;
    buildTerrain(): void;
    get(id: string): ProtoObj;
    beastArmy(o: ProtoObj): Troops;
    titanMax(): number;
    titanArmy(): Troops;
  };
  setNow(t: number): void;
  setRandom(r: () => number): void;
  sendMarch(k: string, o: ProtoObj, tr: Troops, hero: string | null): boolean;
  recall(id: number): void;
  updMarches(): void;
  beastRew(o: { lv: number }): Record<string, number>;
  marchSpd(): number;
  loadOf(tr: Troops): number;
  rollFish(): number;
  digLoot(o: { id: string }): Record<string, number>;
  scouts(n: number): Troops | null;
  getArt(): string | null;
  setArt(v: string | null): void;
  makeArmy(pow: number, wts: Record<string, number>, maxTier: number): Troops;
  powT(tr: Troops): number;
  armyBon(hero: string | null): { atk: number; hp: number };
  /** Chief power the prototype's rivals scale with (`power()`). */
  setPow(p: number): void;
  /** Prototype `resolveRaid` (set `S.raid` first). */
  resolveRaid(): void;
}

export function loadProto(): Proto {
  const src = [
    protoLine('const TAU=Math.PI*2'),
    protoLine('function mulberry32'),
    'let NOW=0;const now=()=>NOW;let RNG=Math.random;Math.random=()=>RNG();let POW=0;const power=()=>POW;',
    `const S={seed:1,pity:0,heroes:{},hlv:{},hstar:{},gear:{hood:0,coat:0,gloves:0,charm:0,boots:0,belt:0},pets:{fox:{lv:1,cd:0}},chiefLv:1,chiefXp:0,gems:0,alloy:0,
      wounded:{shield:[0,0,0,0],lance:[0,0,0,0],bow:[0,0,0,0]},troops:{shield:[0,0,0,0],lance:[0,0,0,0],bow:[0,0,0,0]},marches:[],mseq:1,
      st2:{marches:0,gathered:0,beasts:0,dig:0,explore:0},st:{kills:0},wm:{nd:{},bk:{},rv:{},scout:{},dug:{},titanLv:1,titanHp:0},
      skin:'frost',warcry:0,laws:[],arts:{},tok:0,story:{done:[],choice:[],pending:[]},got:{}};`,
    'const B={};const law=id=>S.laws.includes(id);const atLv=()=>0;const vipLv=()=>0;',
    'const grant=r=>{for(const k in r)S.got[k]=(S.got[k]||0)+r[k];};',
    'const mail=()=>{};const banner=()=>{};const toast=()=>{};const Snd={sfx(){}};const rwHtml=()=>"";const trRows=()=>"";',
    'const fmtN=String;const fmtT=String;const playReplay=()=>{};const $=()=>({classList:{contains:()=>true,remove(){},add(){}}});',
    'const setTimeout=f=>f();const icI=()=>"";const ic=()=>"";',
    protoBlock('const HEROES={', 'const scaleCost='),
    protoBlock('const TTYPES=', '/* bonuses */'),
    protoBlock('const GEAR=', '/* battle */'),
    protoBlock('function agg', '/* troop icons'),
    protoBlock('const MW=2600', 'function threat('),
    protoLine('function beastRew'),
    protoBlock('const marchProg=', '/* ---------- march dialog'),
    protoBlock('const ARTS=', 'const CH='),
    protoBlock('const CH=', 'const chOk='),
    protoLine('const chOk='),
    protoLine('const chState='),
    protoLine('const storySpd='),
    protoBlock('function storyArrive', 'function siteCard'),
    protoLine('const digUp='),
    protoLine('function digLoot'),
    protoLine('let m_art'),
    protoLine('function scouts'),
    protoBlock('const FISH=', 'function openFishing'),
    protoLine('const byType='),
    protoLine('function mkRep'),
    `out.p={S,B,WM,setNow:t=>{NOW=t},setRandom:r=>{RNG=r},sendMarch,recall,updMarches,beastRew,marchSpd,loadOf,rollFish,digLoot,scouts,getArt:()=>m_art,setArt:v=>{m_art=v},makeArmy,powT,armyBon,setPow:p=>{POW=p},resolveRaid};`,
  ].join('\n');
  const ctx = { out: {} as { p?: Proto } };
  vm.runInNewContext(src, ctx);
  const p = ctx.out.p!;
  p.WM.buildTerrain = () => {};
  return p;
}
