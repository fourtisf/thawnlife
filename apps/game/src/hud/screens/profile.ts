/**
 * Chief profile (prototype openProfile): CHIEF (name, level, XP, power breakdown, and the
 * notification settings), GEAR, PETS, SKINS, the frontier STORY and the CODEX (artifacts and fish).
 * Achievements arrive later.
 */
import {
  ARMY,
  GAME_DATA,
  LOCALES,
  PUSH_CATEGORIES,
  dataText,
  getLocale,
  t,
  type Locale,
  type PushCategory,
} from '@thawline/content';
import {
  GEAR_SLOTS,
  PET_IDS,
  SKIN_IDS,
  gearCost,
  gearQuality,
  petFeedCost,
  skinPrice,
  skinRarity,
  wardrobeBonus,
  xpNeed,
  type GearSlotId,
  type PetId,
  type PetSkillResult,
  type SkinId,
} from '@thawline/shared';
import { saveLocale } from '../../core/locale';
import { QUALITY_PREFS, saveQualityPref, type QualityPref } from '../../render/quality';
import { UI_SIZES, applyUiSize, isUiSize, loadUiSize, saveUiSize } from '../../core/view-scale';
import { browserStore } from '../../net/storage';
import { gearIcon } from '../../render/painters';
import { powerParts } from '../army-model';
import { esc, fmtDec, fmtN, fmtT, ic, icI, itemsHtml } from '../format';
import { powerBreakdown } from '../model';
import { accountCard, accountRow, openAccount, wireAccountCard } from './account';
import { achievementViews } from '../daily-model';
import { lootHtml } from '../world-model';
import type { ScreenHost } from './host';
import { codexTab, storyTab, wireStoryTab } from './story';

export type ProfileTab = 'me' | 'gear' | 'pets' | 'skins' | 'story' | 'codex' | 'ach';
const TABS: readonly ProfileTab[] = ['me', 'gear', 'pets', 'skins', 'story', 'codex', 'ach'];
const TAB_KEY = {
  me: 'army.profile.tabChief',
  gear: 'army.profile.tabGear',
  pets: 'army.profile.tabPets',
  skins: 'army.profile.tabSkins',
  story: 'profile.tab.story',
  codex: 'profile.tab.codex',
  ach: 'profile.tab.ach',
} as const;
const PART_KEY = {
  buildings: 'army.power.buildings',
  troops: 'army.power.troops',
  heroes: 'army.power.heroes',
  gear: 'army.power.gear',
  pets: 'army.power.pets',
  chief: 'army.power.chief',
  land: 'army.power.land',
} as const;
const STAT_KEY = {
  hp: 'army.gear.statHp',
  atk: 'army.gear.statAtk',
  def: 'army.gear.statDef',
  spd: 'army.gear.statSpd',
} as const;

const ui = { tab: 'me' as ProfileTab, gear: 'hood' as GearSlotId };

export const chiefTitle = (name: string): string => name.trim() || t('army.profile.defaultName');

function meTab(h: ScreenHost): string {
  const c = h.city;
  const A = c.army;
  const need = xpNeed(A.chiefLv);
  const pw = powerBreakdown(c);
  const rename = `<div class="pname"><input id="pfName" maxlength="16" placeholder="${esc(t('army.profile.defaultName'))}" value="${esc(c.chiefName)}" aria-label="${esc(t('army.profile.name'))}"><button class="btn ghost sm" id="pfSave">${esc(t('army.profile.rename'))}</button></div>`;
  const kv = (a: string, b: string) => `<div><span>${esc(a)}</span><b>${esc(b)}</b></div>`;
  return `<div class="prof"><canvas id="pfAv" data-chief="${esc(A.skin)}" width="200" height="200"></canvas><div class="grow"><div class="m-kicker">${esc(t('army.profile.level', { lvl: A.chiefLv }))}</div>${rename}
      <div class="tbar"><i style="width:${Math.min(100, (A.chiefXp / need) * 100)}%"></i></div><p class="wc-sm">${esc(t('army.profile.xp', { xp: fmtN(A.chiefXp), need: fmtN(need) }))}</p></div></div>
      ${accountCard(h)}
      <div class="kv">${kv(t('army.profile.totalPower'), fmtN(pw.total))}${kv(t('army.profile.alloy'), fmtN(c.alloy))}${kv(t('army.profile.petFood'), fmtN(c.petFood))}${kv(t('army.profile.heroes'), String(Object.values(A.heroes).filter((x) => x && x.stars > 0).length))}</div>
      <div class="sec">${esc(t('army.profile.breakdown'))}</div><div class="pbars">${powerParts(pw)
        .map(
          (p) =>
            `<div class="pb"><span>${esc(t(PART_KEY[p.key]))}</span><div class="tbar"><i style="width:${p.pct}%"></i></div><b>${fmtN(p.v)}</b></div>`,
        )
        .join('')}</div>
      <div class="row" style="justify-content:flex-start;margin-top:12px"><button class="btn ghost sm" id="pfRank">${esc(t('rank.btn'))}</button></div>
      ${settingsHtml(h)}`;
}

/**
 * Settings: the language and graphics (M8), the notification switches (M7, sent with the push
 * token), Account (M8) and the credits for the music and sounds.
 */
function settingsHtml(h: ScreenHost): string {
  const p = h.push.prefs();
  const row = (key: PushCategory | 'quiet', on: boolean) => {
    const name = t(`settings.push.${key}`);
    const state = t(on ? 'settings.on' : 'settings.off');
    return `<div class="li"><div class="grow"><h4>${esc(name)}</h4></div><button class="btn ${on ? 'ice' : 'ghost'} sm" data-push="${key}" aria-pressed="${on}" aria-label="${esc(t('settings.toggle', { name, state }))}">${esc(state)}</button></div>`;
  };
  const note = !h.push.available ? t('settings.push.web') : h.push.blocked ? t('settings.push.denied') : null;
  const cur = getLocale();
  const langs = LOCALES.map(
    (l) =>
      `<button class="${l === cur ? 'on' : ''}" data-lang="${l}" aria-pressed="${l === cur}">${esc(t(`settings.lang.${l}`))}</button>`,
  ).join('');
  const lang = `<div class="list" id="pfLang"><div class="li"><div class="grow"><h4>${esc(t('settings.lang'))}</h4></div><div class="seg" role="group" aria-label="${esc(t('settings.lang'))}">${langs}</div></div></div>`;
  // M8: graphics tier; "Auto" names the tier it picked
  const q = h.quality;
  const gfxs = QUALITY_PREFS.map((k) => {
    const label =
      k === 'auto' ? t('settings.gfx.autoIs', { tier: t(`settings.gfx.${q.tier}`) }) : t(`settings.gfx.${k}`);
    return `<button class="${k === q.pref ? 'on' : ''}" data-gfx="${k}" aria-pressed="${k === q.pref}">${esc(label)}</button>`;
  }).join('');
  const gfx = `<div class="list" id="pfGfx"><div class="li"><div class="grow"><h4>${esc(t('settings.gfx'))}</h4><p>${esc(t('settings.gfx.note'))}</p></div><div class="seg" role="group" aria-label="${esc(t('settings.gfx'))}">${gfxs}</div></div></div>`;
  // the HUD's own size (the town zoom is a pinch, the wheel or + / −)
  const curUi = loadUiSize(browserStore);
  const uis = UI_SIZES.map(
    (k) =>
      `<button class="${k === curUi ? 'on' : ''}" data-ui="${k}" aria-pressed="${k === curUi}">${esc(t(`settings.ui.${k}`))}</button>`,
  ).join('');
  const ui = `<div class="list" id="pfUi"><div class="li"><div class="grow"><h4>${esc(t('settings.ui'))}</h4><p>${esc(t('settings.ui.note'))}</p></div><div class="seg" role="group" aria-label="${esc(t('settings.ui'))}">${uis}</div></div></div>`;
  return `<div class="sec">${esc(t('settings.title'))}</div>${lang}${ui}${gfx}<div class="sec">${esc(t('settings.push'))}</div><div class="list" id="pfPush">${PUSH_CATEGORIES.map((k) => row(k, !p.off.includes(k))).join('')}${row('quiet', p.quiet)}</div>${note ? `<div class="note">${esc(note)}</div>` : ''}${accountRow()}<div class="sec">${esc(t('settings.credits'))}</div><div class="note" id="pfCredits">${esc(t('settings.credits.audio'))}</div>`;
}

function gearTab(h: ScreenHost): string {
  const c = h.city;
  const A = c.army;
  const Q = GAME_DATA.chief.gearQuality;
  const sel = ui.gear;
  const lv = A.gear[sel];
  const q = Q[gearQuality(lv)]!;
  const cost = gearCost(lv);
  const G = GAME_DATA.chief.gear[sel]!;
  const mult = G.stat === 'spd' ? ARMY.gear.spdMult : 1;
  const stat = (L: number) => fmtDec(L * ARMY.gear.statPerLevel * mult, 1);
  const slots = GEAR_SLOTS.map((k) => {
    const L = A.gear[k];
    const col = L ? Q[gearQuality(L)]!.c : '#56697a';
    return `<button class="gslot ${k === sel ? 'sel' : ''} ${L ? '' : 'empty'}" data-gs="${k}" style="--qc:${col}">${gearIcon(k, col, 34)}<b>${esc(dataText.gearName(k))}</b><small>${esc(L ? t('army.gear.lvQuality', { lvl: L, q: dataText.gearQuality(gearQuality(L)) }) : t('army.gear.notForged'))}</small></button>`;
  }).join('');
  const label = !lv
    ? 'army.gear.forge'
    : lv % ARMY.gear.qualityEvery === 0
      ? 'army.gear.ascend'
      : 'army.gear.upgrade';
  const costs = cost
    ? `<div class="costs"><span class="cost ${c.alloy >= cost.a ? '' : 'no'}">${ic('alloy')} ${fmtN(cost.a)}</span><span class="cost ${c.coal >= cost.c ? '' : 'no'}">${ic('coal')} ${fmtN(cost.c)}</span>${cost.g ? `<span class="cost ${c.gems >= cost.g ? '' : 'no'}">${ic('gem')} ${cost.g}</span>` : ''}</div><button class="btn ember sm" id="gUp">${esc(t(label))}</button>`
    : `<p class="wc-sm">${esc(t('army.gear.max'))}</p>`;
  const next = cost ? ` → +${stat(lv + 1)}%` : '';
  return `<p class="sub">${esc(t('army.gear.sub'))}</p><div class="gear-grid">${slots}</div>
      <div class="gdet" style="--qc:${q.c}">${gearIcon(sel, lv ? q.c : '#9ab3c7', 46)}<div class="grow"><h4>${esc(dataText.gearName(sel))}${lv ? ' · ' + esc(t('city.lv', { lvl: lv })) : ''}</h4><p>${esc(t(STAT_KEY[G.stat]))} <b>+${stat(lv)}%</b>${next} · ${esc(t('army.gear.power', { n: lv * ARMY.gear.powPerLevel }))}</p>${costs}</div></div>`;
}

function petsTab(h: ScreenHost): string {
  const c = h.city;
  const A = c.army;
  const now = c.now();
  const cards = PET_IDS.map((id) => {
    const P = GAME_DATA.pets[id];
    const st = A.pets[id];
    const L = st?.lv ?? 0;
    const cd = st ? Math.max(0, st.readyAt - now) : 0;
    const fc = petFeedCost(L);
    const price = ARMY.pets.adoptGems[id];
    const actions = st
      ? `<div class="row"><button class="btn ghost sm" data-feed="${id}" ${L >= ARMY.pets.maxLevel || c.petFood < fc ? 'disabled' : ''}>${esc(t('army.pets.feed'))} · ${fc} ${icI('food')}</button><button class="btn ice sm" data-psk="${id}" ${cd > 0 ? 'disabled' : ''}>${esc(cd > 0 ? fmtT(cd / 1000) : t('army.pets.useSkill'))}</button></div>`
      : `<p class="wc-sm">${esc(dataText.petUnlock(id))}</p>${price ? `<button class="btn ember sm" data-padopt="${id}">${esc(t('army.pets.adopt'))} · ${icI('gem')} ${price}</button>` : ''}`;
    return `<div class="petc ${st ? '' : 'lock'}"><canvas data-pet="${id}" width="160" height="160"></canvas><b>${esc(P.name)}${st ? ' · ' + esc(t('city.lv', { lvl: L })) : ''}</b><small>${esc(dataText.petPassive(id))} +${fmtDec(Math.max(1, L) * P.per, 1)}%</small><div class="psk"><b>${esc(dataText.petSkill(id))}</b> — ${esc(dataText.petSkillDesc(id))}</div>${actions}</div>`;
  }).join('');
  return `<p class="sub">${esc(t('army.pets.sub', { n: fmtN(c.petFood) }))}</p><div class="pet-grid">${cards}</div>`;
}

/** Outfits (M10): rarity, the bonus worn, the wardrobe bonus of owning it; legendaries in bundles. */
function skinsTab(h: ScreenHost): string {
  const A = h.city.army;
  const pct = (f: number): string => fmtDec(f * 100, 1);
  const cards = SKIN_IDS.map((id) => {
    const own = A.skins.includes(id);
    const on = A.skin === id;
    const rar = skinRarity(id);
    const btn = on
      ? `<span class="pill2 good">${esc(t('army.skins.wearing'))}</span>`
      : own
        ? `<button class="btn ice sm" data-wear="${id}">${esc(t('army.skins.wear'))}</button>`
        : ARMY.skins.giftOnly.includes(id)
          ? `<button class="btn ember sm" data-fb="1">${esc(t('army.skins.firstTopUp'))}</button>`
          : ARMY.skins.bundleOnly.includes(id)
            ? `<button class="btn ember sm" data-skshop="${id}">${esc(t('army.skins.bundle'))}</button>`
            : `<button class="btn ember sm" data-buysk="${id}">${icI('gem')} ${skinPrice(id)}</button>`;
    const ward = ARMY.skins.collection[rar];
    const wardLine = ward
      ? `<small class="sk-ward ${own ? 'own' : ''}">${esc(t('army.skins.wardrobe', { pct: pct(ward) }))}</small>`
      : '';
    return `<div class="skc ${rar} ${on ? 'on' : ''} ${own ? '' : 'lock'}"><span class="sk-rar ${rar}">${esc(t(`army.skins.rarity.${rar}`))}</span><canvas data-skin="${id}" width="160" height="160"></canvas><b>${esc(dataText.skinName(id))}</b><small>${esc(dataText.skinBonus(id))}</small>${wardLine}${btn}</div>`;
  }).join('');
  const owned = SKIN_IDS.filter((id) => A.skins.includes(id)).length;
  const w = wardrobeBonus(A.skins);
  return `<p class="sub">${esc(t('army.skins.sub'))}</p><div class="sk-ward-sum" id="skWard"><b>${esc(t('army.skins.collection', { n: owned, max: SKIN_IDS.length }))}</b><span class="pill2 ${w > 0 ? 'good' : ''}">${esc(t('army.skins.collectionBonus', { pct: pct(w) }))}</span></div><div class="skin-grid">${cards}</div>`;
}

/** Achievements (prototype `openProfile('ach')`): three tiers each, the next tier's reward. */
function achTab(h: ScreenHost): string {
  const rows = h.shop.achievementsNow();
  if (!rows) return `<div class="note">${esc(t('live.loading'))}</div>`;
  const list = achievementViews(rows)
    .map((a) => {
      const stars = Array.from(
        { length: a.tiers },
        (_, i) => `<i class="${i < a.stars ? 'on' : ''}">★</i>`,
      ).join('');
      const right = a.done
        ? `<span class="pill2 good">${esc(t('ach.done'))}</span>`
        : `<button class="btn ${a.ready ? 'ember' : 'ghost'} sm" data-ach="${esc(a.id)}" ${a.ready ? '' : 'disabled'}>${esc(t('ach.claim'))}</button>`;
      const reward = a.reward ? `<div class="items ach-rw">${lootHtml(a.reward)}</div>` : '';
      return `<div class="li ach"><div class="achm ${a.done ? 'done' : ''}">${stars}</div><div class="grow"><h4>${esc(a.name)}</h4><p>${esc(a.line)}</p><div class="tbar" style="margin:6px 0 0"><i style="width:${a.pct}%"></i></div>${reward}</div>${right}</div>`;
    })
    .join('');
  return `<div class="list" id="achList">${list}</div>`;
}

function wireAchTab(h: ScreenHost): void {
  const reopen = () => {
    if (h.modal.$('achList') || h.modal.root.querySelector('[data-pt="ach"].on'))
      h.modal.reopen(() => openProfile(h, 'ach'));
  };
  // online: the claimed tiers come from the server (the values from the synced city)
  if (!h.shop.achievementsNow())
    void h.shop.achievements().then((rows) => {
      if (rows) reopen();
    });
  let busy = false;
  for (const b of h.modal.all('[data-ach]'))
    b.onclick = () => {
      if (busy) return;
      busy = true;
      b.setAttribute('disabled', '');
      void h.shop.claimAchievement(b.dataset.ach!).then((r) => {
        busy = false;
        if (r) {
          h.fly.reward(r.reward, b);
          h.sfx('coin');
          h.save();
        }
        reopen();
      });
    };
}

export function openProfile(h: ScreenHost, tab?: ProfileTab): void {
  const c = h.city;
  ui.tab = tab ?? ui.tab;
  const cur = ui.tab;
  const body =
    cur === 'me'
      ? meTab(h)
      : cur === 'gear'
        ? gearTab(h)
        : cur === 'pets'
          ? petsTab(h)
          : cur === 'story'
            ? storyTab(h)
            : cur === 'codex'
              ? codexTab(h)
              : cur === 'ach'
                ? achTab(h)
                : skinsTab(h);
  const achReady = h.shop.progressDots().ach;
  const tabLabel = (k: ProfileTab): string =>
    k === 'story' && c.world.story.pending.length
      ? t('profile.tab.storyNew')
      : k === 'ach' && achReady > 0
        ? t('profile.tab.achReady', { n: achReady })
        : t(TAB_KEY[k]);
  const tabs = TABS.map(
    (k) => `<button class="tab ${cur === k ? 'on' : ''}" data-pt="${k}">${esc(tabLabel(k))}</button>`,
  ).join('');
  const html = `<div class="m-kicker">${esc(t('army.profile.kicker'))}</div><h2>${esc(chiefTitle(c.chiefName))}</h2><div class="tabs">${tabs}</div>${body}`;
  h.modal.open(html, null, cur === 'pets' ? petCooldownTick(h) : null);
  const reopen = () => h.modal.reopen(() => openProfile(h, cur));
  for (const b of h.modal.all('[data-pt]')) b.onclick = () => openProfile(h, b.dataset.pt as ProfileTab);
  if (cur === 'story') wireStoryTab(h);
  if (cur === 'ach') wireAchTab(h);
  const rk = h.modal.$('pfRank');
  if (rk) rk.onclick = () => h.openRank();
  const ac = h.modal.$('pfAccount');
  if (ac) ac.onclick = () => openAccount(h);
  wireAccountCard(h);
  for (const b of h.modal.all('[data-push]'))
    b.onclick = () => {
      const key = b.dataset.push as PushCategory | 'quiet';
      const p = h.push.prefs();
      const on = key === 'quiet' ? p.quiet : !p.off.includes(key);
      void h.push.set(key, !on);
      h.sfx('ui');
      reopen();
    };
  for (const b of h.modal.all('[data-lang]'))
    b.onclick = () => {
      const l = b.dataset.lang as Locale;
      if (l === getLocale()) return;
      saveLocale(browserStore, l);
      h.track('settings_change', { key: 'locale', value: l });
      h.save();
      h.sfx('ui');
      h.toast(t('settings.lang.changed', undefined, l), 'good');
      setTimeout(() => location.reload(), 900);
    };
  for (const b of h.modal.all('[data-gfx]'))
    b.onclick = () => {
      const g = b.dataset.gfx as QualityPref;
      if (g === h.quality.pref) return;
      saveQualityPref(browserStore, g);
      h.track('settings_change', { key: 'quality', value: g });
      h.save();
      h.sfx('ui');
      h.toast(t('settings.gfx.changed'), 'good');
      setTimeout(() => location.reload(), 900);
    };
  for (const b of h.modal.all('[data-ui]'))
    b.onclick = () => {
      const u = b.dataset.ui;
      if (!isUiSize(u) || u === loadUiSize(browserStore)) return;
      saveUiSize(browserStore, u);
      applyUiSize(u);
      h.track('settings_change', { key: 'ui_size', value: u });
      h.sfx('ui');
      // the top bar re-fits to the new size (Hud.fitTop listens for resize)
      window.dispatchEvent(new Event('resize'));
      reopen();
    };
  for (const b of h.modal.all('[data-fb]')) b.onclick = () => h.openFirstBuy();
  const sv = h.modal.$('pfSave');
  if (sv)
    sv.onclick = () => {
      const inp = h.modal.$('pfName') as HTMLInputElement | null;
      if (!h.army.rename((inp?.value ?? '').trim().slice(0, 16))) return;
      h.toast(t('army.toast.nameSaved'), 'good');
      reopen();
    };
  for (const b of h.modal.all('[data-gs]'))
    b.onclick = () => {
      ui.gear = b.dataset.gs as GearSlotId;
      reopen();
    };
  const gu = h.modal.$('gUp');
  if (gu)
    gu.onclick = () => {
      const k = ui.gear;
      const r = h.army.act<{ lvl: number }>({ t: 'gear.upgrade', slot: k });
      if (!r) return;
      const ascended = r.lvl > 1 && r.lvl % ARMY.gear.qualityEvery === 1;
      h.sfx(ascended ? 'win' : 'done');
      if (ascended)
        h.banner(
          dataText.gearName(k).toUpperCase(),
          t('army.banner.ascended', { q: dataText.gearQuality(gearQuality(r.lvl)) }),
          '',
        );
      reopen();
    };
  for (const b of h.modal.all('[data-feed]'))
    b.onclick = () => {
      if (h.army.act({ t: 'pets.feed', id: b.dataset.feed as PetId })) {
        h.sfx('done');
        reopen();
      }
    };
  for (const b of h.modal.all('[data-psk]'))
    b.onclick = () => {
      const r = h.army.act<PetSkillResult>({ t: 'pets.skill', id: b.dataset.psk as PetId });
      if (!r) return;
      h.sfx('ult');
      if (r.reward) h.toast(t('army.toast.forage', { r: itemsHtml(r.reward) }), 'good');
      else if (r.warcry) h.toast(t('army.toast.warcry'), 'ember');
      else if (r.tailwind) h.toast(t('world.tailwind', { n: r.tailwind }), 'good');
      else h.toast(t('army.toast.tailwind'), 'good');
      reopen();
    };
  for (const b of h.modal.all('[data-padopt]'))
    b.onclick = () => {
      const id = b.dataset.padopt as PetId;
      if (!h.army.act({ t: 'pets.adopt', id })) return;
      h.banner(GAME_DATA.pets[id].name.toUpperCase(), t('army.banner.petSub'), '');
      h.sfx('win');
      reopen();
    };
  for (const b of h.modal.all('[data-wear]'))
    b.onclick = () => {
      if (h.army.act({ t: 'skins.wear', id: b.dataset.wear as SkinId })) {
        h.sfx('done');
        reopen();
      }
    };
  for (const b of h.modal.all('[data-skshop]'))
    b.onclick = () => {
      h.sfx('ui');
      h.openShop('topup', 'gems');
    };
  for (const b of h.modal.all('[data-buysk]'))
    b.onclick = () => {
      const id = b.dataset.buysk as SkinId;
      if (!h.army.act({ t: 'skins.buy', id })) return;
      h.banner(dataText.skinName(id).toUpperCase(), t('army.banner.skinSub'), '');
      h.sfx('win');
      reopen();
    };
}

/** Re-render the pets tab when a skill comes off cooldown. */
function petCooldownTick(h: ScreenHost): () => void {
  const ready = () => PET_IDS.filter((id) => (h.city.army.pets[id]?.readyAt ?? 0) <= h.city.now()).join(',');
  let last = ready();
  return () => {
    const now = ready();
    if (now !== last) {
      last = now;
      h.modal.reopen(() => openProfile(h, 'pets'));
      return;
    }
    for (const b of h.modal.all('[data-psk][disabled]')) {
      const st = h.city.army.pets[b.dataset.psk as PetId];
      if (st) b.textContent = fmtT(Math.max(0, st.readyAt - h.city.now()) / 1000);
    }
  };
}
