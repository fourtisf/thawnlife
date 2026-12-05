/**
 * The march dialog (prototype `openMarch`): troop sliders capped at the march cap (scaled down
 * proportionally), QUICK SELECT, the lead-hero picker with busy heroes greyed out, travel time,
 * enemy power or carry load, and the march power with its threat colour. Also the one-tap scout
 * marches (explore a frontier site, dig a snow mound) and the Titan rally mode (M5: start a rally
 * or join one; the travel time shows the gather).
 */
import { t } from '@thawline/content';
import {
  TROOP_TYPES,
  nodeLeft,
  quickSelect,
  type HeroId,
  type MarchKind,
  type RallyWire,
  type TypeCounts,
  type WorldObj,
} from '@thawline/shared';
import type { BeastKind, NodeKind } from '@thawline/content';
import { armyErrorText } from '../../net/army-port';
import { esc, fmtN, fmtT } from '../format';
import {
  THREAT_TEXT,
  defaultHero,
  dialogCap,
  marchDialog,
  raidTarget,
  rallyTarget,
  type RaidDialogTarget,
} from '../world-model';
import type { ScreenHost } from './host';

const ui = { hero: null as string | null };

/** Attack and health, with their icons. */
const atkHp = (a: number, hp: number): string =>
  `<span class="st-a">⚔ ${fmtN(a)}</span><span class="st-h">❤ ${fmtN(hp)}</span>`;

const slotsFull = (h: ScreenHost): boolean => {
  const c = h.city;
  if (c.world.marches.length < c.worldInfo.slots) return false;
  h.toast(t('march.fullSlots'), 'bad');
  return true;
};

/** Explore a site or dig a mound: 10 scouts, no dialog (prototype `sendScouts`). */
export async function sendScouts(
  h: ScreenHost,
  k: Extract<MarchKind, 'explore' | 'dig'>,
  tid: string,
): Promise<boolean> {
  if (slotsFull(h)) return false;
  const m = await h.world.send({ k, tid });
  if (!m) return false;
  h.sfx('build');
  h.toast(t('march.sent'), 'ember');
  h.save();
  return true;
}

type DialogKind = 'gather' | 'beast' | 'rally' | 'pvp';

function quick(h: ScreenHost, k: DialogKind, o: WorldObj): TypeCounts {
  const c = h.city;
  return quickSelect(
    c.army.troops,
    dialogCap(c),
    k === 'gather'
      ? { k: 'gather', t: o.t as NodeKind, left: nodeLeft(o, c.now()) }
      : k === 'beast'
        ? { k: 'beast', t: o.t as BeastKind }
        : { k: 'other' },
  );
}

/** Gather from a node or attack a beast camp. `sent` runs after a march leaves. */
export function openMarchDialog(h: ScreenHost, k: 'gather' | 'beast', o: WorldObj, sent?: () => void): void {
  dialog(h, k, o, null, sent);
}

/** Raid a city (online) or a rival (local play): troops, QUICK SELECT and the hero, then send. */
export function openRaidDialog(h: ScreenHost, target: RaidDialogTarget, sent?: () => void): void {
  dialog(h, 'pvp', raidTarget(target), null, sent, target);
}

/** Start a Titan rally (`start`: the titan) or join one (`join`). */
export type RallyMode = { start: WorldObj } | { join: RallyWire };

/** The march dialog in rally mode: troops, QUICK SELECT and the hero, then `/rally/start|join`. */
export function openRallyDialog(h: ScreenHost, mode: RallyMode, sent?: () => void): void {
  if ('join' in mode) dialog(h, 'rally', rallyTarget(mode.join), mode.join, sent);
  else dialog(h, 'rally', mode.start, null, sent);
}

/** JOIN from chat, a toast or the HELP tab: find the rally (reloading once) and open the dialog. */
export async function openRallyJoin(h: ScreenHost, id: string): Promise<void> {
  const find = () =>
    h.alliance.rallies().find((r) => r.id === id && r.status === 'gather' && r.gatherEndsAt > h.city.now());
  let r = find();
  if (!r) {
    await h.alliance.refresh();
    r = find();
  }
  if (!r) {
    h.toast(armyErrorText('rally_gone'), 'bad');
    return;
  }
  if (h.city.world.marches.some((m) => m.rid === id)) {
    h.toast(armyErrorText('already_in_rally'), 'bad');
    return;
  }
  openRallyDialog(h, { join: r });
}

function dialog(
  h: ScreenHost,
  k: DialogKind,
  o: WorldObj,
  join: RallyWire | null,
  sent?: () => void,
  raid: RaidDialogTarget | null = null,
): void {
  if (slotsFull(h)) return;
  const c = h.city;
  const st = { n: quick(h, k, o), hero: defaultHero(c, ui.hero) };
  const view = () =>
    marchDialog({ c, info: c.worldInfo, k, o, n: st.n, hero: st.hero, now: c.now(), join, raid });
  const goLabel = k === 'rally' ? t(join ? 'rally.join' : 'rally.start') : t('march.go');
  const v = view();
  const rows = v.rows
    .map(
      (r) =>
        `<div class="mrow"><canvas data-ic="${r.k}" width="44" height="44"></canvas><div class="grow"><div class="mr-h"><b>${esc(r.name)}</b><span><b id="mv_${r.k}">0</b> / ${fmtN(r.max)}</span></div><input type="range" min="0" max="${r.max}" value="${r.n}" data-mt="${r.k}" aria-label="${esc(r.name)}"><div class="mr-st" id="ms_${r.k}">${atkHp(r.atk, r.hp)}</div></div></div>`,
    )
    .join('');
  const heroes = v.heroes.length
    ? `<div class="sec">${esc(t('march.hero'))}</div><div class="hpick">${v.heroes
        .map(
          (x) =>
            `<button class="hp ${x.on ? 'on' : ''} ${x.busy ? 'busy' : ''}" data-mh="${x.id}"><canvas data-hero="${x.id}" width="96" height="96"></canvas><span>${esc(x.name)}</span><small>+${x.atk}% ⚔ +${x.hp}% ❤</small></button>`,
        )
        .join('')}</div>`
    : '';
  const html = `<div class="m-kicker">${esc(v.kind)}</div><h2>${esc(v.title)}</h2>
    <div class="kv"><div><span>${esc(t('march.travel'))}</span><b>${esc(v.travel)}</b></div><div><span>${esc(v.sideLabel)}</span><b id="mSide">${esc(v.side)}</b></div><div><span>${esc(t('march.power'))}</span><b id="mPow">0</b></div><div><span>${esc(t('march.troops'))}</span><b id="mCnt">${esc(v.count)}</b></div><div><span>${esc(t('march.attack'))}</span><b id="mAtk" class="st-a">⚔ ${fmtN(v.atk)}</b></div><div><span>${esc(t('march.health'))}</span><b id="mHp" class="st-h">❤ ${fmtN(v.hp)}</b></div></div>
    <p class="wc-sm capnote">${esc(t('march.capNote', { max: fmtN(v.cap) }))}</p>
    ${rows}${heroes}
    ${v.tip ? `<div class="wc-tip" style="margin-top:12px">💡 ${esc(v.tip)}</div>` : ''}
    <div class="row" style="margin-top:14px"><button class="btn ghost" id="mQuick">${esc(t('march.quick'))}</button><button class="btn ember" id="mGo">${esc(goLabel)}</button></div>`;
  h.modal.open(html);
  const input = (tt: string) => h.modal.root.querySelector<HTMLInputElement>(`[data-mt="${tt}"]`);
  const refresh = () => {
    const raw: TypeCounts = { shield: 0, lance: 0, bow: 0 };
    for (const tt of TROOP_TYPES) raw[tt] = Number(input(tt)?.value ?? 0);
    st.n = raw;
    const now = view();
    // over the cap: scale every slider down proportionally (prototype)
    for (const r of now.rows) {
      st.n[r.k] = r.n;
      const el = input(r.k);
      if (el && Number(el.value) !== r.n) el.value = String(r.n);
      const lab = h.modal.$('mv_' + r.k);
      if (lab) lab.textContent = fmtN(r.n);
      const st2 = h.modal.$('ms_' + r.k);
      if (st2) st2.innerHTML = atkHp(r.atk, r.hp);
    }
    const ma = h.modal.$('mAtk');
    if (ma) ma.textContent = `⚔ ${fmtN(now.atk)}`;
    const mh = h.modal.$('mHp');
    if (mh) mh.textContent = `❤ ${fmtN(now.hp)}`;
    const pw = h.modal.$('mPow');
    if (pw)
      pw.innerHTML =
        fmtN(now.power) +
        (now.threat
          ? ` · <span style="color:${THREAT_TEXT[now.threat]}">${esc(t(`world.threat.${now.threat}`))}</span>`
          : '');
    const cnt = h.modal.$('mCnt');
    if (cnt) cnt.textContent = now.count;
    const side = h.modal.$('mSide');
    if (side) side.textContent = now.side;
  };
  for (const el of h.modal.all('[data-mt]')) el.oninput = refresh;
  refresh();
  for (const b of h.modal.all('[data-mh]'))
    b.onclick = () => {
      if (b.classList.contains('busy')) {
        h.toast(t('march.heroBusy'), 'bad');
        return;
      }
      st.hero = b.dataset.mh as HeroId;
      ui.hero = st.hero;
      for (const x of h.modal.all('[data-mh]')) x.classList.toggle('on', x === b);
      refresh();
    };
  const q = h.modal.$('mQuick');
  if (q)
    q.onclick = () => {
      st.n = quick(h, k, o);
      for (const tt of TROOP_TYPES) {
        const el = input(tt);
        if (el) el.value = String(st.n[tt]);
      }
      refresh();
    };
  const go = h.modal.$('mGo') as HTMLButtonElement | null;
  if (!go) return;
  if (k === 'rally') {
    go.onclick = () => {
      go.disabled = true;
      const run = join
        ? h.alliance.joinRally(join.id, st.n, st.hero)
        : h.alliance.startRally(o.id, st.n, st.hero);
      void run.then((r) => {
        go.disabled = false;
        if (!r) return;
        h.modal.close();
        h.sfx('build');
        const gather = Math.max(0, (r.rally.gatherEndsAt - c.now()) / 1000);
        h.toast(join ? esc(t('rally.joined')) : esc(t('rally.started', { t: fmtT(gather) })), 'ember');
        h.save();
        sent?.();
      });
    };
    return;
  }
  if (k === 'pvp') {
    if (!raid) return;
    go.onclick = () => {
      go.disabled = true;
      void h.pvp.raid({ id: raid.id, n: st.n, hero: st.hero }).then((r) => {
        go.disabled = false;
        if (!r) return;
        h.modal.close();
        h.sfx('build');
        h.toast(esc(t('march.sent')), 'ember');
        if (r.ended) h.toast(esc(t('pvp.toast.protectionEnded')), 'bad');
        h.save();
        sent?.();
      });
    };
    return;
  }
  const mk = k;
  go.onclick = () => {
    go.disabled = true;
    void h.world.send({ k: mk, tid: o.id, n: st.n, hero: st.hero }).then((m) => {
      go.disabled = false;
      if (!m) return;
      h.modal.close();
      h.sfx('build');
      h.toast(t('march.sent'), 'ember');
      h.save();
      sent?.();
    });
  };
}
