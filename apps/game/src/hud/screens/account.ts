/**
 * Settings → Account (M8): the player id with COPY, Sign in with Apple / Google to keep the city on
 * a new phone (and to switch to the city a sign-in already has), blocked chiefs, the legal pages,
 * signing out and deleting the account (typed confirmation, then a last screen).
 *
 * Local play has no account: the screen says so and keeps the legal links.
 */
import { getLocale, t } from '@thawline/content';
import type { AccountInfo, BlockWire, SignInProvider } from '@thawline/shared';
import type { IdentityToken } from '../../net/signin';
import { legalUrl, type LegalPage } from '../../net/legal';
import { esc } from '../format';
import type { ScreenHost } from './host';

const PROVIDERS: readonly SignInProvider[] = ['apple', 'google'];

const ui: {
  info: AccountInfo | null;
  blocks: BlockWire[] | null;
  /** A link step in progress (the button shows it and does not take a second tap). */
  busy: boolean;
  sureOut: boolean;
} = { info: null, blocks: null, busy: false, sureOut: false };

const providerName = (p: SignInProvider): string => t(`account.provider.${p}`);

/** The typed word that confirms deletion (localized; the server is sent `DELETE`). */
export const deleteWord = (): string => t('account.del.word');
export const deleteWordOk = (typed: string): boolean =>
  typed.trim().toLocaleUpperCase() === deleteWord().toLocaleUpperCase();

export function legalLinks(h: ScreenHost, pages: readonly LegalPage[]): string {
  if (!h.legalBase) return '';
  const name: Record<LegalPage, string> = {
    privacy: t('account.privacy'),
    terms: t('account.terms'),
    support: t('account.support'),
    'delete-account': t('account.delete'),
  };
  return pages
    .map(
      (p) =>
        `<a class="btn ghost sm" href="${esc(legalUrl(h.legalBase, p, getLocale()))}" target="_blank" rel="noopener">${esc(name[p])}</a>`,
    )
    .join('');
}

/** The Settings row that opens this screen. */
export function accountRow(): string {
  return `<div class="list" id="pfAcct"><div class="li"><div class="grow"><h4>${esc(t('account.title'))}</h4><p>${esc(t('account.rowSub'))}</p></div><button class="btn ghost sm" id="pfAccount">${esc(t('account.open'))}</button></div></div>`;
}

export function openAccount(h: ScreenHost): void {
  ui.sureOut = false;
  draw(h);
  if (!h.account.online) return;
  void Promise.all([h.account.info(), h.account.blocks()]).then(([info, blocks]) => {
    ui.info = info ?? ui.info;
    ui.blocks = blocks ?? ui.blocks;
    if (h.modal.isOpen && h.modal.$('acctScreen')) h.modal.reopen(() => draw(h));
  });
}

function providerRows(h: ScreenHost, info: AccountInfo): string {
  const can = h.account.providers;
  const rows = PROVIDERS.filter((p) => info.linked[p] || can.includes(p)).map((p) => {
    const on = info.linked[p];
    const right = on
      ? `<span class="pill2 good">${esc(t('account.linkedState'))}</span>`
      : `<button class="btn ice sm" data-link="${p}" ${ui.busy ? 'disabled' : ''}>${esc(t('account.link'))}</button>`;
    return `<div class="li"><div class="grow"><h4>${esc(providerName(p))}</h4><p>${esc(t(on ? 'account.linkedState' : 'account.notLinked'))}</p></div>${right}</div>`;
  });
  const note = can.length ? '' : `<div class="note" id="acctWebNote">${esc(t('account.webNote'))}</div>`;
  return `${rows.length ? `<div class="list" id="acctLinks">${rows.join('')}</div>` : ''}${note}`;
}

function blockRows(): string {
  if (!ui.blocks) return `<p class="sub">${esc(t('account.loading'))}</p>`;
  if (!ui.blocks.length) return `<p class="sub">${esc(t('account.blockedNone'))}</p>`;
  return `<div class="list">${ui.blocks
    .map(
      (b) =>
        `<div class="li"><div class="grow"><h4>${esc(b.name)}</h4></div><button class="btn ghost sm" data-unblock="${esc(b.id)}">${esc(t('account.unblock'))}</button></div>`,
    )
    .join('')}</div>`;
}

function draw(h: ScreenHost): void {
  const head = `<div class="m-kicker">${esc(t('account.kicker'))}</div><h2>${esc(t('account.title'))}</h2>`;
  const legal = `<div class="sec">${esc(t('account.legal'))}</div><div class="row legal" id="acctLegal">${legalLinks(h, ['privacy', 'terms', 'support'])}</div>`;
  if (!h.account.online) {
    h.modal.open(`<div id="acctScreen">${head}<p class="sub">${esc(t('account.local'))}</p>${legal}</div>`);
    return;
  }
  const info = ui.info;
  if (!info) {
    h.modal.open(`<div id="acctScreen">${head}<p class="sub">${esc(t('account.loading'))}</p>${legal}</div>`);
    return;
  }
  const linked = PROVIDERS.filter((p) => info.linked[p]);
  const idRow = `<div class="list"><div class="li"><div class="grow"><h4>${esc(t('account.id'))}</h4><p><code class="acct-id" id="acctId">${esc(info.id)}</code></p><p>${esc(t('account.idSub'))}</p></div><button class="btn ghost sm" id="acctCopy">${esc(t('account.copy'))}</button></div></div>`;
  const keep = `<div class="sec">${esc(t('account.keep'))}</div><p class="sub">${esc(t('account.keepSub'))}</p>${providerRows(h, info)}`;
  const blocked = `<div class="sec">${esc(t('account.blocked'))}</div><div id="acctBlocks">${blockRows()}</div>`;
  const out = linked.length
    ? `<p class="sub">${esc(t('account.signOutNote', { provider: linked.map(providerName).join(' / ') }))}</p><button class="btn ghost" id="acctOut">${esc(t(ui.sureOut ? 'account.signOutSure' : 'account.signOut'))}</button>`
    : '';
  const danger = `<div class="sec">${esc(t('account.danger'))}</div><div class="row acct-end">${out}<button class="btn danger" id="acctDel">${esc(t('account.delete'))}</button></div>`;
  h.modal.open(`<div id="acctScreen">${head}${idRow}${keep}${blocked}${legal}${danger}</div>`);
  wire(h, info);
}

function wire(h: ScreenHost, info: AccountInfo): void {
  const copy = h.modal.$('acctCopy');
  if (copy) copy.onclick = () => void copyText(h, info.id);
  for (const b of h.modal.all('[data-link]'))
    b.onclick = () => void link(h, b.dataset.link as SignInProvider);
  for (const b of h.modal.all('[data-unblock]'))
    b.onclick = () => {
      const id = b.dataset.unblock ?? '';
      const name = ui.blocks?.find((x) => x.id === id)?.name ?? '';
      (b as HTMLButtonElement).disabled = true;
      void h.account.unblock(id).then((list) => {
        if (!list) {
          (b as HTMLButtonElement).disabled = false;
          return;
        }
        ui.blocks = list;
        h.toast(esc(t('account.unblocked', { name })), 'good');
        // their lines come back with the next chat page
        void h.alliance.loadChat();
        if (h.modal.$('acctScreen')) h.modal.reopen(() => draw(h));
      });
    };
  const out = h.modal.$('acctOut');
  if (out)
    out.onclick = () => {
      if (!ui.sureOut) {
        ui.sureOut = true;
        h.modal.reopen(() => draw(h));
        return;
      }
      ui.sureOut = false;
      (out as HTMLButtonElement).disabled = true;
      void h.account.signOut().then((ok) => {
        if (!ok) (out as HTMLButtonElement).disabled = false;
      });
    };
  const del = h.modal.$('acctDel');
  if (del) del.onclick = () => openDelete(h);
}

async function copyText(h: ScreenHost, text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    h.toast(esc(t('account.copied')), 'good');
  } catch {
    // no clipboard access (an old WebView): select the id so a long press copies it
    const el = h.modal.$('acctId');
    const sel = window.getSelection();
    if (!el || !sel) return;
    const r = document.createRange();
    r.selectNodeContents(el);
    sel.removeAllRanges();
    sel.addRange(r);
  }
}

async function link(h: ScreenHost, p: SignInProvider): Promise<void> {
  if (ui.busy) return;
  ui.busy = true;
  h.modal.reopen(() => draw(h));
  const r = await h.account.link(p);
  ui.busy = false;
  if (r.k === 'linked') {
    h.sfx('done');
    h.toast(esc(t('account.linked', { provider: providerName(p) })), 'good');
    h.track('settings_change', { key: 'account.link', value: p });
    ui.info = (await h.account.info()) ?? ui.info;
  }
  if (r.k === 'in_use') return openInUse(h, p, r.token);
  if (h.modal.$('acctScreen')) h.modal.reopen(() => draw(h));
}

/** The sign-in already has its own city: open that one here, or stay. */
function openInUse(h: ScreenHost, p: SignInProvider, token: IdentityToken): void {
  const linked = PROVIDERS.filter((x) => ui.info?.linked[x]);
  const lose = linked.length
    ? t('account.inUse.linked', { provider: linked.map(providerName).join(' / ') })
    : t('account.inUse.guest');
  h.modal.open(
    `<div id="inUse"><div class="m-kicker">${esc(t('account.kicker'))}</div><h2>${esc(t('account.inUse.title'))}</h2><p class="sub">${esc(t('account.inUse.body', { provider: providerName(p) }))}</p><div class="note">${esc(lose)}</div><div class="row acct-end"><button class="btn ghost" id="inUseNo">${esc(t('account.cancel'))}</button><button class="btn ember" id="inUseGo">${esc(t('account.inUse.go'))}</button></div></div>`,
  );
  h.modal.$('inUseNo')!.onclick = () => openAccount(h);
  const go = h.modal.$('inUseGo') as HTMLButtonElement;
  go.onclick = () => {
    go.disabled = true;
    void h.account.signIn(p, token).then((moved) => {
      if (!moved) openAccount(h);
    });
  };
}

/** Delete: what goes, the typed word, then the last screen. */
export function openDelete(h: ScreenHost): void {
  const word = deleteWord();
  h.modal.open(
    `<div id="delScreen"><div class="m-kicker">${esc(t('account.kicker'))}</div><h2>${esc(t('account.del.title'))}</h2><p class="sub">${esc(t('account.del.body'))}</p><label class="del-word"><span>${esc(t('account.del.prompt', { word }))}</span><input id="delWord" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="20" aria-label="${esc(t('account.del.prompt', { word }))}"></label><div class="row acct-end"><button class="btn ghost" id="delBack">${esc(t('account.back'))}</button><button class="btn danger" id="delGo" disabled>${esc(t('account.del.go'))}</button></div></div>`,
  );
  const inp = h.modal.$('delWord') as HTMLInputElement;
  const go = h.modal.$('delGo') as HTMLButtonElement;
  inp.oninput = () => (go.disabled = !deleteWordOk(inp.value));
  h.modal.$('delBack')!.onclick = () => openAccount(h);
  go.onclick = () => {
    if (!deleteWordOk(inp.value)) return;
    go.disabled = true;
    void h.account.deleteAccount().then((ok) => {
      if (!ok) {
        go.disabled = false;
        return;
      }
      ui.info = null;
      ui.blocks = null;
      deleted(h);
    });
  };
}

/** The account is gone: nothing else is reachable; closing starts a new city. */
function deleted(h: ScreenHost): void {
  const again = () => location.reload();
  h.modal.open(
    `<div id="delDone"><div class="m-kicker">THAWLINE</div><h2>${esc(t('account.del.done.title'))}</h2><p class="sub">${esc(t('account.del.done.body'))}</p><div class="row acct-end"><button class="btn ember" id="delAgain">${esc(t('account.del.again'))}</button></div></div>`,
    again,
  );
  h.modal.$('delAgain')!.onclick = again;
}
