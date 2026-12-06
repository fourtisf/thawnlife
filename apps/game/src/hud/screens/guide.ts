/**
 * "How it works" cards at the top of a screen: numbered steps, some with a GO that leads there.
 * A card stays open until the player taps GOT IT (remembered on this device); after that it folds
 * into a small "? How it works" bar that opens it again.
 */
import { t } from '@thawline/content';
import { browserStore, type KeyValueStore } from '../../net/storage';
import { esc } from '../format';
import type { Modal } from '../modal';

export interface GuideStep {
  /** Icon markup (an `ic` / `icI` canvas or an emoji). */
  ic: string;
  /** The step, plain text (escaped here). */
  text: string;
  /** Key of the action its GO runs (see `wireGuide`); no GO without one. */
  go?: string;
  /** Already done: the step shows a tick. */
  done?: boolean;
}

const KEY = 'thawline.guide.';
/** Cards opened again from their bar in this session. */
const opened = new Set<string>();

export const guideSeen = (id: string, store: KeyValueStore = browserStore): boolean =>
  store.get(KEY + id) === '1';

/** The card (or its folded bar) for screen `id`. */
export function guideCard(
  id: string,
  title: string,
  steps: readonly GuideStep[],
  store: KeyValueStore = browserStore,
): string {
  if (guideSeen(id, store) && !opened.has(id))
    return `<button class="gd-bar" data-gd-open="${esc(id)}"><span class="gd-q">?</span>${esc(title)}<span class="gd-more">›</span></button>`;
  const rows = steps
    .map(
      (s, i) =>
        `<li class="${s.done ? 'done' : ''}"><span class="gd-n">${s.done ? '✓' : i + 1}</span><span class="gd-ic">${s.ic}</span><span class="gd-t">${esc(s.text)}</span>${s.go && !s.done ? `<button class="gd-go" data-gd-go="${esc(s.go)}">${esc(t('hud.go'))}</button>` : ''}</li>`,
    )
    .join('');
  return `<div class="gd" data-gd="${esc(id)}"><div class="gd-h"><span class="gd-q">?</span><b>${esc(title)}</b></div><ol>${rows}</ol><button class="gd-ok" data-gd-ok="${esc(id)}">${esc(t('guide.ok'))}</button></div>`;
}

/** Wire a card drawn by `guideCard`: GOT IT folds it, the bar opens it, GO runs `go[key]`. */
export function wireGuide(
  modal: Modal,
  go: Record<string, () => void>,
  redraw: () => void,
  store: KeyValueStore = browserStore,
): void {
  for (const b of modal.all('[data-gd-ok]'))
    b.onclick = () => {
      const id = b.dataset.gdOk ?? '';
      store.set(KEY + id, '1');
      opened.delete(id);
      redraw();
    };
  for (const b of modal.all('[data-gd-open]'))
    b.onclick = () => {
      opened.add(b.dataset.gdOpen ?? '');
      redraw();
    };
  for (const b of modal.all('[data-gd-go]')) b.onclick = () => go[b.dataset.gdGo ?? '']?.();
}
