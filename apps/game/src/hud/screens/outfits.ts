/**
 * Hero Outfits (M10): a second costume for each hero, bought with gems. The hero card shows the
 * classic clothes next to the outfit (buy, equip, back to classic); the shop's skin section lists
 * all seven. A worn outfit changes the hero's portrait everywhere and their figure in battle, and
 * adds its Hero Power bonus.
 */
import { GAME_DATA, dataText, t } from '@thawline/content';
import { HERO_SKIN_IDS, heroSkinDef, heroSkinsOf, type HeroId, type HeroSkinId } from '@thawline/shared';
import { esc, fmtN, icI } from '../format';
import type { ScreenHost } from './host';
import { showOutfitReveal } from './outfit-reveal';

const pct = (id: HeroSkinId): number => Math.round(heroSkinDef(id).pow * 100);

/** The action under one outfit card: buy, recruit first, equip or the equipped pill. */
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

function card(h: ScreenHost, hero: HeroId, id: HeroSkinId | null, sub: string): string {
  const A = h.city.army;
  const on = (A.heroLook[hero] ?? null) === id;
  const own = id === null || A.heroSkins.includes(id);
  const aura = id ? heroSkinDef(id).kit.col : GAME_DATA.heroes[hero].col;
  const name = id ? dataText.heroSkinName(id) : t('army.outfit.classic');
  return `<div class="hoc ${on ? 'on' : ''} ${own ? 'own' : ''}" style="--aura:${esc(aura)}"><canvas data-hero="${hero}" data-hskin="${id ?? ''}" width="160" height="160"></canvas><b>${esc(name)}</b><small>${esc(sub)}</small>${outfitBtn(h, hero, id)}</div>`;
}

/** The OUTFITS block on an owned hero's card. */
export function heroOutfitsHtml(h: ScreenHost, hero: HeroId): string {
  const ids = heroSkinsOf(hero);
  if (!ids.length) return '';
  const cards = [
    card(h, hero, null, GAME_DATA.heroes[hero].name),
    ...ids.map((id) => card(h, hero, id, t('army.outfit.pow', { pct: pct(id) }))),
  ].join('');
  return `<div class="hout" id="hOut"><div class="hout-h"><b>${esc(t('army.outfit.title'))}</b><small>${esc(t('army.outfit.sub', { pct: pct(ids[0]!) }))}</small></div><div class="hout-row">${cards}</div></div>`;
}

/** The HERO OUTFITS block in the shop's skin section. */
export function shopOutfitsHtml(h: ScreenHost): string {
  const cards = HERO_SKIN_IDS.map((id) => {
    const hero = heroSkinDef(id).hero;
    return card(h, hero, id, `${GAME_DATA.heroes[hero].name} · ${t('army.outfit.pow', { pct: pct(id) })}`);
  }).join('');
  return `<div class="m-kicker" style="margin-top:16px">${esc(t('shop.outfits.kicker'))}</div><p class="sub">${esc(t('shop.outfits.sub'))}</p><div class="hout-row shop" id="shOutfits">${cards}</div>`;
}

/** Buy, equip and recruit-first buttons of either block. */
export function wireOutfits(h: ScreenHost, reopen: () => void): void {
  for (const b of h.modal.all('[data-hsbuy]'))
    b.onclick = () => {
      const id = b.dataset.hsbuy as HeroSkinId;
      if (!h.army.act({ t: 'heroskins.buy', id })) return;
      reopen();
      // the change plays above the screen, which already shows the outfit underneath
      showOutfitReveal(h, id);
    };
  for (const b of h.modal.all('[data-hswear]'))
    b.onclick = () => {
      const hero = b.dataset.hshero as HeroId;
      const id = (b.dataset.hswear || null) as HeroSkinId | null;
      if (!h.army.act({ t: 'heroskins.wear', hero, id })) return;
      h.sfx('done');
      reopen();
    };
  for (const b of h.modal.all('[data-hsrec]'))
    b.onclick = () => {
      h.sfx('ui');
      h.openHeroes(b.dataset.hsrec, 'rec');
    };
}
