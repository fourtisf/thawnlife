/**
 * The ALLIANCE screen (prototype `openAlliance`, `allyTechHtml`, `allyShopHtml`, `wireAlly`).
 *
 * Outside an alliance: a searchable list with JOIN per row and a form to found one (greyed out with
 * a note in local play, which has no game server). In an alliance: CHAT (history, live lines,
 * system lines with JOIN on gathering rallies), MEMBERS (by power, rank badges, kick / rank / leave
 * where the rank allows), HELP & GIFTS (gifts, HELP MEMBERS, my requests, rallies gathering), TECH
 * (donations), SHOP (alliance coins) and BOSS (the Ice Wyrm, the weekly alliance boss, `boss.ts`).
 * Outside an alliance a BOSS tab sits next to the join page too: the boss with local play's
 * simulated alliance, or (online) a prompt to join an alliance first.
 */
import { ALLIANCE, dataText, t } from '@thawline/content';
import { cleanName, cleanTag, type AllianceSummary, type HelpWire } from '@thawline/shared';
import { armyErrorText } from '../../net/army-port';
import {
  allyHead,
  chatLine,
  donationsText,
  helpView,
  memberRows,
  rallyRows,
  rankText,
  shopRows,
  techRows,
} from '../alliance-model';
import { esc, fmtN, fmtT, icI } from '../format';
import { flyPart, lootHtml, tk } from '../world-model';
import type { ScreenHost } from './host';
import { openRallyJoin } from './march';
import { openReport, reportBtn } from './report';
import { bossTabHtml, bossTabKey, bossTabTick, wireBossTab } from './boss';

type Tab = 'chat' | 'mem' | 'help' | 'tech' | 'shop' | 'boss';
const TABS: readonly Tab[] = ['chat', 'mem', 'help', 'tech', 'shop', 'boss'];
/** Outside an alliance: the join page, or the boss. */
type JoinTab = 'join' | 'boss';

const ui = {
  tab: 'chat' as Tab,
  jtab: 'join' as JoinTab,
  q: '',
  list: null as AllianceSummary[] | null,
  loading: false,
  /** Two-tap confirmations: the armed button's key. */
  sure: '',
  /** Store version and sync key the open screen was drawn from. */
  drawn: '',
};

/** A countdown span the screen's tick keeps current. */
const cdSpan = (end: number, now: number): string =>
  `<span data-cd="${Math.round(end)}">${esc(fmtT((end - now) / 1000))}</span>`;
/** Translate with `{t}` replaced by a live countdown. */
const withCd = (text: string, end: number, now: number): string =>
  esc(text).replace('\u0001', cdSpan(end, now));

/** Open the ALLIANCE screen; `tab: 'boss'` goes straight to the Ice Wyrm (Events, the HUD nudge). */
export function openAlliance(h: ScreenHost, tab?: 'boss'): void {
  ui.sure = '';
  if (tab === 'boss') {
    ui.tab = 'boss';
    ui.jtab = 'boss';
  }
  render(h);
  if (h.alliance.online && h.city.ally?.id) {
    void h.alliance.refresh().then(() => redraw(h));
    if (ui.tab === 'chat') void h.alliance.loadChat().then(() => drawChat(h, true));
  } else if (h.alliance.online) search(h, ui.q);
}

function redraw(h: ScreenHost): void {
  if (h.modal.isOpen && h.modal.$('allyScreen')) h.modal.reopen(() => render(h));
}

function stateKey(h: ScreenHost): string {
  const a = h.city.ally;
  return [
    h.alliance.version,
    a?.id ?? '',
    a?.rank ?? '',
    a?.gifts ?? 0,
    a?.helpable ?? 0,
    a?.myHelps ?? 0,
    a?.don ?? 0,
    a && a.helpReadyAt > h.city.now() ? 1 : 0,
    h.city.allianceCoins,
    h.city.world.marches.length,
    ui.sure,
    (a?.id && h.alliance.online ? ui.tab : ui.jtab) === 'boss' ? bossTabKey(h) : '',
  ].join('|');
}

function render(h: ScreenHost): void {
  const c = h.city;
  ui.drawn = stateKey(h);
  if (!h.alliance.online || !c.ally?.id) {
    joinView(h);
    return;
  }
  memberView(h);
}

/** Every 500 ms: countdowns, live chat lines, and a redraw when the state behind the tab changed. */
function tick(h: ScreenHost): void {
  if (!h.modal.$('allyScreen')) return;
  const now = h.city.now();
  for (const el of h.modal.all('[data-cd]')) {
    const s = fmtT((Number(el.dataset.cd) - now) / 1000);
    if (el.textContent !== s) el.textContent = s;
  }
  bossTabTick(h);
  const key = stateKey(h);
  if (key === ui.drawn) return;
  const joined = !!h.city.ally?.id !== !!h.modal.$('allyTabs');
  if (!joined && ui.tab === 'chat') {
    ui.drawn = key;
    drawChat(h, false);
    return;
  }
  // inputs being typed into are not redrawn under the player's fingers
  const focus = document.activeElement;
  if (!joined && focus instanceof HTMLInputElement && h.modal.root.contains(focus)) return;
  redraw(h);
}

// ------------------------------------------------------------------ join / create

function joinRows(list: AllianceSummary[] | null, loading: boolean): string {
  if (!list) return loading ? `<p class="sub center">${esc(t('ally.loading'))}</p>` : '';
  if (!list.length) return `<p class="sub center">${esc(t('ally.join.none'))}</p>`;
  return list
    .map((a) => {
      const full = a.members >= a.max;
      return `<div class="li"><div class="ally-tag">${esc(a.tag)}</div><div class="grow"><h4>${esc(t('ally.join.rowTitle', { tag: a.tag, name: a.name, lv: a.lvl }))}</h4><p>${esc(t('ally.join.row', { desc: a.desc ? a.desc + ' · ' : '', mem: a.members, max: a.max, pow: fmtN(a.power), lang: a.lang.toUpperCase() }))}</p></div>${reportBtn(`data-arep="${esc(a.id)}"`, `[${a.tag}] ${a.name}`)}<button class="btn ember sm" data-join="${esc(a.id)}" ${full ? 'disabled' : ''}>${esc(t(full ? 'ally.join.full' : 'ally.join.join'))}</button></div>`;
    })
    .join('');
}

function joinView(h: ScreenHost): void {
  const online = h.alliance.online;
  const cost = ALLIANCE.createCostGems;
  const first = h.city.ally?.joinedOnce ? '' : t('ally.join.gems', { n: ALLIANCE.joinGems });
  const notes = [first, cost ? t('ally.create.cost', { n: cost }) : t('ally.create.free')].filter(Boolean);
  const body = `<div class="chatin"><input id="aQ" maxlength="20" placeholder="${esc(t('ally.join.search'))}" value="${esc(ui.q)}" ${online ? '' : 'disabled'}><button class="btn ghost sm" id="aSearch" ${online ? '' : 'disabled'}>${esc(t('ally.join.searchBtn'))}</button></div>
    <div class="list" id="aList" style="margin-top:14px">${joinRows(online ? ui.list : null, ui.loading)}</div>
    <div class="sec">${esc(t('ally.create.title'))}</div>
    <div class="ally-form">
      <div class="chatin"><input class="tag" id="aTag" maxlength="${ALLIANCE.tag.len}" placeholder="${esc(t('ally.create.tag'))}" ${online ? '' : 'disabled'}><input id="aName" maxlength="${ALLIANCE.name.max}" placeholder="${esc(t('ally.create.name'))}" ${online ? '' : 'disabled'}></div>
      <div class="chatin"><input id="aDesc" maxlength="${ALLIANCE.desc.max}" placeholder="${esc(t('ally.create.desc'))}" ${online ? '' : 'disabled'}></div>
      <div class="row" style="margin-top:10px"><button class="btn ember" id="aCreate" ${online ? '' : 'disabled'}>${esc(t('ally.create.go'))}</button></div>
    </div>
    <div class="note">${esc(notes.join(' · '))}</div>`;
  const jtabs = (['join', 'boss'] as const)
    .map(
      (k) =>
        `<button class="tab ${ui.jtab === k ? 'on' : ''}" data-jt="${k}">${esc(t(k === 'join' ? 'ally.tab.join' : 'ally.tab.boss'))}</button>`,
    )
    .join('');
  const page =
    ui.jtab === 'boss'
      ? bossTabHtml(h)
      : `<h2>${esc(t('ally.join.title'))}</h2><p class="sub">${esc(t('ally.join.sub'))}</p>
    ${online ? body : `<div class="ally-off" aria-disabled="true">${body}</div><div class="ally-note" id="allyOffline">${esc(t('ally.offline'))}</div>`}`;
  const html = `<div id="allyScreen"><div class="m-kicker">${esc(t('ally.kicker'))}</div><div class="tabs" id="allyJoinTabs">${jtabs}</div>${page}</div>`;
  h.modal.open(html, null, () => tick(h));
  for (const b of h.modal.all('[data-jt]'))
    b.onclick = () => {
      ui.jtab = b.dataset.jt as JoinTab;
      h.sfx('ui');
      h.modal.reopen(() => render(h));
      if (ui.jtab === 'join' && online && !ui.list) search(h, ui.q);
    };
  if (ui.jtab === 'boss') {
    wireBossTab(
      h,
      () => openAlliance(h),
      () => {
        ui.jtab = 'join';
        h.modal.reopen(() => render(h));
        if (online) search(h, ui.q);
      },
    );
    return;
  }
  if (!online) return;
  const q = h.modal.$('aQ') as HTMLInputElement | null;
  const go = () => search(h, q?.value ?? '');
  const sb = h.modal.$('aSearch');
  if (sb) sb.onclick = go;
  if (q)
    q.onkeydown = (e) => {
      if (e.key === 'Enter') go();
    };
  wireJoinRows(h);
  const cr = h.modal.$('aCreate') as HTMLButtonElement | null;
  if (cr) cr.onclick = () => create(h, cr);
}

function wireJoinRows(h: ScreenHost): void {
  for (const b of h.modal.all('[data-arep]'))
    b.onclick = () => {
      const a = ui.list?.find((x) => x.id === b.dataset.arep);
      if (a)
        openReport(h, { kind: 'alliance', targetId: a.id, name: `[${a.tag}] ${a.name}` }, () =>
          openAlliance(h),
        );
    };
  for (const b of h.modal.all('[data-join]'))
    b.onclick = () => {
      (b as HTMLButtonElement).disabled = true;
      void h.alliance.join(b.dataset.join ?? '').then((r) => {
        if (!r) {
          (b as HTMLButtonElement).disabled = false;
          return;
        }
        const a = r.alliance;
        if (a) h.toast(t('ally.joined', { tag: esc(a.tag), name: esc(a.name) }), 'good');
        if (r.gems) {
          h.toast(esc(t('ally.gemsFirst', { n: r.gems })), 'ember');
          h.fly.reward({ g: r.gems }, b);
        }
        h.sfx('win');
        h.save();
        ui.tab = 'chat';
        openAlliance(h);
      });
    };
}

function search(h: ScreenHost, q: string): void {
  ui.q = q.trim();
  ui.loading = true;
  const list = h.modal.$('aList');
  if (list && !ui.list) list.innerHTML = joinRows(null, true);
  void h.alliance.list(ui.q).then((r) => {
    ui.loading = false;
    ui.list = r ?? ui.list ?? [];
    const el = h.modal.$('aList');
    if (!el) return;
    el.innerHTML = joinRows(ui.list, false);
    wireJoinRows(h);
  });
}

function create(h: ScreenHost, btn: HTMLButtonElement): void {
  const val = (id: string) => (h.modal.$(id) as HTMLInputElement | null)?.value ?? '';
  const tag = cleanTag(val('aTag').toUpperCase());
  const name = cleanName(val('aName'));
  if (!tag) return h.toast(armyErrorText('bad_tag'), 'bad');
  if (!name) return h.toast(armyErrorText('bad_alliance_name'), 'bad');
  const desc = val('aDesc').trim();
  const lang = (typeof navigator !== 'undefined' ? navigator.language : 'en').slice(0, 2) || 'en';
  btn.disabled = true;
  void h.alliance.create({ tag, name, ...(desc ? { desc } : {}), lang }).then((r) => {
    btn.disabled = false;
    if (!r) return;
    h.toast(t('ally.created', { tag: esc(tag), name: esc(name) }), 'good');
    if (r.gems) {
      h.toast(esc(t('ally.gemsFirst', { n: r.gems })), 'ember');
      h.fly.reward({ g: r.gems }, btn);
    }
    h.sfx('win');
    h.save();
    ui.tab = 'chat';
    openAlliance(h);
  });
}

// ------------------------------------------------------------------ in an alliance

function memberView(h: ScreenHost): void {
  const c = h.city;
  const a = c.ally!;
  const head = allyHead(h.alliance.me(), a);
  const tabs = TABS.map(
    (k) =>
      `<button class="tab ${ui.tab === k ? 'on' : ''}" data-at="${k}">${esc(t(`ally.tab.${k}`))}</button>`,
  ).join('');
  const body =
    ui.tab === 'chat'
      ? chatHtml(h)
      : ui.tab === 'mem'
        ? membersHtml(h)
        : ui.tab === 'help'
          ? helpHtml(h)
          : ui.tab === 'tech'
            ? techHtml(h)
            : ui.tab === 'boss'
              ? bossTabHtml(h)
              : shopHtml(h);
  const html = `<div id="allyScreen"><div class="m-kicker">${esc(head.kicker)}</div><h2>${esc(head.title)}</h2><div class="tabs" id="allyTabs">${tabs}</div>${body}</div>`;
  h.modal.open(html, null, () => tick(h));
  for (const b of h.modal.all('[data-at]'))
    b.onclick = () => {
      ui.tab = b.dataset.at as Tab;
      ui.sure = '';
      h.modal.reopen(() => render(h));
      if (ui.tab === 'chat') void h.alliance.loadChat().then(() => drawChat(h, true));
    };
  if (ui.tab === 'chat') wireChat(h);
  else if (ui.tab === 'mem') wireMembers(h);
  else if (ui.tab === 'help') wireHelp(h);
  else if (ui.tab === 'tech') wireTech(h);
  else if (ui.tab === 'boss')
    wireBossTab(
      h,
      () => openAlliance(h),
      () => undefined,
    );
  else wireShop(h);
}

// ---- chat

function chatLines(h: ScreenHost): string {
  const c = h.city;
  const now = c.now();
  const rallies = h.alliance.rallies();
  const lines = h.alliance.chat();
  const more = h.alliance.chatMore()
    ? `<button class="btn ghost sm" id="chatMore" style="align-self:center">${esc(t('ally.chat.more'))}</button>`
    : '';
  if (!lines.length) return `<div class="msg sys">${esc(t('ally.chat.empty'))}</div>`;
  return (
    more +
    lines
      .map((m) => {
        const l = chatLine(m, h.alliance.myId, rallies, c.world.marches, now);
        const join = l.rallyId
          ? `<button class="btn ember sm" data-rj="${esc(l.rallyId)}">${esc(t('ally.chat.join'))}</button>`
          : '';
        const rep =
          m.from && m.from.id !== h.alliance.myId ? reportBtn(`data-crep="${esc(m.id)}"`, m.from.name) : '';
        return `<div class="msg ${l.cls}"><b>${esc(l.name)}</b>${esc(l.text)}${join}${rep}</div>`;
      })
      .join('')
  );
}

function chatHtml(h: ScreenHost): string {
  return `<div class="chatbox" id="chatBox">${chatLines(h)}</div><div class="chatin"><input id="chatIn" maxlength="${ALLIANCE.chat.maxLen}" placeholder="${esc(t('ally.chat.placeholder'))}"><button class="btn ember sm" id="chatSend">${esc(t('ally.chat.send'))}</button></div>`;
}

/** Redraw the chat box only (keeps what is being typed); stick to the bottom when it was there. */
function drawChat(h: ScreenHost, bottom: boolean): void {
  const box = h.modal.$('chatBox');
  if (!box) return;
  const atEnd = bottom || box.scrollHeight - box.scrollTop - box.clientHeight < 40;
  const prevH = box.scrollHeight;
  box.innerHTML = chatLines(h);
  if (atEnd) box.scrollTop = box.scrollHeight;
  else box.scrollTop += box.scrollHeight - prevH;
  wireChatLines(h);
}

function wireChatLines(h: ScreenHost): void {
  for (const b of h.modal.all('[data-rj]')) b.onclick = () => void openRallyJoin(h, b.dataset.rj ?? '');
  for (const b of h.modal.all('[data-crep]'))
    b.onclick = () => {
      const m = h.alliance.chat().find((x) => x.id === b.dataset.crep);
      if (!m?.from) return;
      openReport(
        h,
        { kind: 'chat', targetId: m.from.id, ref: m.id, name: m.from.name, quote: m.text ?? '' },
        () => openAlliance(h),
      );
    };
  const more = h.modal.$('chatMore');
  if (more)
    more.onclick = () => {
      const box = h.modal.$('chatBox');
      const top = box ? box.scrollHeight - box.scrollTop : 0;
      void h.alliance.loadChat(true).then(() => {
        drawChat(h, false);
        const b2 = h.modal.$('chatBox');
        if (b2) b2.scrollTop = b2.scrollHeight - top;
      });
    };
}

function wireChat(h: ScreenHost): void {
  const box = h.modal.$('chatBox');
  if (box) box.scrollTop = box.scrollHeight;
  wireChatLines(h);
  const inp = h.modal.$('chatIn') as HTMLInputElement | null;
  const send = h.modal.$('chatSend') as HTMLButtonElement | null;
  const go = () => {
    const v = inp?.value.trim() ?? '';
    if (!v || !send) return;
    send.disabled = true;
    void h.alliance.send(v).then((ok) => {
      send.disabled = false;
      if (!ok || !inp) return;
      inp.value = '';
      drawChat(h, true);
    });
  };
  if (send) send.onclick = go;
  if (inp)
    inp.onkeydown = (e) => {
      if (e.key === 'Enter') go();
    };
}

// ---- members

function membersHtml(h: ScreenHost): string {
  const me = h.alliance.me();
  const rows = memberRows(me?.members ?? [], h.alliance.myId);
  const btn = (key: string, cls: string, label: string, attr: string) =>
    `<button class="btn ${cls} sm" ${attr}>${esc(ui.sure === key ? t('ally.mem.sure') : label)}</button>`;
  const list = rows.length
    ? rows
        .map((m) => {
          const acts = [
            m.up ? btn('', 'ice', t('ally.mem.up'), `data-rk="${esc(m.id)}:${m.up}"`) : '',
            m.down ? btn('', 'ghost', t('ally.mem.down'), `data-rk="${esc(m.id)}:${m.down}"`) : '',
            m.canLead ? btn('lead:' + m.id, 'ghost', t('ally.mem.lead'), `data-lead="${esc(m.id)}"`) : '',
            m.canKick ? btn('kick:' + m.id, 'ghost', t('ally.mem.kick'), `data-kick="${esc(m.id)}"`) : '',
          ].join('');
          const rep = m.you ? '' : reportBtn(`data-mrep="${esc(m.id)}"`, m.name);
          return `<div class="li"><div class="grow"><h4>${esc(m.name)}${m.you ? ` <small>(${esc(t('ally.mem.you'))})</small>` : ''} <span class="rar ${m.badge.cls}">${esc(m.badge.text)}</span></h4><p>${esc(m.info)}</p></div>${acts ? `<div class="mem-act">${acts}</div>` : ''}${rep}</div>`;
        })
        .join('')
    : `<p class="sub center">${esc(t('ally.loading'))}</p>`;
  const leave = ui.sure === 'leave' ? t('ally.mem.leaveSure') : t('ally.mem.leave');
  return `<div class="list">${list}</div><div class="row" style="margin-top:12px"><button class="btn ghost" id="aLeave">${esc(leave)}</button></div>`;
}

const nameOf = (h: ScreenHost, id: string): string =>
  h.alliance.me()?.members.find((m) => m.id === id)?.name ?? '';

/** First tap arms the button, the second runs it. */
function armed(h: ScreenHost, key: string): boolean {
  if (ui.sure === key) {
    ui.sure = '';
    return true;
  }
  ui.sure = key;
  h.modal.reopen(() => render(h));
  return false;
}

function wireMembers(h: ScreenHost): void {
  for (const b of h.modal.all('[data-mrep]'))
    b.onclick = () => {
      const id = b.dataset.mrep ?? '';
      openReport(h, { kind: 'player', targetId: id, name: nameOf(h, id) }, () => openAlliance(h));
    };
  for (const b of h.modal.all('[data-kick]'))
    b.onclick = () => {
      const id = b.dataset.kick ?? '';
      if (!armed(h, 'kick:' + id)) return;
      const name = nameOf(h, id);
      void h.alliance.kick(id).then((ok) => {
        if (ok) h.toast(t('ally.mem.kicked', { name: esc(name) }), '');
        redraw(h);
      });
    };
  const rank = (id: string, r: number) => {
    const name = nameOf(h, id);
    void h.alliance.setRank(id, r as 1 | 2 | 3 | 4 | 5).then((ok) => {
      if (ok) h.toast(t('ally.mem.ranked', { name: esc(name), rank: esc(rankText(r)) }), 'good');
      redraw(h);
    });
  };
  for (const b of h.modal.all('[data-rk]'))
    b.onclick = () => {
      const [id, r] = (b.dataset.rk ?? '').split(':');
      if (id && r) rank(id, Number(r));
    };
  for (const b of h.modal.all('[data-lead]'))
    b.onclick = () => {
      const id = b.dataset.lead ?? '';
      if (armed(h, 'lead:' + id)) rank(id, 5);
    };
  const lv = h.modal.$('aLeave') as HTMLButtonElement | null;
  if (lv)
    lv.onclick = () => {
      if (!armed(h, 'leave')) return;
      lv.disabled = true;
      void h.alliance.leave().then((r) => {
        lv.disabled = false;
        if (!r) return;
        h.toast(esc(t(r.disbanded ? 'ally.disbanded' : 'ally.left')), '');
        h.save();
        ui.list = null;
        openAlliance(h);
      });
    };
}

// ---- help & gifts

/** A request's building (by kind: 'sawmill', 'pylon'…) or research name. */
const helpWhat = (h: ScreenHost, w: HelpWire): string =>
  w.kind === 'b'
    ? (Object.values(h.city.B).find((b) => b.kind === w.ref)?.name ?? (dataText.building(w.ref) || w.ref))
    : dataText.researchName(w.ref) || w.ref;

function helpHtml(h: ScreenHost): string {
  const c = h.city;
  const a = c.ally!;
  const now = c.now();
  const v = helpView(a, now);
  const myId = h.alliance.myId;
  const mine = (h.alliance.me()?.helps ?? []).filter((x) => x.playerId === myId);
  const helpLabel =
    v.wait > 0 ? withCd(t('ally.help.wait', { t: '\u0001' }), a.helpReadyAt, now) : esc(v.helpLabel);
  const reqs = mine.length
    ? mine
        .map(
          (w) =>
            `<div class="li"><div class="grow"><h4>${esc(t('ally.help.row', { what: helpWhat(h, w), lvl: w.lvl }))}</h4><div class="tbar" style="margin:6px 0 0"><i style="width:${(w.helps / Math.max(1, w.max)) * 100}%"></i></div><p class="wc-sm">${esc(t('ally.help.prog', { n: w.helps, max: w.max }))}</p></div></div>`,
        )
        .join('')
    : `<p class="sub">${esc(t('ally.help.none'))}</p>`;
  const rows = rallyRows(h.alliance.rallies(), c.world.marches, myId, now);
  const rallies = rows.length
    ? rows
        .map((r) => {
          const end = now + r.left * 1000;
          const info = withCd(
            t('ally.rally.info', {
              n: h.alliance.rallies().find((x) => x.id === r.id)?.members.length ?? 0,
              t: '\u0001',
            }),
            end,
            now,
          );
          const act = r.mine
            ? `<span class="pill2 good">${esc(t('ally.rally.in'))}</span>`
            : `<button class="btn ember sm" data-rj="${esc(r.id)}">${esc(t('rally.join'))}</button>`;
          return `<div class="li"><span class="mic alliance">✦</span><div class="grow"><h4>${esc(r.title)}</h4><p>${info}</p></div>${act}</div>`;
        })
        .join('')
    : `<p class="sub">${esc(t('ally.rallies.none'))}</p>`;
  const lim = a.rallies.limit;
  return `<div class="kv"><div><span>${esc(t('ally.help.gifts'))}</span><b>${v.gifts}</b></div><div><span>${esc(t('ally.help.timers'))}</span><b>${esc(v.myHelps ? t('ally.help.myOpen', { n: v.myHelps }) : t('ally.help.auto'))}</b></div></div>
    <div class="row"><button class="btn ember" id="claimGift" ${v.gifts ? '' : 'disabled'}>${esc(v.giftLabel)}</button><button class="btn ice" id="helpAll" ${v.helpDisabled ? 'disabled' : ''}>${helpLabel}</button></div>
    <div class="note">${esc(t('ally.help.note'))}</div>
    <div class="sec">${esc(t('ally.help.mine'))}</div><div class="list">${reqs}</div>
    <div class="sec">${esc(t('ally.rallies'))}${lim !== null ? ` · ${esc(t('ally.rallies.today', { n: a.rallies.today, max: lim }))}` : ''}</div><div class="list">${rallies}</div>`;
}

function wireHelp(h: ScreenHost): void {
  const cg = h.modal.$('claimGift') as HTMLButtonElement | null;
  if (cg)
    cg.onclick = () => {
      cg.disabled = true;
      void h.alliance.claimGifts().then((r) => {
        if (!r) {
          cg.disabled = false;
          return;
        }
        h.toast(`${esc(t('ally.help.got'))} ${lootHtml(r.reward)}`, 'ember');
        h.fly.reward(flyPart(r.reward), cg);
        h.sfx('chest');
        h.save();
        redraw(h);
      });
    };
  const ha = h.modal.$('helpAll') as HTMLButtonElement | null;
  if (ha)
    ha.onclick = () => {
      ha.disabled = true;
      void h.alliance.helpAll().then((r) => {
        if (r) {
          h.toast(esc(t('ally.help.helped', { n: r.helped, g: r.gems, c: r.coins })), 'good');
          if (r.gems) h.fly.reward({ g: r.gems }, ha);
          h.sfx('coin');
        }
        redraw(h);
      });
    };
  for (const b of h.modal.all('[data-rj]')) b.onclick = () => void openRallyJoin(h, b.dataset.rj ?? '');
}

// ---- tech

function techHtml(h: ScreenHost): string {
  const c = h.city;
  const a = c.ally!;
  const rows = techRows(h.alliance.me()?.alliance?.techs ?? null, a.tech, a.don);
  const list = rows
    .map(
      (r) =>
        `<div class="li"><span class="mic alliance">⚑</span><div class="grow"><h4>${esc(r.title)}</h4><p>${esc(r.desc)}</p>${r.maxed ? '' : `<div class="tbar" style="margin:6px 0 0"><i style="width:${r.pct}%"></i></div><p class="wc-sm">${r.prog} / ${r.need}</p>`}</div>${r.maxed ? `<span class="pill2 good">${esc(t('ally.tech.max'))}</span>` : `<button class="btn ember sm" data-don="${r.id}" ${r.canDonate ? '' : 'disabled'}>${esc(t('ally.tech.donate', { cost: '\u0001' })).replace('\u0001', `${icI('wood')} ${fmtN(r.cost)}`)}</button>`}</div>`,
    )
    .join('');
  return `<p class="sub">${esc(t('ally.tech.sub'))} ${donationsText(a.don, a.donMax, a.donRegenSec)}</p><div class="list">${list}</div>`;
}

function wireTech(h: ScreenHost): void {
  for (const b of h.modal.all('[data-don]'))
    b.onclick = () => {
      const id = b.dataset.don as Parameters<typeof h.alliance.donate>[0];
      const row = techRows(
        h.alliance.me()?.alliance?.techs ?? null,
        h.city.ally!.tech,
        h.city.ally!.don,
      ).find((x) => x.id === id);
      if (row && h.city.wood < row.cost) return h.toast(armyErrorText('not_enough_wood'), 'bad');
      (b as HTMLButtonElement).disabled = true;
      void h.alliance.donate(id).then((r) => {
        if (r) {
          h.toast(esc(t('ally.tech.donated', { n: r.coins })), 'good');
          if (r.levelUp)
            h.banner(
              t('ally.tech.up'),
              t('ally.tech.upSub', { name: tk('ally.tech.' + r.tech), lv: r.levelUp }),
            );
          h.sfx('coin');
          h.save();
        }
        redraw(h);
      });
    };
}

// ---- shop

function shopHtml(h: ScreenHost): string {
  const coins = h.city.allianceCoins;
  const cards = shopRows(coins)
    .map(
      (i) =>
        `<div class="card fcard"><h4>${esc(i.name)}</h4><div class="d">${i.desc ? esc(i.desc) : `<div class="items">${lootHtml(i.reward)}</div>`}</div><button class="btn ice sm" data-ash="${i.id}" ${i.afford ? '' : 'disabled'}>${icI('acoin')} ${fmtN(i.cost)}</button></div>`,
    )
    .join('');
  return `<div class="kv"><div><span>${esc(t('ally.shop.coins'))}</span><b>${icI('acoin')} ${fmtN(coins)}</b></div><div><span>${esc(t('ally.shop.earn'))}</span><b>${esc(t('ally.shop.earnHow'))}</b></div></div><div class="grid3">${cards}</div>`;
}

function wireShop(h: ScreenHost): void {
  for (const b of h.modal.all('[data-ash]'))
    b.onclick = () => {
      const id = b.dataset.ash as Parameters<typeof h.alliance.buy>[0];
      (b as HTMLButtonElement).disabled = true;
      void h.alliance.buy(id).then((r) => {
        if (r) {
          if (r.shieldUntil) h.toast(t('ally.shop.shield'), 'good');
          else {
            h.toast(t('ally.shop.bought', { name: esc(tk('ally.shop.' + id)) }), 'good');
            if (r.reward) h.fly.reward(flyPart(r.reward), b);
          }
          h.sfx('coin');
          h.save();
        }
        redraw(h);
      });
    };
}
