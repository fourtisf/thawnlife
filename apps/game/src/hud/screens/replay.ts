/**
 * Battle replay (prototype `playReplay`): a 5.2 s canvas animation of a world battle from its
 * `Replay` summary. Purely cosmetic: unit deaths, shots and damage numbers come from a RNG seeded
 * by the replay itself, so a replay looks the same every time it is watched.
 */
import { GAME_DATA, dataText, t } from '@thawline/content';
import { clamp, hashString, lerp, mulberry32, type Replay, type TroopType } from '@thawline/shared';
import { heroPortrait } from '../../render/painters';
import { beastIconCanvas, rr } from '../../render/map/painters';
import { esc } from '../format';
import type { ScreenHost } from './host';

const TAU = Math.PI * 2;
const W = 960;
const H = 420;
/** Seconds of animation (the result card fades in at 4.3 s). */
export const REPLAY_SEC = 5.2;
const ROWS: readonly TroopType[] = ['shield', 'lance', 'bow'];
const BX: Record<TroopType, number> = { shield: 340, lance: 240, bow: 140 };
const TC: Record<TroopType, string> = { shield: '#3f8fe0', lance: '#ff8a3d', bow: '#36b87a' };

interface Unit {
  k: TroopType;
  j: number;
  side: -1 | 1;
  dieAt: number;
  x: number;
  y: number;
}

/** Seed of a replay's cosmetic RNG. */
export const replaySeed = (r: Replay): number =>
  hashString(JSON.stringify([r.k, r.bt ?? '', r.m, r.lm, r.e, r.le, r.win, r.h]));

/** Units on one side (prototype `unitsFor`): up to 9 per type, the lost share marked to die. */
export function replayUnits(
  side: -1 | 1,
  cnt: Record<TroopType, number>,
  lost: Record<TroopType, number>,
  rnd: () => number,
): Unit[] {
  const out: Unit[] = [];
  const tot = Math.max(1, cnt.shield + cnt.lance + cnt.bow);
  for (const k of ROWS) {
    if (!cnt[k]) continue;
    const n = clamp(Math.round((cnt[k] / tot) * 18), 1, 9);
    const dead = Math.round((n * (lost[k] ?? 0)) / cnt[k]);
    for (let j = 0; j < n; j++) {
      const c = j % 3;
      const r = Math.floor(j / 3);
      const bx = side < 0 ? BX[k] : W - BX[k];
      out.push({
        k,
        j,
        side,
        dieAt: j < dead ? 1.4 + rnd() * 2.4 : 99,
        x: bx - (side < 0 ? c * 30 : -c * 30),
        y: 150 + r * 62 + c * 16,
      });
    }
  }
  return out;
}

export function playReplay(h: ScreenHost, rep: Replay, after?: () => void): void {
  const title = t(
    rep.k === 'rally'
      ? 'replay.rally'
      : rep.k === 'pvp'
        ? 'replay.pvp'
        : rep.k === 'def'
          ? 'replay.def'
          : 'replay.beast',
  );
  const html = `<div class="m-kicker">${esc(t('replay.kicker'))}</div><h2>${esc(title)}</h2><div class="repw"><canvas id="rpC" width="${W}" height="${H}"></canvas></div><div class="row" style="margin-top:10px"><button class="btn ghost sm" id="rpAgain">${esc(t('replay.again'))}</button><button class="btn ember sm" id="rpOk">${esc(t('replay.ok'))}</button></div>`;
  h.modal.open(html);
  const cv = h.modal.$('rpC') as HTMLCanvasElement | null;
  const g = cv?.getContext('2d');
  const ok = h.modal.$('rpOk');
  if (ok) ok.onclick = () => (after ? after() : h.modal.close());
  const again = h.modal.$('rpAgain');
  if (again) again.onclick = () => playReplay(h, rep, after);
  if (!cv || !g) return;
  const rnd = mulberry32(replaySeed(rep));
  const irand = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));
  const L = replayUnits(-1, rep.m, rep.lm, rnd);
  const R = replayUnits(1, rep.e, rep.le, rnd);
  const shots: { x: number; y: number; tx: number; ty: number; t: number; c: string }[] = [];
  const nums: { x: number; y: number; v: number; t: number; c: string }[] = [];
  let lastShot = 0;
  let flash = 0;
  const heroT = rep.h ? 1.9 : 99;
  const beastC = rep.bt ? beastIconCanvas(rep.bt) : null;
  const titan = rep.k === 'rally';
  const win = rep.win || titan;
  let heroC: HTMLCanvasElement | null = null;
  if (rep.h) {
    heroC = document.createElement('canvas');
    heroC.width = heroC.height = 120;
    heroPortrait(heroC, rep.h);
  }
  const icon = (k: string) => h.icon(k);
  const t0 = performance.now();
  let last = t0;
  let raf = 0;
  h.sfx('whoosh');
  const timers = [
    setTimeout(() => cv.isConnected && h.sfx('chop'), 900),
    setTimeout(() => cv.isConnected && h.sfx(win ? 'victory' : 'defeat'), 4300),
  ];

  const drawU = (u: Unit, tm: number, intro: number, clash: boolean) => {
    const dead = tm > u.dieAt;
    const a = dead ? Math.max(0, 1 - (tm - u.dieAt) * 2) : 1;
    if (a <= 0) return;
    const off = (1 - intro) * 300 * u.side;
    let x = u.x + off;
    let y = u.y;
    if (clash && !dead) {
      if (u.k === 'lance') x += -u.side * Math.min(70, (tm - 0.8) * 110);
      else if (u.k === 'shield') x += -u.side * Math.min(24, (tm - 0.8) * 30);
      y += Math.sin(tm * 9 + u.j) * 2;
    }
    g.globalAlpha = a;
    g.fillStyle = 'rgba(30,50,70,.28)';
    g.beginPath();
    g.ellipse(x, y + 19, 17, 5, 0, 0, TAU);
    g.fill();
    if (u.side > 0 && beastC) {
      g.save();
      g.beginPath();
      g.arc(x, y, 18, 0, TAU);
      g.clip();
      g.drawImage(beastC, x - 18, y - 18, 36, 36);
      g.restore();
      g.strokeStyle = '#ff5a6e';
      g.lineWidth = 3;
      g.beginPath();
      g.arc(x, y, 18, 0, TAU);
      g.stroke();
    } else {
      g.fillStyle = u.side > 0 ? '#3a2a36' : TC[u.k];
      g.beginPath();
      g.arc(x, y, 18, 0, TAU);
      g.fill();
      g.strokeStyle = u.side > 0 ? '#ff5a6e' : '#ffffff';
      g.lineWidth = 3;
      g.stroke();
      const s = icon(u.k);
      if (s && s.c.width) g.drawImage(s.c, x - 12, y - 12, 24, 24);
    }
    if (dead) {
      g.strokeStyle = 'rgba(255,70,90,.9)';
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(x - 9, y - 9);
      g.lineTo(x + 9, y + 9);
      g.moveTo(x + 9, y - 9);
      g.lineTo(x - 9, y + 9);
      g.stroke();
    }
    g.globalAlpha = 1;
  };

  const loop = (n: number) => {
    if (!cv.isConnected) {
      cancelAnimationFrame(raf);
      timers.forEach(clearTimeout);
      return;
    }
    const tm = (n - t0) / 1000;
    const step = Math.min(0.05, (n - last) / 1000);
    last = n;
    g.clearRect(0, 0, W, H);
    const gr = g.createLinearGradient(0, 0, 0, H);
    gr.addColorStop(0, '#7fa8c8');
    gr.addColorStop(0.45, '#c8dcea');
    gr.addColorStop(1, '#eef5fa');
    g.fillStyle = gr;
    g.fillRect(0, 0, W, H);
    g.fillStyle = 'rgba(120,150,180,.45)';
    g.beginPath();
    g.moveTo(0, 120);
    const ridge = [
      [80, 70],
      [170, 105],
      [260, 50],
      [360, 100],
      [470, 60],
      [560, 95],
      [650, 40],
      [760, 90],
      [860, 62],
      [960, 100],
    ];
    for (const p of ridge) g.lineTo(p[0]!, p[1]!);
    g.lineTo(W, 140);
    g.lineTo(0, 140);
    g.closePath();
    g.fill();
    g.fillStyle = 'rgba(255,255,255,.75)';
    for (const p of [
      [260, 50],
      [470, 60],
      [650, 40],
      [860, 62],
    ]) {
      g.beginPath();
      g.moveTo(p[0]! - 18, p[1]! + 16);
      g.lineTo(p[0]!, p[1]!);
      g.lineTo(p[0]! + 18, p[1]! + 16);
      g.closePath();
      g.fill();
    }
    const gg = g.createLinearGradient(0, 130, 0, H);
    gg.addColorStop(0, '#dfeaf2');
    gg.addColorStop(1, '#f6fafd');
    g.fillStyle = gg;
    g.fillRect(0, 130, W, H - 130);
    g.fillStyle = 'rgba(160,190,215,.25)';
    for (let k = 0; k < 16; k++) {
      g.beginPath();
      g.ellipse((k * 173) % W, 170 + ((k * 67) % 230), 70, 8, 0, 0, TAU);
      g.fill();
    }
    g.strokeStyle = 'rgba(255,160,90,.25)';
    g.setLineDash([8, 10]);
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(W / 2, 140);
    g.lineTo(W / 2, H - 10);
    g.stroke();
    g.setLineDash([]);
    const intro = Math.min(1, tm / 0.7);
    const clash = tm > 0.8 && tm < 4.2;
    if (titan) {
      const tx = W - 200 + (1 - intro) * 260;
      const ty = 230;
      g.fillStyle = 'rgba(30,50,70,.25)';
      g.beginPath();
      g.ellipse(tx, ty + 90, 90, 18, 0, 0, TAU);
      g.fill();
      const tg = g.createLinearGradient(0, ty - 140, 0, ty + 80);
      tg.addColorStop(0, '#eaf8ff');
      tg.addColorStop(1, '#7fb8de');
      g.fillStyle = tg;
      g.beginPath();
      const pts = [
        [-50, 86],
        [-60, -20],
        [-90, -40],
        [-70, -90],
        [-30, -84],
        [-24, -130],
        [24, -130],
        [30, -84],
        [70, -90],
        [90, -40],
        [60, -20],
        [50, 86],
      ];
      pts.forEach(([x, y], i) => (i ? g.lineTo(tx + x!, ty + y!) : g.moveTo(tx + x!, ty + y!)));
      g.closePath();
      g.fill();
      g.fillStyle = '#8fe3ff';
      g.fillRect(tx - 16, ty - 112, 10, 6);
      g.fillRect(tx + 6, ty - 112, 10, 6);
    } else for (const u of R) drawU(u, tm, intro, clash);
    for (const u of L) drawU(u, tm, intro, clash);
    if (clash && tm - lastShot > 0.09) {
      lastShot = tm;
      const sh = L.filter((u) => tm < u.dieAt && (u.k === 'bow' || rnd() < 0.3));
      const eh = titan ? [] : R.filter((u) => tm < u.dieAt && (u.k === 'bow' || rnd() < 0.3));
      const a = sh[irand(0, Math.max(0, sh.length - 1))];
      const b = titan ? { x: W - 200, y: 200 } : R.find((u) => tm < u.dieAt);
      if (a && b)
        shots.push({
          x: a.x,
          y: a.y,
          tx: b.x + (rnd() * 24 - 12),
          ty: b.y + (rnd() * 24 - 12),
          t: 0,
          c: '#ffb35c',
        });
      const c2 = eh[irand(0, Math.max(0, eh.length - 1))];
      const d = L.find((u) => tm < u.dieAt);
      if (c2 && d) shots.push({ x: c2.x, y: c2.y, tx: d.x, ty: d.y, t: 0, c: '#ff8a9a' });
    }
    for (let i = shots.length - 1; i >= 0; i--) {
      const s = shots[i]!;
      s.t += step * 2.4;
      const p = Math.min(1, s.t);
      const x = lerp(s.x, s.tx, p);
      const y = lerp(s.y, s.ty, p) - Math.sin(p * Math.PI) * 40;
      g.strokeStyle = s.c;
      g.lineWidth = 3.5;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x - (s.tx - s.x) * 0.06, y - (s.ty - s.y) * 0.06 + 3);
      g.stroke();
      g.fillStyle = '#fff';
      g.beginPath();
      g.arc(x, y, 2.4, 0, TAU);
      g.fill();
      if (p >= 1) {
        shots.splice(i, 1);
        nums.push({ x: s.tx, y: s.ty - 20, v: irand(12, 96), t: 0, c: s.c });
      }
    }
    for (let i = nums.length - 1; i >= 0; i--) {
      const q = nums[i]!;
      q.t += step;
      g.globalAlpha = Math.max(0, 1 - q.t * 1.4);
      g.fillStyle = q.c;
      g.font = '900 16px Inter,system-ui,sans-serif';
      g.textAlign = 'center';
      g.fillText('-' + q.v, q.x, q.y - q.t * 30);
      g.globalAlpha = 1;
      if (q.t > 0.8) nums.splice(i, 1);
    }
    if (rep.h && heroC && tm > heroT && tm < heroT + 1.3) {
      const p = (tm - heroT) / 1.3;
      const hd = GAME_DATA.heroes[rep.h];
      if (p < 0.1) flash = 1;
      const x = lerp(-200, 140, Math.min(1, p * 5));
      g.fillStyle = 'rgba(8,18,30,.75)';
      rr(g, x - 20, 40, 330, 64, 16);
      g.fill();
      g.drawImage(heroC, x - 12, 46, 52, 52);
      g.fillStyle = '#ffd9a8';
      g.font = '900 12px Inter,system-ui,sans-serif';
      g.textAlign = 'left';
      g.fillText((hd?.name ?? '').toUpperCase(), x + 50, 64);
      g.fillStyle = '#fff';
      g.font = '900 24px Cinzel,Georgia,serif';
      g.fillText(dataText.heroUlt(rep.h), x + 50, 92);
      g.strokeStyle = `rgba(255,220,150,${1 - p})`;
      g.lineWidth = 8;
      g.beginPath();
      g.arc(W - 220, 220, 40 + p * 220, 0, TAU);
      g.stroke();
    }
    if (flash > 0) {
      g.fillStyle = `rgba(255,255,255,${flash * 0.6})`;
      g.fillRect(0, 0, W, H);
      flash = Math.max(0, flash - 0.05);
    }
    if (tm > 4.3) {
      const p = Math.min(1, (tm - 4.3) / 0.4);
      g.fillStyle = `rgba(6,14,24,${0.55 * p})`;
      g.fillRect(0, 0, W, H);
      g.save();
      g.translate(W / 2, H / 2);
      g.scale(0.6 + 0.4 * p, 0.6 + 0.4 * p);
      g.globalAlpha = p;
      g.font = '900 72px Cinzel,Georgia,serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = win ? '#ffd9a8' : '#ffb0bd';
      g.shadowColor = win ? 'rgba(255,140,60,.9)' : 'rgba(255,90,110,.9)';
      g.shadowBlur = 30;
      g.fillText(t(titan ? 'replay.rallyDone' : rep.win ? 'replay.victory' : 'replay.defeat'), 0, 0);
      g.restore();
    }
    cv.dataset.played = tm >= REPLAY_SEC ? '1' : '';
    if (tm < REPLAY_SEC + 0.4) raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);
}
