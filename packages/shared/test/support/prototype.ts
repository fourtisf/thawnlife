/**
 * Runs pieces of the original prototype (docs/Thawline.html) inside a Node VM so the port can be
 * checked against the real thing instead of against a re-reading of it. Only pure logic is
 * extracted (no DOM/canvas).
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const HTML = readFileSync(fileURLToPath(new URL('../../../../docs/Thawline.html', import.meta.url)), 'utf8');
const LINES = HTML.split('\n');

/** The source line starting with `prefix` (first match). */
export function protoLine(prefix: string): string {
  const l = LINES.find((x) => x.startsWith(prefix));
  if (!l) throw new Error(`prototype line not found: ${prefix}`);
  return l;
}

/** Lines from the one starting with `from` up to (excluding) the one starting with `to`. */
export function protoBlock(from: string, to: string): string {
  const a = LINES.findIndex((x) => x.startsWith(from));
  if (a < 0) throw new Error(`prototype block start not found: ${from}`);
  const b = LINES.findIndex((x, i) => i > a && x.startsWith(to));
  if (b < 0) throw new Error(`prototype block end not found: ${to}`);
  return LINES.slice(a, b).join('\n');
}

export interface ProtoWorld {
  trees: { x: number; y: number; s: number; v: number; seed: number }[];
  coals: { x: number; y: number; s: number; rich: boolean; coal: number }[];
  ices: { x: number; y: number }[];
  chests: { x: number; y: number; big: boolean }[];
  dens: { x: number; y: number; spawnT: number }[];
  deeps: { x: number; y: number; r: number; need: number }[];
  rocks: { x: number; y: number; s: number }[];
  pod: { x: number; y: number };
  nz: Float32Array;
  hardG: Uint8Array;
  warm: Uint8Array;
  heatG: Float32Array;
  powG: Uint8Array;
}

/** Generate a city exactly the way the prototype's boot() does for `seed`. */
export function prototypeWorld(seed: number): ProtoWorld {
  const src = [
    "'use strict';",
    protoLine('const TAU=Math.PI*2'),
    protoLine('const D2='),
    protoLine('function mulberry32'),
    protoLine('let SR=Math.random'),
    protoBlock('const C=24,GW=104', 'const maskC='),
    'const paintMask=()=>{};',
    protoLine('function thawCell'),
    protoBlock('function genNoise', '/* ================= STATE'),
    'const S={seed:0,res:{pipes:0},bliz:{state:"calm"},fuel:24,overdrive:0,seraAura:0};const P={x:0,y:0};',
    'const trees=[],coals=[],ices=[],chests=[],dens=[],rocks=[],tents=[],deeps=[];let pod=null,furnace=null;const B={},plots=[];',
    "const pylons=()=>Object.values(B).filter(b=>b.kind==='pylon');",
    protoLine('const fuelMaxL='),
    protoLine('const pylR='),
    protoBlock('const BDEF={', 'const RES={'),
    protoBlock('function addB', 'function spawnWolf'),
    protoBlock('function heatSources', 'function updHeat'),
    'SR=mulberry32(SEED);genNoise();initWorld();SR=Math.random;',
    'recomputeHeat(heatSources());for(let i=0;i<N;i++)if(heatG[i]>0&&!hardG[i]){warm[i]=1;warmN++;}',
    'OUT={trees,coals,ices,chests,dens,deeps,rocks,pod,nz,hardG,warm,heatG,powG};',
  ].join('\n');
  const ctx: Record<string, unknown> = { SEED: seed, OUT: null, Math, Object, Uint8Array, Float32Array };
  vm.runInNewContext(src, ctx);
  return ctx.OUT as ProtoWorld;
}
