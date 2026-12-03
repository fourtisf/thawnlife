/**
 * The frontier story (prototype `openScene`, `storyTab`, `codexTab`, `giveArt`): the chapter scene
 * with its illustration, text and two choices ("You chose…" once decided), the profile STORY and
 * CODEX tabs, and the ARTIFACT FOUND / SET COMPLETE banners.
 */
import { GAME_DATA, WORLD, t } from '@thawline/content';
import { chapterState, type ArtifactGrant, type StoryChoiceResult } from '@thawline/shared';
import { paintScene } from '../../render/map/painters';
import { esc } from '../format';
import {
  artName,
  chapterText,
  chapterTitle,
  choiceDesc,
  choiceTitle,
  codexFish,
  codexSets,
  flyPart,
  setBonus,
  setName,
  storyRows,
} from '../world-model';
import type { ScreenHost } from './host';

const ASVG: Record<string, string> = {
  light: '<path d="M9 21h6M10 18h4l1-8H9z"/><path d="M8 10h8M12 3v3M7 6l2 2M17 6l-2 2"/>',
  mine: '<path d="M4 20l9-9"/><path d="M10 6c3-2 7-1 9 2-3-1-6-1-8 1"/>',
  fauna: '<path d="M7 3c0 7 2 12 5 18 3-6 5-11 5-18-2 3-3 4-5 4S9 6 7 3z"/>',
  star: '<path d="M12 3l2.4 5.6 6 .5-4.6 4 1.4 6L12 16l-5.2 3.1 1.4-6-4.6-4 6-.5z"/>',
};

/** Artifact set icon (prototype `aIcon`). */
export const artIcon = (set: string, col: string, own: boolean, sz = 30): string =>
  `<svg viewBox="0 0 24 24" width="${sz}" height="${sz}" fill="none" stroke="${own ? esc(col) : '#4b5f72'}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ASVG[set] ?? ''}</svg>`;

/** Banners for a new artifact (and its set), or the duplicate toast (prototype `giveArt`). */
export function announceArtifact(h: ScreenHost, a: ArtifactGrant | null | undefined): void {
  if (!a) return;
  if (a.dup) {
    h.toast(t('art.dup', { item: artName(a.id), n: WORLD.artifacts.dupTokens }), 'good');
    return;
  }
  h.banner(t('art.found'), t('art.foundSub', { item: artName(a.id), set: setName(a.set) }), '');
  h.sfx('win');
  if (a.setDone)
    setTimeout(
      () =>
        h.banner(t('art.setDone'), t('art.setDoneSub', { set: setName(a.set), bonus: setBonus(a.set) }), ''),
      2600,
    );
}

/** Paint scene canvases (`data-scene-ic`) inside an element. */
export function paintScenes(el: ParentNode): void {
  el.querySelectorAll<HTMLCanvasElement>('canvas[data-scene-ic]').forEach((c) =>
    paintScene(c, Number(c.dataset.sceneIc)),
  );
}

/** Prototype `openScene`: read a chapter and, once found, choose. */
export function openScene(h: ScreenHost, ch: number): void {
  const c = h.city;
  const D = c.world;
  const st = chapterState(D, ch, c.furnace.lvl);
  const chosen = D.story.choice[ch];
  const paras = chapterText(ch)
    .map((p) => `<p class="story">${esc(p)}</p>`)
    .join('');
  const pick =
    st === 'done' && chosen != null
      ? `<div class="wc-tip">${esc(t('story.chose', { t: choiceTitle(ch, chosen), d: choiceDesc(ch, chosen) }))}</div>`
      : st === 'ready'
        ? `<div class="sec">${esc(t('story.what'))}</div><div class="choices">${[0, 1]
            .map(
              (k) =>
                `<button class="choice" data-ch="${k}"><b>${esc(choiceTitle(ch, k))}</b><span>${esc(choiceDesc(ch, k))}</span></button>`,
            )
            .join('')}</div>`
        : '';
  const html = `<canvas id="scC" class="scene" width="900" height="380"></canvas><div class="m-kicker" style="margin-top:12px">${esc(t('story.chapterOf', { n: ch + 1, total: GAME_DATA.story.length }))}</div><h2>${esc(chapterTitle(ch))}</h2>${paras}${pick}`;
  h.modal.open(html);
  const cv = h.modal.$('scC') as HTMLCanvasElement | null;
  if (cv) paintScene(cv, ch);
  let busy = false;
  for (const b of h.modal.all('[data-ch]'))
    b.onclick = () => {
      if (busy) return;
      busy = true;
      const k = Number(b.dataset.ch);
      void h.world.choose(ch, k).then((r: StoryChoiceResult | null) => {
        busy = false;
        if (!r) return;
        h.sfx('win');
        h.fly.reward(flyPart(r.reward), b);
        announceArtifact(h, r.art);
        h.save();
        h.modal.reopen(() => openScene(h, ch));
      });
    };
}

/** Profile → STORY (prototype `storyTab`). */
export function storyTab(h: ScreenHost): string {
  const c = h.city;
  const rows = storyRows(c.world, c.furnace.lvl)
    .map(
      (r) =>
        `<div class="li"><canvas class="lic" data-scene-ic="${r.ch}" width="80" height="80"></canvas><div class="grow"><h4>${esc(r.title)}</h4><p>${esc(r.status)}</p></div>${
          r.btn
            ? r.btn.act === 'read'
              ? `<button class="btn ${r.btn.cls} sm" data-scene="${r.ch}">${esc(r.btn.label)}</button>`
              : `<button class="btn ${r.btn.cls} sm" data-gomap="1">${esc(r.btn.label)}</button>`
            : ''
        }</div>`,
    )
    .join('');
  return `<p class="sub">${esc(t('story.intro'))}</p><div class="list">${rows}</div>`;
}

/** Profile → CODEX (prototype `codexTab`). */
export function codexTab(h: ScreenHost): string {
  const D = h.city.world;
  const sets = codexSets(D.arts)
    .map(
      (s) =>
        `<div class="aset ${s.done ? 'done' : ''}" style="--ac:${esc(s.col)}"><div class="as-h"><b>${esc(s.name)}</b><small>${s.done ? '✓ ' : ''}${esc(s.bonus)}</small></div><div class="as-i">${s.items
          .map(
            (i) =>
              `<div class="ai ${i.own ? 'own' : ''}">${artIcon(s.id, s.col, i.own, 28)}<span>${esc(i.own ? i.name : t('codex.unknown'))}</span></div>`,
          )
          .join('')}</div></div>`,
    )
    .join('');
  const fish = codexFish(D.fish)
    .map(
      (f) =>
        `<div class="fc ${f.n ? '' : 'no'}" style="--fc:${esc(f.col)}"><b>${esc(f.name)}</b><small>${esc(f.rarity)}</small><span>×${f.n}</span></div>`,
    )
    .join('');
  return `<div class="sec" style="margin-top:6px">${esc(t('codex.artifacts'))}</div><div class="arts">${sets}</div><div class="sec">${esc(t('codex.fish'))}</div><div class="fishc">${fish}</div>`;
}

/** Wire the STORY tab's buttons (prototype `wireProfile7`). */
export function wireStoryTab(h: ScreenHost): void {
  paintScenes(h.modal.root);
  for (const b of h.modal.all('[data-scene]')) b.onclick = () => h.openScene(Number(b.dataset.scene));
  for (const b of h.modal.all('[data-gomap]'))
    b.onclick = () => {
      h.modal.close();
      h.openMap();
    };
}
