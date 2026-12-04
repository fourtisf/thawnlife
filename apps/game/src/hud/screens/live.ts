/**
 * Live events (prototype `openHoC`, `openFest`, `openWheel`): the Hall of Chiefs (today's theme,
 * points, milestones and today's board), the Frost Festival (weekly stock bought with tokens) and
 * the Lucky Wheel (a free spin a day, paid spins, the odds, and the spin animation that lands on
 * the segment the server rolled). Admin switches close an event; local play has no state board.
 */
import { GAME_DATA, t } from '@thawline/content';
import type { FestivalBody, HallBody, WheelBody, WheelSpinResultBody } from '@thawline/shared';
import type { LiveEvent } from '../../net/shop-port';
import { esc, icI } from '../format';
import { festView, hallView, wheelTarget, wheelView } from '../shop-model';
import { lootHtml } from '../world-model';
import { chiefTitle } from './profile';
import type { ScreenHost } from './host';

const TAU = Math.PI * 2;
const SPIN_MS = 3800;

/** A screen's skeleton while its data loads, or the note that the event is closed. */
function placeholder(h: ScreenHost, id: string, title: string, closed: boolean): void {
  h.modal.open(
    `<div id="${id}"><div class="m-kicker">${esc(t('wheel.kicker'))}</div><h2>${esc(title)}</h2><div class="note">${esc(t(closed ? 'live.closed' : 'live.loading'))}</div></div>`,
  );
}

/** Load a screen's data and show it, unless the event is switched off (admin) or the player left. */
function load<B>(
  h: ScreenHost,
  ev: LiveEvent,
  id: string,
  title: string,
  get: () => Promise<B | null>,
  show: (b: B) => void,
): void {
  const closed = () => !h.shop.config[ev];
  placeholder(h, id, title, closed());
  h.track('screen_view', { screen: ev });
  if (closed()) return;
  void h.shop
    .loadConfig()
    .then(() => (closed() ? null : get()))
    .then((b) => {
      if (!h.modal.$(id)) return;
      if (b && !closed()) show(b);
      else if (closed()) h.modal.reopen(() => placeholder(h, id, title, true));
    });
}

// ------------------------------------------------------------------ Hall of Chiefs

export function openHall(h: ScreenHost): void {
  let busy = false;
  const draw = (b: HallBody): string => {
    const v = hallView(b, h.city.now(), chiefTitle(h.city.chiefName));
    const ms = v.milestones
      .map((m) => {
        const btn =
          m.state === 'claimed'
            ? `<span class="pill2 good">${esc(t('hall.claimed'))}</span>`
            : `<button class="btn ${m.state === 'ready' ? 'ember' : 'ghost'} sm" data-hoc="${m.i}" ${m.state === 'ready' && !busy ? '' : 'disabled'}>${esc(t('hall.claim'))}</button>`;
        return `<div class="li"><b class="hocm">${esc(m.pts)}</b><div class="grow"><div class="tbar" style="margin:0 0 6px"><i style="width:${m.pct}%"></i></div><div class="items" style="margin:0">${lootHtml(m.reward)}</div></div>${btn}</div>`;
      })
      .join('');
    const board = !h.shop.online
      ? `<div class="note">${esc(t('hall.boardOffline'))}</div>`
      : v.rows.length
        ? `<div class="rk" style="max-height:none">${v.rows
            .map(
              (r) =>
                `<div class="rkr ${r.me ? 'me' : ''}" style="grid-template-columns:34px 1fr auto"><span class="rkn ${r.rank <= 3 ? 'top' + (r.rank - 1) : ''}">${r.rank}</span><b>${esc(r.name)}</b><span>${esc(r.value)}</span></div>`,
            )
            .join('')}</div>`
        : `<div class="note">${esc(t('hall.empty'))}</div>`;
    return `<div id="hallScreen"><div class="m-kicker">${esc(v.kicker)}</div><h2>${esc(t('hall.title'))}</h2>
      <div class="feat"><span class="ftag">${esc(t('hall.today'))}</span><h3>${esc(v.theme)}</h3><div style="color:#ffe6d2;font:500 12.5px Inter,system-ui,sans-serif">${esc(v.desc)}</div><div class="tk-top" style="margin-top:8px"><b class="tk-pts">${esc(v.points)}</b><span class="tk-sub">${esc(t('hall.pts'))}</span></div></div>
      <div class="list">${ms}</div>
      <div class="sec">${esc(t('hall.leaders'))}</div>${board}</div>`;
  };
  const show = (b: HallBody) => {
    h.modal.reopen(() => {
      h.modal.open(draw(b));
      for (const el of h.modal.all('[data-hoc]'))
        el.onclick = () => {
          if (busy) return;
          busy = true;
          el.setAttribute('disabled', '');
          void h.shop.claimHall(Number(el.dataset.hoc)).then((r) => {
            busy = false;
            if (!h.modal.$('hallScreen')) return;
            if (!r) {
              if (!h.shop.config.hall)
                h.modal.reopen(() => placeholder(h, 'hallScreen', t('hall.title'), true));
              else show(b);
              return;
            }
            h.fly.reward(r.reward, el);
            h.sfx('win');
            h.save();
            show(r.view);
          });
        };
    });
  };
  load(h, 'hall', 'hallScreen', t('hall.title'), () => h.shop.hall(), show);
}

// ------------------------------------------------------------------ Frost Festival

export function openFest(h: ScreenHost): void {
  let busy = false;
  const draw = (b: FestivalBody): string => {
    const v = festView(b, h.city.now(), h.shop.config.festival && !busy);
    const cards = v.items
      .map(
        (f) =>
          `<div class="card fcard"><h4>${esc(f.name)}</h4><div class="d">${f.bonus !== null ? esc(f.bonus) : lootHtml(f.reward)}</div><small>${esc(f.note)}</small><button class="btn ${f.sold ? 'ghost' : 'ice'} sm" data-fst="${esc(f.id)}" ${f.disabled ? 'disabled' : ''}>${icI('tok')} ${f.cost}</button></div>`,
      )
      .join('');
    return `<div id="festScreen"><div class="m-kicker">${esc(v.kicker)}</div><h2>${esc(t('fest.title'))}</h2><p class="sub">${esc(t('fest.desc'))}</p>
      <div class="kv"><div><span>${esc(t('fest.tokens'))}</span><b>${icI('tok')} ${esc(v.tokens)}</b></div><div><span>${esc(t('fest.resets'))}</span><b>${esc(t('fest.monday'))}</b></div></div>
      <div class="grid3">${cards}</div></div>`;
  };
  const show = (b: FestivalBody) => {
    h.modal.reopen(() => {
      h.modal.open(draw(b));
      for (const el of h.modal.all('[data-fst]'))
        el.onclick = () => {
          if (busy) return;
          const id = el.dataset.fst ?? '';
          const item = b.items.find((x) => x.id === id);
          busy = true;
          el.setAttribute('disabled', '');
          void h.shop.festivalBuy(id).then((r) => {
            busy = false;
            if (!h.modal.$('festScreen')) return;
            if (!r) {
              if (!h.shop.config.festival)
                h.modal.reopen(() => placeholder(h, 'festScreen', t('fest.title'), true));
              else show(b);
              return;
            }
            const skin = item?.skin ? GAME_DATA.skins[item.skin as keyof typeof GAME_DATA.skins] : undefined;
            if (skin) h.banner(skin.name.toUpperCase(), t('fest.newSkin'), '');
            else h.fly.reward(r.reward, el);
            h.sfx('coin');
            h.save();
            show(r.view);
          });
        };
    });
  };
  load(h, 'festival', 'festScreen', t('fest.title'), () => h.shop.festival(), show);
}

// ------------------------------------------------------------------ Lucky Wheel

/** Paint the wheel (prototype `openWheel` `draw`). */
function drawWheel(h: ScreenHost, cv: HTMLCanvasElement, w: WheelBody, ang: number): void {
  const g = cv.getContext('2d');
  if (!g) return;
  const v = wheelView(w);
  const n = v.segs.length || 1;
  const seg = TAU / n;
  g.clearRect(0, 0, 520, 520);
  g.save();
  g.translate(260, 260);
  g.rotate(ang);
  v.segs.forEach((s, i) => {
    g.fillStyle = s.color;
    g.beginPath();
    g.moveTo(0, 0);
    g.arc(0, 0, 240, i * seg, (i + 1) * seg);
    g.closePath();
    g.fill();
    g.strokeStyle = 'rgba(255,255,255,.55)';
    g.lineWidth = 3;
    g.stroke();
    g.save();
    g.rotate(i * seg + seg / 2);
    g.translate(160, 0);
    g.rotate(Math.PI / 2);
    const sp = h.icon(s.icon);
    if (sp) g.drawImage(sp.c, -26, -46, 52, 52);
    g.fillStyle = '#fff';
    g.font = '900 22px Inter,system-ui,sans-serif';
    g.textAlign = 'center';
    g.fillText(s.label, 0, 28);
    g.restore();
  });
  g.fillStyle = '#0b1a28';
  g.beginPath();
  g.arc(0, 0, 42, 0, TAU);
  g.fill();
  g.strokeStyle = '#ffd27a';
  g.lineWidth = 6;
  g.stroke();
  g.restore();
  g.strokeStyle = 'rgba(255,210,122,.9)';
  g.lineWidth = 10;
  g.beginPath();
  g.arc(260, 260, 244, 0, TAU);
  g.stroke();
}

const oddsHtml = (w: WheelBody): string =>
  wheelView(w)
    .odds.map(
      (o) =>
        `<div class="rkr" style="grid-template-columns:14px 1fr auto"><i style="width:14px;height:14px;border-radius:4px;background:${esc(o.color)}"></i><div class="items" style="margin:0">${lootHtml(o.reward)}</div><span>${esc(o.pct)}</span></div>`,
    )
    .join('');

export function openWheel(h: ScreenHost): void {
  let ang = 0;
  let spinning = false;
  const btnHtml = (w: WheelBody) => {
    const v = wheelView(w);
    return v.btn.free ? esc(v.btn.text) : `${esc(t('wheel.spin', { g: '' }))}${icI('gem')} ${w.cost}`;
  };
  const draw = (w: WheelBody): string => {
    const v = wheelView(w);
    return `<div id="wheelScreen"><div class="center"><div class="m-kicker">${esc(t('wheel.kicker'))}</div><h2>${esc(t('wheel.title'))}</h2><p class="sub">${esc(t('wheel.desc'))}</p></div>
      <div class="wheelw"><canvas id="whC" width="520" height="520"></canvas><div class="wh-pin"></div></div>
      <div class="row"><button class="btn ember" id="whGo" ${!v.btn.free && w.paidLeft <= 0 ? 'disabled' : ''}>${btnHtml(w)}</button></div>
      <div class="note" id="whLeft" style="margin-top:4px">${esc(v.left)}</div>
      <div class="items" id="whRes" style="justify-content:center;min-height:40px"></div>
      <div class="sec">${esc(t('wheel.odds'))}</div><div class="rk" id="whOdds" style="max-height:none">${oddsHtml(w)}</div>
      <div class="note">${esc(t(h.shop.online ? 'wheel.oddsNote' : 'wheel.oddsLocal'))}</div></div>`;
  };
  const show = (w: WheelBody) => {
    h.modal.reopen(() => {
      h.modal.open(draw(w));
      const cv = h.modal.$('whC');
      if (!(cv instanceof HTMLCanvasElement)) return;
      drawWheel(h, cv, w, ang);
      const go = h.modal.$('whGo');
      if (go) go.onclick = () => spin(cv, go);
    });
  };
  const land = (cv: HTMLCanvasElement, go: HTMLElement, r: WheelSpinResultBody) => {
    const n = r.wheel.segments.length;
    const target = wheelTarget(r.i, n);
    const start = ang % TAU;
    const t0 = performance.now();
    h.sfx('whoosh');
    const step = (now: number) => {
      const p = Math.min(1, (now - t0) / SPIN_MS);
      const e = 1 - Math.pow(1 - p, 4);
      ang = start + (target - start) * e;
      drawWheel(h, cv, r.wheel, ang);
      if (p < 1 && cv.isConnected) {
        requestAnimationFrame(step);
        return;
      }
      ang = target % TAU;
      spinning = false;
      const jackpot = (r.reward.g ?? 0) >= 500;
      h.sfx(jackpot ? 'win' : 'coin');
      if (jackpot) h.banner(t('wheel.jackpot'), t('wheel.jackpotSub'), '');
      h.save();
      if (!cv.isConnected) return;
      const res = h.modal.$('whRes');
      if (res) {
        res.innerHTML = `<span class="m-kicker">${esc(t('wheel.won'))}</span>${lootHtml(r.reward)}`;
        h.fillIcons(res);
      }
      go.innerHTML = btnHtml(r.wheel);
      h.fillIcons(go);
      const v = wheelView(r.wheel);
      if (v.btn.free || r.wheel.paidLeft > 0) go.removeAttribute('disabled');
      const left = h.modal.$('whLeft');
      if (left) left.textContent = v.left;
      go.onclick = () => spin(cv, go);
    };
    requestAnimationFrame(step);
  };
  const spin = (cv: HTMLCanvasElement, go: HTMLElement) => {
    if (spinning) return;
    spinning = true;
    go.setAttribute('disabled', '');
    const res = h.modal.$('whRes');
    if (res) res.innerHTML = '';
    void h.shop.spin().then((r) => {
      if (!r) {
        spinning = false;
        if (!h.modal.$('wheelScreen')) return;
        if (!h.shop.config.wheel) h.modal.reopen(() => placeholder(h, 'wheelScreen', t('wheel.title'), true));
        else go.removeAttribute('disabled');
        return;
      }
      if (!cv.isConnected) {
        spinning = false;
        h.save();
        return;
      }
      land(cv, go, r);
    });
  };
  load(h, 'wheel', 'wheelScreen', t('wheel.title'), () => h.shop.wheel(), show);
}
