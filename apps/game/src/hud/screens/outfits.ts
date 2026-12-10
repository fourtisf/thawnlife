/**
 * Hero Outfits (M10): every hero has a rare, an epic and a legendary outfit, bought with gems. The
 * hero card has a compact wardrobe: a row of thumbnails (classic and the three outfits) and one
 * line for the outfit picked (rarity, name, bonus, one action: buy, equip, recruit first). Picking
 * a thumbnail tries the outfit on the card's own portrait, marked PREVIEW until it is worn. The
 * shop lists all outfits, filtered by rarity. A worn outfit changes the hero's portrait everywhere
 * and their figure in battle, and adds its Hero Power bonus.
 */
import { GAME_DATA, dataText, t, type HeroSkinRarity } from '@thawline/content';
import { HERO_SKIN_IDS, heroSkinDef, heroSkinsOf, type HeroId, type HeroSkinId } from '@thawline/shared';
import { esc, fmtN, icI } from '../format';
import type { ScreenHost } from './host';
import { showOutfitReveal } from './outfit-reveal';

const RARITIES: readonly HeroSkinRarity[] = ['legendary', 'epic', 'rare'];

const pct = (id: HeroSkinId): number => Math.round(heroSkinDef(id).pow * 100);
const rarityLabel = (r: HeroSkinRarity): string => t(`army.skins.rarity.${r}`);

/** The outfit picked in the open hero's wardrobe ('' = the classic clothes); one hero at a time. */
const picked: Partial<Record<HeroId, HeroSkinId | ''>> = {};

/** The outfit shown in hero `hero`'s wardrobe: the one picked, else the one worn, else classic. */
function pickOf(h: ScreenHost, hero: HeroId): HeroSkinId | '' {
  const p = picked[hero];
  if (p !== undefined && (p === '' || heroSkinsOf(hero).includes(p))) return p;
  return h.city.army.heroLook[hero] ?? '';
}

/**
 * The hero card's portrait: the outfit picked in the wardrobe, with a PREVIEW tag while it is not
 * the one worn. Goes inside `.hd-port#hdPort`.
 */
export function heroPortHtml(h: ScreenHost, hero: HeroId): string {
  const pick = pickOf(h, hero);
  const tryOn = pick !== (h.city.army.heroLook[hero] ?? '');
  return `<canvas data-hero="${hero}" data-hskin="${pick}" width="200" height="200"></canvas>${tryOn ? `<em class="hd-try">${esc(t('army.outfit.preview'))}</em>` : ''}`;
}

/** The action for one outfit: equipped, equip, recruit first, or buy for gems. */
function outfitBtn(h: ScreenHost, hero: HeroId, id: HeroSkinId | null): string {
  const A = h.city.army;
  const worn = A.heroLook[hero] ?? null;
  if (worn === id) return `<span class="pill2 good">${esc(t('army.skins.wearing'))}</span>`;
  if (id === null || A.heroSkins.includes(id))
    return `<button class="btn ice sm" data-hswear="${id ?? ''}" data-hshero="${hero}">${esc(t('army.skins.wear'))}</button>`;
  if (!A.heroes[hero])
    return `<button class="btn ghost sm" data-hsrec="${hero}">${esc(t('army.outfit.recruit'))}</button>`;
  return `<button class="btn ember sm" data-hsbuy="${id}">${icI('gem')} ${fmtN(heroSkinDef(id).gems)}</button>`;
}

/** One thumbnail of the wardrobe row. */
function tile(h: ScreenHost, hero: HeroId, id: HeroSkinId | null, sel: boolean): string {
  const A = h.city.army;
  const worn = (A.heroLook[hero] ?? null) === id;
  const own = id === null || A.heroSkins.includes(id);
  const rar = id ? heroSkinDef(id).rarity : 'classic';
  const label = id ? rarityLabel(heroSkinDef(id).rarity) : t('army.outfit.default');
  const name = id ? dataText.heroSkinName(id) : t('army.outfit.classic');
  const mark = worn ? '<i class="hot-on">✓</i>' : own ? '' : `<i class="hot-lock">${icI('gem')}</i>`;
  return `<button class="hot ${rar}${sel ? ' sel' : ''}${own ? '' : ' lock'}" data-hpick="${id ?? ''}" data-hshero="${hero}" title="${esc(name)}" aria-pressed="${sel}"><canvas data-hero="${hero}" data-hskin="${id ?? ''}" data-still width="120" height="120"></canvas>${mark}<span>${esc(label)}</span></button>`;
}

/** The OUTFITS wardrobe on an owned hero's card. */
export function heroOutfitsHtml(h: ScreenHost, hero: HeroId): string {
  const ids = heroSkinsOf(hero);
  if (!ids.length) return '';
  // a pick is a try-on for the hero on screen: other heroes open in what they wear
  for (const k of Object.keys(picked) as HeroId[]) if (k !== hero) delete picked[k];
  const A = h.city.army;
  const pick = pickOf(h, hero);
  const id = pick || null;
  const rar = id ? heroSkinDef(id).rarity : 'classic';
  const owned = ids.filter((i) => A.heroSkins.includes(i)).length;
  const badge = id
    ? `<span class="sk-rar ${rar}">${esc(rarityLabel(heroSkinDef(id).rarity))}</span>`
    : `<span class="sk-rar">${esc(t('army.outfit.default'))}</span>`;
  const name = id ? dataText.heroSkinName(id) : t('army.outfit.classic');
  const bonus = id ? `<small class="hout-pow">${esc(t('army.outfit.pow', { pct: pct(id) }))}</small>` : '';
  const tiles = [tile(h, hero, null, pick === ''), ...ids.map((i) => tile(h, hero, i, pick === i))].join('');
  return `<div class="hout" id="hOut" data-hero="${hero}">
    <div class="hout-h"><b>${esc(t('army.outfit.title'))}</b><span class="hout-own">${esc(t('army.outfit.owned', { n: owned, total: ids.length }))}</span></div>
    <div class="hout-body">
      <div class="hout-tiles">${tiles}</div>
      <div class="hout-info ${rar}"><div class="hout-txt">${badge}<b class="hout-name">${esc(name)}</b>${bonus}</div>${outfitBtn(h, hero, id)}</div>
    </div>
  </div>`;
}

/** The rarity shown in the shop's outfit list, until the game reloads. */
let shopRarity: HeroSkinRarity = 'legendary';

function shopCard(h: ScreenHost, id: HeroSkinId): string {
  const A = h.city.army;
  const d = heroSkinDef(id);
  const hero = d.hero;
  const on = A.heroLook[hero] === id;
  const own = A.heroSkins.includes(id);
  return `<div class="hoc ${d.rarity}${on ? ' on' : ''}${own ? ' own' : ''}"><span class="sk-rar ${d.rarity}">${esc(rarityLabel(d.rarity))}</span><canvas data-hero="${hero}" data-hskin="${id}" data-still width="160" height="160"></canvas><b>${esc(dataText.heroSkinName(id))}</b><small>${esc(GAME_DATA.heroes[hero].name)} · ${esc(t('army.outfit.pow', { pct: pct(id) }))}</small>${outfitBtn(h, hero, id)}</div>`;
}

function shopListHtml(h: ScreenHost): string {
  const tabs = RARITIES.map((r) => {
    const n = HERO_SKIN_IDS.filter((i) => heroSkinDef(i).rarity === r).length;
    return `<button class="hof-tab ${r}${r === shopRarity ? ' on' : ''}" data-hof="${r}" aria-pressed="${r === shopRarity}">${esc(rarityLabel(r))} <i>${n}</i></button>`;
  }).join('');
  const cards = HERO_SKIN_IDS.filter((i) => heroSkinDef(i).rarity === shopRarity)
    .map((i) => shopCard(h, i))
    .join('');
  return `<div class="hof-tabs" role="group">${tabs}</div><div class="hout-row shop" id="shOutfits">${cards}</div>`;
}

/** The HERO OUTFITS block in the shop's skin section. */
export function shopOutfitsHtml(h: ScreenHost): string {
  return `<div class="m-kicker" style="margin-top:16px">${esc(t('shop.outfits.kicker'))}</div><p class="sub">${esc(t('shop.outfits.sub'))}</p><div id="shOfList">${shopListHtml(h)}</div>`;
}

const within = (root: ParentNode, sel: string): HTMLElement[] =>
  Array.from(root.querySelectorAll<HTMLElement>(sel));

/** Replaces `el` with fresh markup, paints its portraits and wires its buttons again. */
function swap(h: ScreenHost, el: Element, html: string, reopen: () => void): void {
  const box = document.createElement('div');
  box.innerHTML = html;
  const next = box.firstElementChild;
  if (!next) return;
  el.replaceWith(next);
  h.fillIcons(next);
  wireIn(h, next, reopen);
}

/** Wires the outfit buttons inside `root`. */
function wireIn(h: ScreenHost, root: ParentNode, reopen: () => void): void {
  for (const b of within(root, '[data-hpick]'))
    b.onclick = () => {
      const hero = b.dataset.hshero as HeroId;
      picked[hero] = (b.dataset.hpick || '') as HeroSkinId | '';
      h.sfx('ui');
      const box = h.modal.$('hOut');
      if (box) swap(h, box, heroOutfitsHtml(h, hero), reopen);
      // the card's portrait tries the outfit on
      const port = h.modal.$('hdPort');
      if (port) {
        port.innerHTML = heroPortHtml(h, hero);
        h.fillIcons(port);
      }
    };
  for (const b of within(root, '[data-hof]'))
    b.onclick = () => {
      shopRarity = b.dataset.hof as HeroSkinRarity;
      h.sfx('ui');
      const list = h.modal.$('shOfList');
      if (list) swap(h, list, `<div id="shOfList">${shopListHtml(h)}</div>`, reopen);
    };
  for (const b of within(root, '[data-hsbuy]'))
    b.onclick = () => {
      const id = b.dataset.hsbuy as HeroSkinId;
      if (!h.army.act({ t: 'heroskins.buy', id })) return;
      picked[heroSkinDef(id).hero] = id;
      reopen();
      // the change plays above the screen, which already shows the outfit underneath
      showOutfitReveal(h, id);
    };
  for (const b of within(root, '[data-hswear]'))
    b.onclick = () => {
      const hero = b.dataset.hshero as HeroId;
      const id = (b.dataset.hswear || null) as HeroSkinId | null;
      if (!h.army.act({ t: 'heroskins.wear', hero, id })) return;
      picked[hero] = id ?? '';
      h.sfx('done');
      reopen();
    };
  for (const b of within(root, '[data-hsrec]'))
    b.onclick = () => {
      h.sfx('ui');
      h.openHeroes(b.dataset.hsrec, 'rec');
    };
}

/** Buy, equip, pick and recruit-first buttons of either block. */
export function wireOutfits(h: ScreenHost, reopen: () => void): void {
  for (const id of ['hOut', 'shOfList']) {
    const el = h.modal.$(id);
    if (el) wireIn(h, el, reopen);
  }
}
