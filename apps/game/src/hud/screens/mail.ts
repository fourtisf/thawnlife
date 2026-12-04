/**
 * Mail (prototype `openMail`): ALL / REPORTS / SYSTEM / ALLIANCE tabs with the unread count, a
 * detail view with attachments and CLAIM, READ ALL & CLAIM, structured battle reports with
 * ▶ WATCH REPLAY, and READ CHAPTER for story mails. Titles and bodies are i18n keys with params
 * (a value starting with '@' is itself a key).
 */
import { t } from '@thawline/content';
import type { MailWire } from '@thawline/shared';
import { esc } from '../format';
import {
  MAIL_TABS,
  filterMail,
  flyPart,
  lootHtml,
  mailBody,
  mailCatName,
  mailIcon,
  mailTitle,
  reportRows,
  reportView,
  type MailTab,
  type ReportRow,
} from '../world-model';
import { dateLocales, fmtN } from '../format';
import { scoutView } from '../pvp-model';
import type { ScreenHost } from './host';

const ui = { tab: 'all' as MailTab, mails: [] as MailWire[] };

const TAB_KEY: Record<MailTab, 'mail.tab.all' | 'mail.tab.report' | 'mail.tab.system' | 'mail.tab.alliance'> =
  {
    all: 'mail.tab.all',
    report: 'mail.tab.report',
    system: 'mail.tab.system',
    alliance: 'mail.tab.alliance',
  };

const time = (ms: number): string =>
  new Date(ms).toLocaleTimeString(dateLocales(), { hour: '2-digit', minute: '2-digit' });

const rrRows = (rows: ReportRow[], losses: boolean): string =>
  rows.length
    ? rows
        .map(
          (r) =>
            `<div class="rr"><canvas data-ic="${r.k}" width="40" height="40"></canvas><span>${esc(r.name)}</span><b>${fmtN(r.total)}</b>${
              losses
                ? `<em>${esc(t('report.lost', { n: fmtN(r.lost) }))}${r.wounded ? ` <i>(${esc(t('report.wounded', { n: fmtN(r.wounded) }))})</i>` : ''}</em>`
                : r.lost
                  ? `<em>${esc(t('report.lost', { n: fmtN(r.lost) }))}</em>`
                  : ''
            }</div>`,
        )
        .join('')
    : '<div class="rr"><span>—</span></div>';

/** Structured battle report (prototype report mail body). */
export function reportHtml(m: MailWire): string {
  if (!m.report) return '';
  const v = reportView(m.report);
  const kill = v.kill
    ? `<div class="rep-kill"><b>${esc(v.kill.title)}</b><span>${esc(v.kill.sub)}</span></div>`
    : '';
  const tier = v.tier ? `<p class="center"><span class="pill2 good">${esc(v.tier)}</span></p>` : '';
  return `<div class="rep"><div class="rep-h ${v.win ? 'win' : 'lose'}">${esc(v.head)}</div><p class="sub center">${esc(v.sub)}</p>${tier}${kill}
    <div class="rep-g"><div class="rep-c"><b>${esc(v.mineLabel)}</b><small>${esc(v.mine.power)}</small>${rrRows(v.mine.rows, true)}</div><div class="rep-c"><b>${esc(v.enemyLabel)}</b><small>${esc(v.enemy.power)}</small>${rrRows(v.enemy.rows, false)}</div></div>
    ${v.lost ? `<div class="sec">${esc(t('report.def.lost'))}</div><div class="items">${lootHtml(v.lost)}</div>` : ''}
    ${v.spoils ? `<div class="sec">${esc(t('report.spoils'))}</div><div class="items">${lootHtml(v.spoils)}</div>` : `<p class="sub center">${esc(v.lose ?? '')}</p>`}</div>`;
}

/** A scout report mail (prototype scout mail: their army at home and what can be taken). */
export function scoutHtml(m: MailWire, now: number): string {
  if (!m.scout) return '';
  const v = scoutView(m.scout, now);
  const rows = reportRows(m.scout.troops, null, null);
  return `<div class="rep"><div class="rep-h">${esc(v.head)}</div><p class="sub center">${esc(v.sub)}</p>
    <div class="rep-c"><b>${esc(t('scout.army'))}</b><small>${esc(v.armyPow)}</small>${rrRows(rows, false)}</div>
    <div class="sec">${esc(t('scout.loot'))}</div><div class="items">${lootHtml(v.loot)}</div>
    ${v.towers ? `<p class="sub center">${esc(v.towers)}</p>` : ''}<p class="wc-sm center">${esc(v.fresh)}</p></div>`;
}

export function openMail(h: ScreenHost, id?: string | null): void {
  if (id != null) {
    detail(h, id);
    return;
  }
  list(h);
  void h.world.mail().then((r) => {
    if (!r) return;
    ui.mails = r.mails;
    h.pvp.noteMail(r.mails);
    // only redraw if the inbox is still what is open
    if (h.modal.isOpen && h.modal.$('mailList')) h.modal.reopen(() => list(h));
  });
}

function list(h: ScreenHost): void {
  const tab = ui.tab;
  const mails = filterMail(ui.mails, tab);
  const unread = h.city.mailUnread;
  const tabs = MAIL_TABS.map(
    (k) => `<button class="tab ${tab === k ? 'on' : ''}" data-mt2="${k}">${esc(t(TAB_KEY[k]))}</button>`,
  ).join('');
  const rows = mails.length
    ? mails
        .map(
          (m) =>
            `<button class="li mrow2 ${m.read ? '' : 'unread'}" data-mid="${esc(m.id)}"><span class="mic ${esc(m.cat)}">${mailIcon(m.cat)}</span><div class="grow"><h4>${esc(mailTitle(m))}</h4><p>${esc(time(m.createdAt))}${m.attachments && !m.claimed ? ` · 🎁 ${esc(t('mail.unclaimed'))}` : ''}</p></div>${m.read ? '' : '<i class="ud"></i>'}</button>`,
        )
        .join('')
    : `<p class="sub center">${esc(t('mail.empty'))}</p>`;
  const html = `<div class="m-kicker">${esc(t('mail.inbox', { n: unread }))}</div><h2>${esc(t('mail.title'))}</h2><div class="tabs">${tabs}</div>
    <div class="list" id="mailList">${rows}</div>
    <div class="row" style="margin-top:12px"><button class="btn ghost sm" id="mAll">${esc(t('mail.claimAll'))}</button></div>`;
  h.modal.open(html);
  for (const b of h.modal.all('[data-mt2]'))
    b.onclick = () => {
      ui.tab = b.dataset.mt2 as MailTab;
      h.modal.reopen(() => list(h));
    };
  for (const b of h.modal.all('[data-mid]')) b.onclick = () => detail(h, b.dataset.mid ?? '');
  const all = h.modal.$('mAll') as HTMLButtonElement | null;
  if (all)
    all.onclick = () => {
      all.disabled = true;
      void claimAll(h, all);
    };
}

async function claimAll(h: ScreenHost, btn: HTMLElement): Promise<void> {
  const unread = ui.mails.filter((m) => !m.read && !(m.attachments && !m.claimed));
  const r = await h.world.claimAllMail();
  for (const m of unread) await h.world.readMail(m.id);
  if (r?.reward) {
    h.fly.reward(flyPart(r.reward), btn);
    h.sfx('coin');
  }
  for (const m of ui.mails) {
    m.read = true;
    if (r?.ids.includes(m.id)) m.claimed = true;
  }
  h.save();
  openMail(h);
}

function detail(h: ScreenHost, id: string): void {
  const m = ui.mails.find((x) => x.id === id);
  if (!m) {
    openMail(h);
    return;
  }
  if (!m.read) {
    m.read = true;
    void h.world.readMail(id).then(() => h.save());
  }
  const body = mailBody(m);
  const att = m.attachments
    ? `<div class="sec">${esc(t('mail.attachments'))}</div><div class="items">${lootHtml(m.attachments)}</div>${
        m.claimed
          ? `<span class="pill2 good">${esc(t('mail.claimed'))}</span>`
          : `<div class="row"><button class="btn ember" id="mClaim">${esc(t('mail.claim'))}</button></div>`
      }`
    : '';
  const html = `<button class="btn ghost sm" id="mBack">${esc(t('mail.back'))}</button><div class="m-kicker" style="margin-top:12px">${esc(mailCatName(m.cat))} · ${esc(new Date(m.createdAt).toLocaleString(dateLocales()))}</div><h2>${esc(mailTitle(m))}</h2>
    ${m.report ? `<div class="row" style="justify-content:flex-start;margin-top:10px"><button class="btn ice sm" id="mRep">${esc(t('mail.replay'))}</button></div>` : ''}
    <div class="mbody">${reportHtml(m)}${scoutHtml(m, h.city.now())}${body ? `<p class="sub">${esc(body)}</p>` : ''}${
      m.scene != null
        ? `<div class="row"><button class="btn ember" data-scene="${m.scene}">${esc(t('mail.readChapter'))}</button></div>`
        : ''
    }</div>${att}`;
  h.modal.open(html);
  const back = h.modal.$('mBack');
  if (back) back.onclick = () => openMail(h);
  const rep = h.modal.$('mRep');
  if (rep && m.report) {
    const replay = m.report.replay;
    rep.onclick = () => h.playReplay(replay, () => detail(h, id));
  }
  for (const b of h.modal.all('[data-scene]')) b.onclick = () => h.openScene(Number(b.dataset.scene));
  const cl = h.modal.$('mClaim') as HTMLButtonElement | null;
  if (cl)
    cl.onclick = () => {
      cl.disabled = true;
      void h.world.claimMail(id).then((r) => {
        if (!r) {
          cl.disabled = false;
          return;
        }
        m.claimed = true;
        h.fly.reward(flyPart(r), cl);
        h.sfx('coin');
        h.save();
        h.modal.reopen(() => detail(h, id));
      });
    };
}

/** The mail that carries a battle report (auto-play and toasts). */
export const mailOfReport = (reportId: string): MailWire | undefined =>
  ui.mails.find((m) => m.report?.id === reportId);
