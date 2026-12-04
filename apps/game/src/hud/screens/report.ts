/**
 * Report and block (M8; App Store 1.2, Play's user-generated content policy): from an alliance chat
 * line, a member row, an alliance in the join list, or a chief's city on the world map. A report
 * goes to the admin queue with a copy of what was reported; blocking hides the chief's chat lines,
 * past and future (Settings → Account lists blocks for unblocking).
 */
import { MODERATION, t, type ReportKind, type ReportReason } from '@thawline/content';
import { esc } from '../format';
import type { ScreenHost } from './host';

export interface ReportTarget {
  kind: ReportKind;
  /** The chief (chat, player) or the alliance. */
  targetId: string;
  /** Chat: the line's id. */
  ref?: string;
  /** Shown in the heading: the chief's name, or `[TAG] Name`. */
  name: string;
  /** Chat: the line, quoted. */
  quote?: string;
}

/** The ⋯ button that opens the report sheet (chat lines, member rows, alliance rows). */
export const reportBtn = (attr: string, name: string): string =>
  `<button class="rep-btn" ${attr} aria-label="${esc(t('report.more', { name }))}" title="${esc(t('report.more', { name }))}">⋯</button>`;

const ui: { reason: ReportReason | null; busy: boolean } = { reason: null, busy: false };

/** `back` reopens the screen the report came from. */
export function openReport(h: ScreenHost, target: ReportTarget, back: () => void): void {
  ui.reason = null;
  ui.busy = false;
  draw(h, target, back);
}

function draw(h: ScreenHost, tg: ReportTarget, back: () => void): void {
  const reasons = MODERATION.report.reasons
    .filter((r) => r !== 'name' || tg.kind !== 'chat')
    .map(
      (r) =>
        `<button class="rep-r ${ui.reason === r ? 'on' : ''}" data-rr="${r}" aria-pressed="${ui.reason === r}">${esc(t(`report.reason.${r}`))}</button>`,
    )
    .join('');
  const quote = tg.quote ? `<blockquote class="rep-q">${esc(tg.quote)}</blockquote>` : '';
  const canBlock = tg.kind !== 'alliance';
  const block = canBlock
    ? `<div class="sec">${esc(t('report.blockHead'))}</div><div class="li"><div class="grow"><p>${esc(t('report.blockNote'))}</p></div><button class="btn ghost sm" id="repBlock">${esc(t('report.block', { name: tg.name }))}</button></div>`
    : '';
  h.modal.open(
    `<div id="repScreen"><div class="m-kicker">${esc(t(`report.kicker.${tg.kind}`))}</div><h2>${esc(tg.name)}</h2>${quote}<div class="sec">${esc(t('report.why'))}</div><div class="rep-rs" role="group" aria-label="${esc(t('report.why'))}">${reasons}</div><textarea id="repNote" maxlength="${MODERATION.report.noteMax}" rows="2" placeholder="${esc(t('report.note'))}" aria-label="${esc(t('report.note'))}"></textarea><div class="row acct-end"><button class="btn ghost" id="repBack">${esc(t('account.back'))}</button><button class="btn ember" id="repSend" ${ui.reason && !ui.busy ? '' : 'disabled'}>${esc(t('report.send'))}</button></div>${block}</div>`,
  );
  const note = h.modal.$('repNote') as HTMLTextAreaElement;
  const send = h.modal.$('repSend') as HTMLButtonElement;
  for (const b of h.modal.all('[data-rr]'))
    b.onclick = () => {
      ui.reason = b.dataset.rr as ReportReason;
      for (const x of h.modal.all('[data-rr]')) {
        const on = x === b;
        x.classList.toggle('on', on);
        x.setAttribute('aria-pressed', String(on));
      }
      send.disabled = ui.busy;
    };
  h.modal.$('repBack')!.onclick = back;
  send.onclick = () => {
    const reason = ui.reason;
    if (!reason || ui.busy) return;
    ui.busy = true;
    send.disabled = true;
    const text = note.value.trim();
    void h.account
      .report({
        kind: tg.kind,
        targetId: tg.targetId,
        ...(tg.ref ? { ref: tg.ref } : {}),
        reason,
        ...(text ? { note: text } : {}),
      })
      .then((ok) => {
        ui.busy = false;
        if (ok) back();
        else send.disabled = false;
      });
  };
  const blk = h.modal.$('repBlock') as HTMLButtonElement | null;
  if (blk)
    blk.onclick = () => {
      blk.disabled = true;
      void h.account.block(tg.targetId).then((ok) => {
        if (!ok) {
          blk.disabled = false;
          return;
        }
        h.alliance.hideFrom(tg.targetId);
        h.sfx('ui');
        h.toast(esc(t('report.blocked', { name: tg.name })), 'good');
        back();
      });
    };
}
