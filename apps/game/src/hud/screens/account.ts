/**
 * Settings → Account (M8): the player id with COPY, creating an account (email + password, then the
 * 6-digit code the address gets) or Sign in with Apple / Google to keep the city on any device,
 * logging in to another account (its city opens here) and a new password with an emailed code,
 * blocked chiefs, the legal pages, signing out and deleting the account (typed confirmation, then a
 * last screen). On the web the start screen asks for an account before play (`startGate`).
 *
 * Local play has no account: the screen says so and keeps the legal links.
 */
import { getLocale, t, type I18nKey } from '@thawline/content';
import type { AccountInfo, BlockWire, SignInProvider } from '@thawline/shared';
import type { IdentityToken } from '../../net/signin';
import { legalUrl, type LegalPage } from '../../net/legal';
import { esc } from '../format';
import { termsHtml } from '../markup';
import type { ScreenHost } from './host';

const PROVIDERS: readonly SignInProvider[] = ['apple', 'google'];

const ui: {
  info: AccountInfo | null;
  blocks: BlockWire[] | null;
  /** A link step in progress (the button shows it and does not take a second tap). */
  busy: boolean;
  sureOut: boolean;
  /** Creating the account: the code went to this address (the password waits for SEND AGAIN). */
  pending: { email: string; password: string; resendAt: number } | null;
} = { info: null, blocks: null, busy: false, sureOut: false, pending: null };

/** The new-password screen: the code went to this address. */
let forgot: { email: string; resendAt: number } | null = null;

/** Where the create-account form is: the Account screen, or the sign-up sheet over the start screen. */
let formIn: 'account' | 'start' = 'account';

/** The web start screen waits for an account: this lets the player in (with the new email). */
let gateOpen: ((email: string) => void) | null = null;

/** The server sends one code a minute to an address. */
const RESEND_MS = 60_000;

const providerName = (p: SignInProvider): string => t(`account.provider.${p}`);

/** What can bring this account back on another device: Apple / Google, and its email. */
const linkedNames = (info: AccountInfo): string[] => [
  ...PROVIDERS.filter((p) => info.linked[p]).map(providerName),
  ...(info.email ? [t('account.email.provider')] : []),
];

/** The account can be opened on another device: it has an email, Apple or Google. */
export const hasLogin = (info: AccountInfo): boolean => !!info.email || PROVIDERS.some((p) => info.linked[p]);

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** What is wrong with typed credentials (`fresh`: a new password, 8+ characters), else null. */
export function credError(email: string, password: string, fresh: boolean): I18nKey | null {
  if (!email.trim() || !password) return 'account.login.empty';
  if (!EMAIL_RE.test(email.trim())) return 'account.email.bad';
  if (fresh && password.length < 8) return 'account.email.short';
  return null;
}

const svg = (paths: string): string => `<svg viewBox="0 0 24 24" aria-hidden="true">${paths}</svg>`;
const ICON = {
  mail: svg('<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="m4 7 8 6 8-6"/>'),
  lock: svg('<rect x="4.5" y="10.5" width="15" height="10" rx="2.5"/><path d="M8 10.5v-3a4 4 0 0 1 8 0v3"/>'),
  eye: svg(
    '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
  ),
  eyeOff: svg(
    '<path d="m3 3 18 18"/><path d="M10.6 5.6a9.8 9.8 0 0 1 1.4-.1c6 0 9.5 6.5 9.5 6.5a16 16 0 0 1-3 3.9M6.5 6.9C4 8.6 2.5 12 2.5 12S6 18.5 12 18.5a9 9 0 0 0 4.6-1.3"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
  ),
  key: svg('<circle cx="8" cy="15" r="4"/><path d="m11 12 9-9m-4 4 3 3m-5-1 2 2"/>'),
  info: svg('<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5M12 7.6v.1"/>'),
};

type FieldKind = 'email' | 'username' | 'current-password' | 'new-password' | 'code';

/**
 * A labeled input with its icon (passwords get a show/hide eye, a new one its rule), set up for
 * password managers and the phone's code suggestions. `side`: a link right of the label.
 */
function field(id: string, kind: FieldKind, label: string, side = ''): string {
  const pass = kind === 'current-password' || kind === 'new-password';
  const attrs =
    kind === 'code'
      ? 'class="acct-code" inputmode="numeric" autocomplete="one-time-code" autocapitalize="off" spellcheck="false" maxlength="9" placeholder="······"'
      : pass
        ? `type="password" autocomplete="${kind}" maxlength="128"`
        : `type="email" inputmode="email" autocomplete="${kind}" autocapitalize="off" spellcheck="false" maxlength="254"`;
  const icon = kind === 'code' ? '' : pass ? ICON.lock : ICON.mail;
  const eye = pass
    ? `<button class="auth-eye" type="button" data-eye="${id}" aria-label="${esc(t('account.pass.show'))}" aria-pressed="false">${ICON.eye}</button>`
    : '';
  const hint = kind === 'new-password' ? `<p class="auth-hint">${esc(t('account.email.hint'))}</p>` : '';
  return `<div class="auth-field"><div class="auth-label"><label for="${id}">${esc(label)}</label>${side}</div><div class="auth-input${kind === 'code' ? ' code' : ''}">${icon}<input id="${id}" ${attrs}>${eye}</div>${hint}</div>`;
}

/** Email + password inputs (`pre`Mail / `pre`Pass). */
const credFields = (pre: string, kind: 'new-password' | 'current-password', side = ''): string =>
  field(`${pre}Mail`, kind === 'new-password' ? 'email' : 'username', t('account.email.label')) +
  field(`${pre}Pass`, kind, t('account.email.password'), side);

/** A form's message line (an error, or `ok`). */
const msgLine = (id: string): string => `<p class="auth-msg" id="${id}" role="alert"></p>`;

const goButton = (id: string, key: I18nKey): string =>
  `<button class="btn ember auth-go" id="${id}" type="submit"${ui.busy ? ' disabled aria-busy="true"' : ''}>${esc(t(key))}</button>`;

const linkButton = (id: string, text: string, disabled = false): string =>
  `<button class="auth-link" id="${id}" type="button"${disabled ? ' disabled' : ''}>${esc(text)}</button>`;

/** "We sent a code to <b>address</b>…" */
const sentHtml = (key: I18nKey, email: string): string =>
  esc(t(key, { email })).replace(esc(email), `<b>${esc(email)}</b>`);

/**
 * The log in / create account / new password card: the brand, the LOG IN · CREATE ACCOUNT tabs (on
 * the web's start screen), an icon, the title and the body.
 */
function authCard(o: {
  id: string;
  tabs?: 'login' | 'signup';
  icon?: string;
  title: string;
  /** HTML */
  sub: string;
  subId?: string;
  body: string;
  foot?: string;
}): string {
  const tab = (id: string, on: boolean, key: I18nKey) =>
    `<button type="button" role="tab" id="${id}" aria-selected="${on}">${esc(t(key))}</button>`;
  const tabs = o.tabs
    ? `<div class="auth-tabs" role="tablist">${tab('tabLogin', o.tabs === 'login', 'account.email.login')}${tab('tabSignup', o.tabs === 'signup', 'account.email.create')}</div>`
    : '';
  return `<div class="auth" id="${o.id}"><div class="auth-brand">THAWLINE</div>${tabs}${o.icon ? `<div class="auth-icon">${o.icon}</div>` : ''}<h2 class="auth-title">${esc(o.title)}</h2><p class="auth-sub"${o.subId ? ` id="${o.subId}"` : ''}>${o.sub}</p>${o.body}${o.foot ? `<div class="auth-foot">${o.foot}</div>` : ''}</div>`;
}

/** The tabs and the show-password eyes of the open card. */
function wireAuth(h: ScreenHost): void {
  const login = h.modal.$('tabLogin');
  if (login)
    login.onclick = () => (login.getAttribute('aria-selected') === 'true' ? null : openLogin(h, 'start'));
  const signUp = h.modal.$('tabSignup');
  if (signUp) signUp.onclick = () => (signUp.getAttribute('aria-selected') === 'true' ? null : openSignUp(h));
  for (const b of h.modal.all('[data-eye]'))
    b.onclick = () => {
      const inp = h.modal.$(b.dataset.eye ?? '') as HTMLInputElement | null;
      if (!inp) return;
      const show = inp.type === 'password';
      inp.type = show ? 'text' : 'password';
      b.setAttribute('aria-pressed', String(show));
      b.setAttribute('aria-label', t(show ? 'account.pass.hide' : 'account.pass.show'));
      b.innerHTML = show ? ICON.eyeOff : ICON.eye;
      inp.focus();
    };
}

/** A submit button waiting on the server (a spinner, no second tap), or done. */
function busy(b: HTMLButtonElement | null, on: boolean): void {
  if (!b) return;
  b.disabled = on;
  if (on) b.setAttribute('aria-busy', 'true');
  else b.removeAttribute('aria-busy');
}

/** The 6 digits of a typed code (spaces and dashes dropped), else null. */
export function codeOf(typed: string): string | null {
  const c = typed.replace(/[\s-]/g, '');
  return /^\d{6}$/.test(c) ? c : null;
}

/** The SEND AGAIN button (`id`) with the seconds left until the next code. */
function resendTick(h: ScreenHost, id: string, at: number): void {
  const b = h.modal.$(id) as HTMLButtonElement | null;
  if (!b || b.dataset.busy) return;
  const left = Math.ceil((at - Date.now()) / 1000);
  b.disabled = left > 0;
  b.textContent = left > 0 ? t('account.code.againIn', { sec: left }) : t('account.code.again');
}

const inputValue = (h: ScreenHost, id: string): string =>
  (h.modal.$(id) as HTMLInputElement | null)?.value ?? '';

const button = (h: ScreenHost, id: string, disabled: boolean): void =>
  busy(h.modal.$(id) as HTMLButtonElement | null, disabled);

/** A form's message line (`good`: not an error). */
function say(h: ScreenHost, id: string, text: string, good = false): void {
  const el = h.modal.$(id);
  if (!el) return;
  el.textContent = text;
  el.classList.toggle('ok', good);
}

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

/**
 * The Chief profile's account card (online): the player id with COPY, whether the city is saved to
 * an account, and the way to the Account screen.
 */
export function accountCard(h: ScreenHost): string {
  const id = h.account.online ? h.account.playerId : null;
  if (!id) return '';
  const state = ui.info ? accountState(ui.info) : '';
  return `<div class="list" id="pfIdCard"><div class="li"><div class="grow"><h4>${esc(t('account.id'))}</h4><p><code class="acct-id" id="pfId">${esc(id)}</code></p><p id="pfAcctState">${esc(state)}</p></div><div class="row pf-id-btns"><button class="btn ghost sm" id="pfIdCopy">${esc(t('account.copy'))}</button><button class="btn ice sm" id="pfAcctBtn">${esc(t('account.profile.btn'))}</button></div></div></div>`;
}

const accountState = (info: AccountInfo): string =>
  info.email
    ? t('account.profile.email', { email: info.email })
    : linkedNames(info).length
      ? t('account.linkedState') + ' · ' + linkedNames(info).join(' / ')
      : t('account.profile.guest');

export function wireAccountCard(h: ScreenHost): void {
  const id = h.account.playerId;
  const copy = h.modal.$('pfIdCopy');
  if (!copy || !id) return;
  copy.onclick = () => void copyText(h, id, 'pfId');
  h.modal.$('pfAcctBtn')!.onclick = () => openAccount(h);
  // once per game: creating the account updates it, and switching accounts reloads the game
  if (ui.info) return;
  void h.account.info().then((info) => {
    ui.info = info ?? ui.info;
    const el = h.modal.$('pfAcctState');
    if (el && ui.info) el.textContent = accountState(ui.info);
  });
}

/** The Settings row that opens this screen. */
export function accountRow(): string {
  return `<div class="list" id="pfAcct"><div class="li"><div class="grow"><h4>${esc(t('account.title'))}</h4><p>${esc(t('account.rowSub'))}</p></div><button class="btn ghost sm" id="pfAccount">${esc(t('account.open'))}</button></div></div>`;
}

export function openAccount(h: ScreenHost): void {
  ui.sureOut = false;
  formIn = 'account';
  draw(h);
  if (!h.account.online) return;
  void Promise.all([h.account.info(), h.account.blocks()]).then(([info, blocks]) => {
    ui.info = info ?? ui.info;
    ui.blocks = blocks ?? ui.blocks;
    if (h.modal.isOpen && h.modal.$('acctScreen')) redraw(h);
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
  return rows.length ? `<div class="list" id="acctLinks">${rows.join('')}</div>` : '';
}

/** The account's email, or the forms that create the account. */
function emailBlock(info: AccountInfo): string {
  if (info.email)
    return `<div class="list" id="acctEmailRow"><div class="li"><div class="grow"><h4>${esc(t('account.email.title'))}</h4><p id="acctEmailNow">${esc(info.email)}</p></div><span class="pill2 good">${esc(t('account.linkedState'))}</span></div></div>`;
  return createForms('account', '');
}

/**
 * The code step of creating the account; or the form that creates it. In the Account screen they
 * carry their own heading and the way to log in; on the sign-up card the card has them. `legal`: the
 * Terms line under the button.
 */
function createForms(ctx: 'account' | 'start', legal: string): string {
  const p = ui.pending;
  if (p) {
    const head =
      ctx === 'account'
        ? `<h4 class="auth-step">${esc(t('account.code.title'))}</h4><p class="auth-sub" id="acctCodeSent">${sentHtml('account.code.sent', p.email)}</p>`
        : '';
    return `<form class="auth-form" id="acctCodeForm" novalidate>${head}${field('acctCode', 'code', t('account.code.label'))}${msgLine('acctErr')}${goButton('acctConfirm', 'account.code.confirm')}<div class="auth-row"><span>${esc(t('account.code.didnt'))}</span>${linkButton('acctResend', t('account.code.again'), true)}</div><div class="auth-row">${linkButton('acctChange', t('account.code.change'))}</div></form>`;
  }
  const login =
    ctx === 'account'
      ? `<div class="auth-row" id="acctLoginRow"><span>${esc(t('account.email.have'))}</span>${linkButton('acctLogin', t('account.login.link'))}</div>`
      : '';
  return `<form class="auth-form" id="acctEmailForm" novalidate>${credFields('acct', 'new-password')}${msgLine('acctErr')}${goButton('acctCreate', 'account.email.create')}${legal}</form>${login}`;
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

/**
 * Draw the Account screen (or the sign-up sheet) again (fresh data, a step done), keeping what the
 * player typed.
 */
function redraw(h: ScreenHost): void {
  const typed = h.modal.all('input[id]').map((el) => [el.id, (el as HTMLInputElement).value] as const);
  const active = document.activeElement;
  const focus = active instanceof HTMLElement && h.modal.root.contains(active) ? active.id : '';
  h.modal.reopen(() => (formIn === 'start' ? drawSignUp(h) : draw(h)));
  for (const [id, v] of typed) {
    const el = h.modal.$(id) as HTMLInputElement | null;
    if (el && !el.value) el.value = v;
  }
  if (focus) h.modal.$(focus)?.focus();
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
  const linked = linkedNames(info);
  const idRow = `<div class="list"><div class="li"><div class="grow"><h4>${esc(t('account.id'))}</h4><p><code class="acct-id" id="acctId">${esc(info.id)}</code></p><p>${esc(t('account.idSub'))}</p></div><button class="btn ghost sm" id="acctCopy">${esc(t('account.copy'))}</button></div></div>`;
  const keep = `<div class="sec">${esc(t('account.keep'))}</div>${info.email ? '' : `<p class="sub">${esc(t('account.keepSub'))}</p>`}${emailBlock(info)}${providerRows(h, info)}`;
  const blocked = `<div class="sec">${esc(t('account.blocked'))}</div><div id="acctBlocks">${blockRows()}</div>`;
  const out = linked.length
    ? `<p class="sub">${esc(t('account.signOutNote', { provider: linked.join(' / ') }))}</p><button class="btn ghost" id="acctOut">${esc(t(ui.sureOut ? 'account.signOutSure' : 'account.signOut'))}</button>`
    : '';
  const danger = `<div class="sec">${esc(t('account.danger'))}</div><div class="row acct-end">${out}<button class="btn danger" id="acctDel">${esc(t('account.delete'))}</button></div>`;
  const tick = () => {
    if (ui.pending) resendTick(h, 'acctResend', ui.pending.resendAt);
  };
  h.modal.open(`<div id="acctScreen">${head}${idRow}${keep}${blocked}${legal}${danger}</div>`, null, tick);
  tick();
  wire(h, info);
}

/** The create-account form and its code step (the Account screen or the sign-up sheet). */
function wireCreate(h: ScreenHost): void {
  const form = h.modal.$('acctEmailForm') as HTMLFormElement | null;
  if (form)
    form.onsubmit = (e) => {
      e.preventDefault();
      void createAccount(h);
    };
  const codeForm = h.modal.$('acctCodeForm') as HTMLFormElement | null;
  if (codeForm)
    codeForm.onsubmit = (e) => {
      e.preventDefault();
      void confirmCode(h);
    };
  const change = h.modal.$('acctChange');
  if (change)
    change.onclick = () => {
      const mail = ui.pending?.email ?? '';
      ui.pending = null;
      redraw(h);
      const el = h.modal.$('acctMail') as HTMLInputElement | null;
      if (el) el.value = mail;
    };
  const resend = h.modal.$('acctResend');
  if (resend) resend.onclick = () => void resendSignUp(h);
  const login = h.modal.$('acctLogin');
  if (login) login.onclick = () => openLogin(h, formIn);
  wireAuth(h);
}

/**
 * The web asks for an account before play. `el` (on the start screen) says so and offers CREATE
 * ACCOUNT and LOG IN until the account has a login; then `open` shows the play button. An account
 * that already has one (the session stays on this device) goes straight to play.
 */
export function startGate(h: ScreenHost, el: HTMLElement, open: () => void): void {
  el.innerHTML = `<p class="start-gate-msg">${esc(t('hud.start.gateWait'))}</p>`;
  const pass = (email: string | null) => {
    gateOpen = null;
    el.innerHTML = email
      ? `<p class="start-gate-msg" id="startAcct">${esc(t('account.profile.email', { email }))}</p>`
      : '';
    open();
  };
  void h.account.info().then((info) => {
    // no answer from the server: let them play (the city stays on the server either way)
    if (!info) return pass(null);
    ui.info = info;
    if (hasLogin(info)) return pass(info.email);
    gateOpen = pass;
    el.innerHTML = `<p class="start-gate-msg">${esc(t('hud.start.gate'))}</p><div class="row start-gate-btns"><button class="btn ember" id="gateCreate">${esc(t('account.email.create'))}</button><button class="btn ghost" id="gateLogin">${esc(t('account.email.login'))}</button></div>`;
    el.querySelector<HTMLElement>('#gateCreate')!.onclick = () => openSignUp(h);
    el.querySelector<HTMLElement>('#gateLogin')!.onclick = () => openLogin(h, 'start');
  });
}

/** Create an account over the start screen (the city on this device becomes the account's). */
export function openSignUp(h: ScreenHost): void {
  formIn = 'start';
  drawSignUp(h);
}

function drawSignUp(h: ScreenHost): void {
  const p = ui.pending;
  const tick = () => {
    if (ui.pending) resendTick(h, 'acctResend', ui.pending.resendAt);
  };
  const legal = h.legalBase ? `<p class="auth-legal">${termsHtml(h.legalBase)}</p>` : '';
  h.modal.open(
    p
      ? authCard({
          id: 'signupScreen',
          icon: ICON.mail,
          title: t('account.code.title'),
          sub: sentHtml('account.code.sent', p.email),
          subId: 'acctCodeSent',
          body: createForms('start', ''),
        })
      : authCard({
          id: 'signupScreen',
          tabs: gateOpen ? 'signup' : undefined,
          title: t('account.signup.title'),
          sub: esc(t('account.signup.sub')),
          body: createForms('start', legal),
        }),
    null,
    tick,
  );
  h.modal.raise();
  tick();
  wireCreate(h);
}

function wire(h: ScreenHost, info: AccountInfo): void {
  const copy = h.modal.$('acctCopy');
  if (copy) copy.onclick = () => void copyText(h, info.id, 'acctId');
  for (const b of h.modal.all('[data-link]'))
    b.onclick = () => void link(h, b.dataset.link as SignInProvider);
  wireCreate(h);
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
        if (h.modal.$('acctScreen')) redraw(h);
      });
    };
  const out = h.modal.$('acctOut');
  if (out)
    out.onclick = () => {
      if (!ui.sureOut) {
        ui.sureOut = true;
        redraw(h);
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

async function copyText(h: ScreenHost, text: string, elId: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    h.toast(esc(t('account.copied')), 'good');
  } catch {
    // no clipboard access (an old WebView): select the id so a long press copies it
    const el = h.modal.$(elId);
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
  redraw(h);
  const r = await h.account.link(p);
  ui.busy = false;
  if (r.k === 'linked') {
    h.sfx('done');
    h.toast(esc(t('account.linked', { provider: providerName(p) })), 'good');
    h.track('settings_change', { key: 'account.link', value: p });
    ui.info = (await h.account.info()) ?? ui.info;
  }
  if (r.k === 'in_use') return openInUse(h, p, r.token);
  if (h.modal.$('acctScreen')) redraw(h);
}

/** Create an account, step 1: check the form, then a code goes to the address. */
async function createAccount(h: ScreenHost): Promise<void> {
  if (ui.busy) return;
  const mail = inputValue(h, 'acctMail').trim().toLowerCase();
  const pass = inputValue(h, 'acctPass');
  const err = credError(mail, pass, true);
  say(h, 'acctErr', err ? t(err) : '');
  if (err) return;
  ui.busy = true;
  button(h, 'acctCreate', true);
  const fail = await h.account.startEmail(mail, pass);
  ui.busy = false;
  if (fail) {
    // (fresh data may have drawn the screen again meanwhile)
    button(h, 'acctCreate', false);
    say(h, 'acctErr', fail);
    return;
  }
  ui.pending = { email: mail, password: pass, resendAt: Date.now() + RESEND_MS };
  if (!h.modal.$(formIn === 'start' ? 'signupScreen' : 'acctScreen')) return;
  redraw(h);
  h.modal.$('acctCode')?.focus();
}

/** Step 2: the emailed code puts the address and the password on this city. */
async function confirmCode(h: ScreenHost): Promise<void> {
  const p = ui.pending;
  if (!p || ui.busy) return;
  const code = codeOf(inputValue(h, 'acctCode'));
  if (!code) return say(h, 'acctErr', t('account.code.bad'));
  ui.busy = true;
  button(h, 'acctConfirm', true);
  const fail = await h.account.verifyEmail(p.email, code);
  ui.busy = false;
  if (fail) {
    button(h, 'acctConfirm', false);
    say(h, 'acctErr', fail);
    return;
  }
  ui.pending = null;
  h.sfx('done');
  h.track('settings_change', { key: 'account.link', value: 'email' });
  if (formIn === 'start') {
    // the start screen lets the player in
    if (ui.info) ui.info = { ...ui.info, email: p.email };
    h.modal.close();
    gateOpen?.(p.email);
    return;
  }
  h.toast(esc(t('account.email.created', { email: p.email })), 'good');
  const fresh = await h.account.info();
  ui.info = fresh ?? (ui.info ? { ...ui.info, email: p.email } : null);
  if (h.modal.$('acctScreen')) redraw(h);
}

async function resendSignUp(h: ScreenHost): Promise<void> {
  const p = ui.pending;
  const b = h.modal.$('acctResend') as HTMLButtonElement | null;
  if (!p || !b || b.dataset.busy || Date.now() < p.resendAt) return;
  b.dataset.busy = '1';
  b.disabled = true;
  const fail = await h.account.startEmail(p.email, p.password);
  delete b.dataset.busy;
  if (fail) return say(h, 'acctErr', fail);
  p.resendAt = Date.now() + RESEND_MS;
  resendTick(h, 'acctResend', p.resendAt);
  say(h, 'acctErr', t('account.code.resent'), true);
}

/** What happens to the city on screen when another account opens here. */
const loseNote = (info: AccountInfo | null): string => {
  if (!info) return '';
  const linked = linkedNames(info);
  return linked.length
    ? t('account.inUse.linked', { provider: linked.join(' / ') })
    : t('account.inUse.guest');
};

/** Login screens opened from the start screen sit above it. */
function lift(h: ScreenHost, from: 'start' | 'account'): void {
  if (from === 'start') h.modal.raise();
}

/**
 * What logging in to another account costs here: said only when the city on screen has progress (a
 * new visitor's fresh city is nothing to lose).
 */
const leaveNote = (h: ScreenHost): string => {
  if (h.city.quest <= 0 || !ui.info) return '';
  return linkedNames(ui.info).length ? loseNote(ui.info) : t('account.login.leaveGuest');
};

/** A quiet line with an info icon (above the main button). */
const noteBox = (id: string, note: string): string =>
  `<p class="auth-note" id="${id}"${note ? '' : ' hidden'}>${ICON.info}<span>${esc(note)}</span></p>`;

/** The start screen has not loaded the account yet: show what is lost when it arrives. */
function noteWhenLoaded(h: ScreenHost, id: string): void {
  if (ui.info || !h.account.online) return;
  void h.account.info().then((info) => {
    ui.info = info ?? ui.info;
    const n = h.modal.$(id);
    const text = leaveNote(h);
    if (n && text) {
      n.querySelector('span')!.textContent = text;
      n.hidden = false;
    }
  });
}

/**
 * Log in with email + password (from the start screen or the Account screen): that account's city
 * opens on this device.
 */
export function openLogin(h: ScreenHost, from: 'start' | 'account', typed = ''): void {
  const forgotLink = linkButton('loginForgot', t('account.forgot.btn'));
  h.modal.open(
    authCard({
      id: 'loginScreen',
      // the web's start screen: no account yet, so creating one is the other way in
      tabs: from === 'start' && gateOpen ? 'login' : undefined,
      title: t('account.login.welcome'),
      sub: esc(t('account.login.sub')),
      body: `<form class="auth-form" id="loginForm" novalidate>${credFields('login', 'current-password', forgotLink)}${msgLine('loginErr')}${noteBox('loginNote', leaveNote(h))}${goButton('loginGo', 'account.email.login')}<p class="auth-fine">${esc(t('account.login.stay'))}</p></form>`,
      foot: from === 'account' ? linkButton('loginBack', t('account.backLink')) : undefined,
    }),
  );
  lift(h, from);
  wireAuth(h);
  noteWhenLoaded(h, 'loginNote');
  const mailIn = h.modal.$('loginMail') as HTMLInputElement;
  mailIn.value = typed;
  const back = h.modal.$('loginBack');
  if (back) back.onclick = () => openAccount(h);
  h.modal.$('loginForgot')!.onclick = () => openForgot(h, from, mailIn.value.trim());
  const go = h.modal.$('loginGo') as HTMLButtonElement;
  (h.modal.$('loginForm') as HTMLFormElement).onsubmit = (e) => {
    e.preventDefault();
    const mail = inputValue(h, 'loginMail').trim();
    const pass = inputValue(h, 'loginPass');
    const err = credError(mail, pass, false);
    say(h, 'loginErr', err ? t(err) : '');
    if (err || go.disabled) return;
    busy(go, true);
    void h.account.logInEmail(mail.toLowerCase(), pass).then((fail) => {
      // null: the game reloads into that account
      if (fail === null) return;
      busy(go, false);
      say(h, 'loginErr', fail);
    });
  };
}

/**
 * Forgot the password: the account's email gets a code, then the code and a new password log in
 * (that account's city opens on this device).
 */
export function openForgot(h: ScreenHost, from: 'start' | 'account', typed = ''): void {
  forgot = null;
  drawForgot(h, from, typed);
}

function drawForgot(h: ScreenHost, from: 'start' | 'account', typed: string): void {
  const f = forgot;
  if (!f) {
    h.modal.open(
      authCard({
        id: 'forgotScreen',
        icon: ICON.key,
        title: t('account.forgot.title'),
        sub: esc(t('account.forgot.sub')),
        body: `<form class="auth-form" id="forgotForm" novalidate>${field('forgotMail', 'username', t('account.email.label'))}${msgLine('forgotErr')}${goButton('forgotSend', 'account.forgot.send')}</form>`,
        foot: linkButton('forgotBack', t('account.login.backTo')),
      }),
    );
    lift(h, from);
    const mailIn = h.modal.$('forgotMail') as HTMLInputElement;
    mailIn.value = typed;
    h.modal.$('forgotBack')!.onclick = () => openLogin(h, from, mailIn.value.trim());
    const send = h.modal.$('forgotSend') as HTMLButtonElement;
    (h.modal.$('forgotForm') as HTMLFormElement).onsubmit = (e) => {
      e.preventDefault();
      const mail = mailIn.value.trim().toLowerCase();
      const err: I18nKey | null = !mail
        ? 'account.login.empty'
        : EMAIL_RE.test(mail)
          ? null
          : 'account.email.bad';
      say(h, 'forgotErr', err ? t(err) : '');
      if (err || send.disabled) return;
      busy(send, true);
      void h.account.forgotPassword(mail).then((fail) => {
        if (fail) {
          busy(send, false);
          say(h, 'forgotErr', fail);
          return;
        }
        forgot = { email: mail, resendAt: Date.now() + RESEND_MS };
        if (h.modal.$('forgotScreen')) drawForgot(h, from, mail);
      });
    };
    return;
  }
  const tick = () => resendTick(h, 'forgotResend', f.resendAt);
  h.modal.open(
    authCard({
      id: 'forgotScreen',
      icon: ICON.mail,
      title: t('account.code.title'),
      sub: sentHtml('account.forgot.sent', f.email),
      subId: 'forgotSent',
      body: `<form class="auth-form" id="forgotForm" novalidate><input id="forgotUser" type="email" autocomplete="username" hidden readonly>${field('forgotCode', 'code', t('account.code.label'))}${field('forgotPass', 'new-password', t('account.forgot.newPass'))}${msgLine('forgotErr')}${noteBox('forgotNote', leaveNote(h))}${goButton('forgotGo', 'account.forgot.go')}<div class="auth-row"><span>${esc(t('account.code.didnt'))}</span>${linkButton('forgotResend', t('account.code.again'), true)}</div></form>`,
      foot: linkButton('forgotBack', t('account.code.change')),
    }),
    null,
    tick,
  );
  lift(h, from);
  wireAuth(h);
  tick();
  noteWhenLoaded(h, 'forgotNote');
  (h.modal.$('forgotUser') as HTMLInputElement).value = f.email;
  h.modal.$('forgotCode')?.focus();
  h.modal.$('forgotBack')!.onclick = () => openForgot(h, from, f.email);
  const resend = h.modal.$('forgotResend') as HTMLButtonElement;
  resend.onclick = () => {
    if (resend.dataset.busy || Date.now() < f.resendAt) return;
    resend.dataset.busy = '1';
    resend.disabled = true;
    void h.account.forgotPassword(f.email).then((fail) => {
      delete resend.dataset.busy;
      if (fail) return say(h, 'forgotErr', fail);
      f.resendAt = Date.now() + RESEND_MS;
      tick();
      say(h, 'forgotErr', t('account.code.resent'), true);
    });
  };
  const go = h.modal.$('forgotGo') as HTMLButtonElement;
  (h.modal.$('forgotForm') as HTMLFormElement).onsubmit = (e) => {
    e.preventDefault();
    const code = codeOf(inputValue(h, 'forgotCode'));
    const pass = inputValue(h, 'forgotPass');
    const err: I18nKey | null = !code ? 'account.code.bad' : pass.length < 8 ? 'account.email.short' : null;
    say(h, 'forgotErr', err ? t(err) : '');
    if (err || !code || go.disabled) return;
    busy(go, true);
    void h.account.resetPassword(f.email, code, pass).then((fail) => {
      // null: the game reloads into that account
      if (fail === null) return;
      busy(go, false);
      say(h, 'forgotErr', fail);
    });
  };
}

/** The sign-in already has its own city: open that one here, or stay. */
function openInUse(h: ScreenHost, p: SignInProvider, token: IdentityToken): void {
  const lose = loseNote(ui.info) || t('account.inUse.guest');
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
