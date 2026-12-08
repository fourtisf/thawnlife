/**
 * Static HUD DOM (prototype markup: HUD, world-map shell, joystick, modal, start screen) with the
 * same ids and classes as the prototype so the ported CSS applies unchanged. Every visible string
 * comes from i18n. Dynamic values are filled in by the HUD controller after mounting.
 *
 * The game canvas itself is not part of this markup: Pixi creates and owns it.
 */
import { getLocale, t, type I18nKey } from '@thawline/content';
import { legalUrl, type LegalPage } from '../net/legal';

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (s: string): string => s.replace(/[&<>"']/g, (c) => ESC[c]!);
const tx = (key: I18nKey, vars?: Record<string, string | number>): string => esc(t(key, vars));

export interface HudMarkupOptions {
  /** Shown in the start-screen footer. */
  version?: string;
  /** Base URL of the legal pages (M8): the start screen links the Terms and the Privacy Policy. */
  legalBase?: string;
  /** Online: progress is kept by the server (the footer says so). */
  online?: boolean;
}

/** "By playing you accept the Terms and the Privacy Policy" (Play's UGC policy), with links. */
export function termsHtml(base: string): string {
  const name = { terms: t('account.terms'), privacy: t('account.privacy') };
  const a = (p: LegalPage & keyof typeof name) =>
    base
      ? `<a href="${esc(legalUrl(base, p, getLocale()))}" target="_blank" rel="noopener">${esc(name[p])}</a>`
      : esc(name[p]);
  return esc(t('hud.start.terms', { terms: '\u0001', privacy: '\u0002' }))
    .replace('\u0001', a('terms'))
    .replace('\u0002', a('privacy'));
}

export function hudMarkup(opts: HudMarkupOptions = {}): string {
  const version = opts.version ?? '1.0.0';
  return `
<div id="hud" class="hide">
  <div class="tl">
    <div class="glass chief">
      <div class="av"><canvas id="avC" width="112" height="112"></canvas><span class="lv" id="fLv">1</span><span class="dot hide" id="profDot"></span></div>
      <div><div class="cn"><span class="cnt">${tx('hud.chief.title')}</span><button class="vipb" id="btnVip">${tx('hud.chief.vip', { lvl: 0 })}</button><button class="bst-badges hide" id="bstBadges" aria-label="${tx('hud.aria.boosts')}"></button></div>
        <div class="pw"><svg viewBox="0 0 24 24" fill="#ffb06a"><path d="M12 2l2.6 6.3 6.8.5-5.2 4.4 1.6 6.6L12 16.3 6.2 19.8l1.6-6.6L2.6 8.8l6.8-.5z"/></svg><b id="power">0</b></div>
        <div class="temp" id="tempLine">${tx('hud.chief.furnaceLv')}<span id="fLv2">1</span> · <b id="tempV">+6°C</b></div>
        <div class="cfuel"><svg viewBox="0 0 24 24" fill="#ffb06a"><path d="M12 2c1 3 4 4.5 4 8.5 0 1.2-.4 2.3-1 3.2.2-1.6-.6-3-1.8-3.9.2 2-1 3.4-2.2 3.4-1.6 0-2.4-1.3-2-3-2 1.3-3 3.3-3 5.3 0 3.4 2.7 6.5 6 6.5s6-3 6-6.7C18 9.6 13.6 6.6 12 2z"/></svg><div class="bar fuel" id="fuelBarW"><i id="fuelBar"></i></div><b id="fuelT">0/30</b><span class="hopei" title="${tx('hud.aria.hope')}">♥<b id="hopeV">60</b></span></div><div class="bar fhp hide" id="fHpW"><i id="fHp"></i></div></div>
    </div>
    <div id="quest" class="glass quest">
      <div class="q-head"><span class="q-tag">${tx('hud.quest.tag')} <span id="qNum">1</span></span><span class="q-rew" id="qRew"></span></div>
      <div class="q-text" id="qText">—</div>
      <div class="bar"><i id="qBar"></i></div>
      <div class="q-prog"><span id="qProg">0/0</span><span id="qHint">${tx('hud.quest.followArrow')}</span><button class="q-go" id="qGo">${tx('hud.go')}</button></div>
      <div class="q-tasks">
        <button class="q-task hide" id="tkB"><span class="q-ti"><canvas id="tkBc" width="64" height="64"></canvas></span><span class="q-tl"><small>${tx('hud.task.build')}</small><b id="tkBt">—</b><em id="tkBs"></em></span><span class="q-tgo">${tx('hud.go')}</span></button>
        <button class="q-task q-daily hide" id="tkD"><span class="q-ti"><canvas data-spr="chest" width="64" height="64"></canvas></span><span class="q-tl"><small id="tkDk">${tx('hud.task.daily')}</small><b id="tkDt">—</b><span class="q-tbar"><i id="tkDb"></i></span></span><span class="q-tgo">${tx('hud.go')}</span></button>
      </div>
    </div>
    <div class="glass vpanel">
      <div class="vp-row"><span class="vp-title">${tx('hud.valley.title')}</span><span class="vp-pct" id="vPct">0%</span></div>
      <div class="bar"><i id="vBar"></i></div>
      <div class="vp-sub"><span id="vSurv">${tx('hud.valley.frozen', { n: 0 })}</span><span id="vDeep">${tx('hud.valley.deep', { n: 0 })}</span></div>
    </div>
    <div class="glass vpanel">
            <div class="vp-sub"><span id="vWork">${tx('hud.valley.workers', { n: 0 })}</span><span id="vSick"></span></div>
    </div>
  </div>
  <div class="tc" id="tc">
    <div id="storm" class="glass storm"><svg class="i" viewBox="0 0 24 24" fill="none" stroke="#bfe6ff" stroke-width="2" stroke-linecap="round"><path d="M12 2v20M4.5 6.5l15 11M19.5 6.5l-15 11M9 3.5l3 2 3-2M9 20.5l3-2 3 2"/></svg>
      <span id="stLbl">${tx('hud.storm.in')}</span><b id="stT">3:30</b><span class="phase" id="dayPhase">${tx('hud.phase.dusk')}</span></div>
    <div class="trow" id="trow"></div>
    <div id="toasts"></div>
  </div>
  <div class="tr">
    <button class="glass pill bld" id="bldPill" aria-label="${tx('hud.aria.builders', { free: 1, max: 1 })}"><svg viewBox="0 0 24 24" aria-hidden="true"><g transform="rotate(-40 12 12)"><rect x="10.7" y="9" width="2.6" height="13" rx="1.2" fill="#d7965a" stroke="#6e4220" stroke-width=".8"/><path d="M5.6 3.6h11.6a2.2 2.2 0 0 1 2.2 2.2v3a1.1 1.1 0 0 1-1.1 1.1H5.6a1.9 1.9 0 0 1-1.9-1.9V5.5a1.9 1.9 0 0 1 1.9-1.9z" fill="#e8f0f8" stroke="#62778d" stroke-width=".9"/><rect x="4.6" y="4.6" width="2.4" height="4.4" rx=".7" fill="#b3c3d4"/><rect x="9.8" y="3.6" width="4.4" height="6.4" fill="#ffb25a" opacity=".85"/></g></svg><b id="bldN">1/1</b><span class="plus" id="bldPlus" aria-hidden="true">+</span></button>
    <div class="glass pill"><canvas data-ic="wood" width="48" height="48"></canvas><b id="wood">0</b><small id="wRate"></small></div>
    <div class="glass pill"><canvas data-ic="coal" width="48" height="48"></canvas><b id="coal">0</b><small id="cRate"></small></div>
    <div class="glass pill" id="meatPill"><canvas data-ic="meat" width="48" height="48"></canvas><b id="meat">0</b><small id="mRate"></small></div>
    <div class="glass pill surv"><canvas data-ic="person" width="48" height="48"></canvas><b id="surv">0/4</b></div>
    <div class="glass pill gem"><canvas data-ic="gem" width="48" height="48"></canvas><b id="gems">0</b><button class="plus" id="gemPlus">+</button></div>
  </div>
  <div class="rcol">
    <button class="glass iconbtn" id="btnEvents" aria-label="${tx('hud.aria.events')}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/><circle cx="12" cy="15" r="1.6" fill="currentColor"/></svg><span class="dot hide" id="evDot"></span><span class="tag">${tx('hud.tag.events')}</span></button>
    <button class="glass iconbtn" id="btnPass" aria-label="${tx('hud.aria.pass')}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16v4a2 2 0 0 0 0 4v4H4v-4a2 2 0 0 0 0-4z"/><path d="M10 7v12" stroke-dasharray="2 2"/></svg><span class="dot hide" id="passDot"></span><span class="tag">${tx('hud.tag.pass')}</span></button>
    <button class="glass iconbtn shop" id="btnShop" aria-label="${tx('hud.aria.shop')}"><svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9h16l-1.3 10.2a2 2 0 0 1-2 1.8H7.3a2 2 0 0 1-2-1.8z"/><path d="M8.5 9V7a3.5 3.5 0 0 1 7 0v2"/></svg><span class="dot hide" id="shopDot" aria-label="${tx('hud.aria.shopDot')}"></span><span class="tag">${tx('hud.tag.shop')}</span></button>
    <button class="glass iconbtn" id="btnGift" aria-label="${tx('hud.aria.daily')}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3.5" y="9" width="17" height="11.5" rx="2"/><path d="M2.5 9h19v-1a1 1 0 0 0-1-1h-17a1 1 0 0 0-1 1zM12 7v13.5M12 7c-1.5-3.5-5.5-3.8-5.5-1.5S10 7 12 7zm0 0c1.5-3.5 5.5-3.8 5.5-1.5S14 7 12 7z"/></svg><span class="dot" id="giftDot"></span><span class="tag">${tx('hud.tag.daily')}</span></button>
    <button class="glass iconbtn fbtn" id="btnFirst" aria-label="${tx('hud.aria.firstTopUp')}"><svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="9" width="17" height="11.5" rx="2"/><path d="M2.5 9h19v-2.5h-19zM12 6.5v14"/><path d="M12 6.5C10.5 3 6.5 2.7 6.5 5S10 6.5 12 6.5zm0 0c1.5-3.5 5.5-3.8 5.5-1.5S14 6.5 12 6.5z"/></svg><span class="tag">${tx('hud.tag.firstTopUp')}</span></button>
    <button class="glass iconbtn hide" id="btnSound" aria-label="${tx('hud.aria.sound')}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11"/></svg></button>
    <div class="glass zoomc" id="zoomc"><button id="zIn" aria-label="${tx('hud.aria.zoomIn')}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button><button id="zOut" aria-label="${tx('hud.aria.zoomOut')}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14"/></svg></button></div>
  </div>
  <div id="mini" class="glass"><canvas id="miniC" width="312" height="234"></canvas><span id="miniLbl">${tx('hud.mini.label')}</span></div>
  <div class="bc">
    <div class="ctxrow hide" id="ctxRow"><button class="ctxbtn hide" id="ctxBtn"><span id="ctxTxt">${tx('hud.ctx.upgrade')}</span><kbd>E</kbd></button><button class="ctxbtn act hide" id="ctxAct"><span id="ctxActTxt">${tx('hud.ctx.recruit')}</span><kbd>R</kbd></button></div>
    <div class="glass php" id="php"><span>${tx('hud.hp')}</span><div class="bar"><i id="pHp"></i></div></div>
    <div class="glass pack" id="pack"><canvas data-ic="wood" width="48" height="48"></canvas><b id="pWood">0</b><canvas data-ic="coal" width="48" height="48"></canvas><b id="pCoal">0</b><span class="cap" id="pCap">0 / 12</span><span class="zone" id="zoneState">${tx('hud.zone.warm')}</span></div>
  </div>
  <div class="glass nav" id="nav">
    <button class="nb" id="btnBuild" aria-label="${tx('hud.aria.build')}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 6l4 4M3 21l8.5-8.5M13.5 4.5l6 6-2.5 2.5-6-6z"/><path d="M11.5 12.5l-2-2"/></svg><span class="nl">${tx('hud.nav.city')}</span></button>
    <button class="nb" id="btnHeroes" aria-label="${tx('hud.aria.heroes')}"><svg viewBox="0 0 24 24" fill="none" stroke="#e6f4ff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l7 3v5c0 5-3.2 8.3-7 10-3.8-1.7-7-5-7-10V6z"/><path d="M9 12l2 2 4-4"/></svg><span class="dot hide" id="heroDot"></span><span class="nl">${tx('hud.nav.heroes')}</span></button>
    <button class="nb" id="btnTroops" aria-label="${tx('hud.aria.troops')}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l7 3v5c0 5-3.2 8.3-7 10-3.8-1.7-7-5-7-10V6z"/><path d="M9 9l6 6M15 9l-6 6"/></svg><span class="nl">${tx('hud.nav.troops')}</span></button>
    <button class="nb world" id="btnWorld" aria-label="${tx('hud.aria.world')}"><svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.6 2.8 3.9 5.8 3.9 9s-1.3 6.2-3.9 9c-2.6-2.8-3.9-5.8-3.9-9S9.4 5.8 12 3z"/></svg><span class="wb hide" id="wbadge"></span><span class="dot hide" id="worldDot"></span><span class="nl">${tx('hud.nav.world')}</span></button>
    <button class="nb" id="btnBattle" aria-label="${tx('hud.aria.battle')}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 17.5L3 6V3h3l11.5 11.5M13 19l6-6M16 16l4 4M19 21l2-2M9.5 6.5L21 18v3h-3"/></svg><span class="dot hide" id="batDot"></span><span class="nl">${tx('hud.nav.battle')}</span></button>
    <button class="nb" id="btnAlly" aria-label="${tx('hud.aria.alliance')}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="9" cy="8" r="3.2"/><circle cx="17" cy="9.5" r="2.5"/><path d="M3 19c.6-3.4 3-5.2 6-5.2s5.4 1.8 6 5.2M15 14.5c2.6-.3 5 1 5.6 4"/></svg><span class="dot hide" id="allyDot"></span><span class="nl">${tx('hud.nav.alliance')}</span></button>
    <button class="nb" id="btnMail" aria-label="${tx('hud.aria.mail')}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5.5" width="18" height="13" rx="2.5"/><path d="M3.5 7l8.5 6 8.5-6"/></svg><span class="dot hide" id="mailDot"></span><span class="nl">${tx('hud.nav.mail')}</span></button>
  </div>
  <div class="skills">
    <div class="sk-tip hide" id="skTip" role="status"></div>
    <button class="skill ult locked" id="skUlt"><canvas id="ultC" width="128" height="128"></canvas><svg class="lock" viewBox="0 0 24 24" fill="none" stroke="#e6f4ff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="9.5" rx="2"/><path d="M8.5 11V8a3.5 3.5 0 0 1 7 0v3"/></svg><span class="cd"></span><kbd>3</kbd><span class="lbl" id="ultLbl">${tx('hud.skill.hero')}</span></button>
    <button class="skill over" id="skOver"><svg viewBox="0 0 24 24" fill="#fff4e8"><path d="M12 2c1 3 4 4.5 4 8.5 0 1.2-.4 2.3-1 3.2.2-1.6-.6-3-1.8-3.9.2 2-1 3.4-2.2 3.4-1.6 0-2.4-1.3-2-3-2 1.3-3 3.3-3 5.3 0 3.4 2.7 6.5 6 6.5s6-3 6-6.7C18 9.6 13.6 6.6 12 2z"/></svg><span class="cd"></span><kbd>2</kbd><span class="lbl">${tx('hud.skill.overdrive')}</span></button>
    <button class="skill big" id="skFlare"><svg viewBox="0 0 24 24" fill="#fff3e2"><circle cx="12" cy="12" r="3.4"/><path d="M12 1.5l1.3 5.2h-2.6zM12 22.5l-1.3-5.2h2.6zM1.5 12l5.2-1.3v2.6zM22.5 12l-5.2 1.3v-2.6zM4.6 4.6l4.6 2.8-1.8 1.8zM19.4 19.4l-4.6-2.8 1.8-1.8zM19.4 4.6l-2.8 4.6-1.8-1.8zM4.6 19.4l2.8-4.6 1.8 1.8z"/></svg><span class="cd"></span><kbd>␣</kbd><span class="lbl">${tx('hud.skill.flare')}</span></button>
  </div>
  <div id="banner"><h1 id="bnT"></h1><p id="bnS"></p></div>
</div>
<div id="wmap" class="hide">
  <div id="wmC"></div>
  <div class="wm-scrim"></div>
  <div class="wm-top">
    <button class="wm-back" id="wmBack"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>${tx('hud.wm.back')}</button>
    <div class="glass wm-title"><b>${tx('hud.wm.title')}</b><small>${tx('hud.wm.sub', { state: 219 })}</small></div>
    <div class="wm-res">
      <div class="glass pill"><canvas data-ic="wood" width="48" height="48"></canvas><b id="wmW">0</b></div>
      <div class="glass pill"><canvas data-ic="coal" width="48" height="48"></canvas><b id="wmC_">0</b></div>
      <div class="glass pill"><canvas data-ic="meat" width="48" height="48"></canvas><b id="wmM">0</b></div>
      <div class="glass pill"><canvas data-ic="alloy" width="48" height="48"></canvas><b id="wmA">0</b></div>
      <div class="glass pill"><canvas data-ic="gem" width="48" height="48"></canvas><b id="wmG">0</b></div>
    </div>
  </div>
  <div class="wm-side">
    <button class="glass" id="wmZin" aria-label="${tx('hud.aria.zoomIn')}">+</button>
    <button class="glass" id="wmZout" aria-label="${tx('hud.aria.zoomOut')}">−</button>
    <button class="glass" id="wmHome" aria-label="${tx('hud.aria.myCity')}"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/></svg></button>
    <button class="glass" id="wmTroops" aria-label="${tx('hud.aria.troops')}"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l7 3v5c0 5-3.2 8.3-7 10-3.8-1.7-7-5-7-10V6z"/><path d="M9 9l6 6M15 9l-6 6"/></svg></button>
    <button class="glass" id="wmFind" aria-label="${tx('world.find.aria')}"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L21 21"/></svg></button>
    <div class="glass wm-xy" id="wmXY"></div>
  </div>
  <div class="glass wm-find hide" id="wmFindBox"></div>
  <div class="glass wm-tip hide" id="wmTip"></div>
  <div class="wm-march" id="wmMarch"></div>
  <div class="glass wm-card hide" id="wmCard"></div>
</div>
<div id="joy"><div id="joyKnob"></div></div>
<div id="modal" class="modal hide"><div class="glass sheet" id="sheet"></div></div>
<div id="start">
  <div class="logo">${tx('hud.start.logo')}</div>
  <div class="tag">${tx('hud.start.tag')}</div>
  <div class="chips">
    <span class="chip move">${tx('hud.start.chipMove')}</span>
    <span class="chip touch">${tx('hud.start.chipMoveTouch')}</span>
    <span class="chip">${tx('hud.start.chipGather')}</span>
    <span class="chip">${tx('hud.start.chipHeat')}</span>
    <span class="chip keys">${tx('hud.start.chipKeys')}</span>
  </div>
  <button class="btn ember" id="btnBegin">${tx('hud.start.begin')}</button>
  <div class="start-gate hide" id="startGate"></div>
  <button class="lnk hide" id="btnNew">${tx('hud.start.newGame')}</button>
  <div class="start-signin hide" id="startSignIn"><span>${tx('hud.start.haveCity')}</span><span class="row" id="startSignBtns"></span></div>
  <p class="terms" id="startTerms">${termsHtml(opts.legalBase ?? '')}</p>
  <div class="proto">${tx(opts.online ? 'hud.start.footerOnline' : 'hud.start.footer', { version: version })}</div>
</div>
`;
}
