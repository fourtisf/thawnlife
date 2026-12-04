/** Boot overlay for online mode: "Connecting…", then a retry button if the server is unreachable. */
import { t } from '@thawline/content';

export async function connectWithRetry(
  root: HTMLElement,
  attempt: () => Promise<void>,
  /** Called when the retry button shows (the native splash must not hide it). */
  onFail: () => void = () => undefined,
): Promise<void> {
  const el = document.createElement('div');
  el.id = 'connect';
  el.innerHTML = `<div class="connect-card"><div class="connect-msg"></div><button class="btn ember hide" type="button"></button></div>`;
  root.appendChild(el);
  const msg = el.querySelector<HTMLElement>('.connect-msg')!;
  const btn = el.querySelector<HTMLButtonElement>('button')!;
  btn.textContent = t('net.retry');
  try {
    for (;;) {
      msg.textContent = t('net.connecting');
      btn.classList.add('hide');
      try {
        await attempt();
        return;
      } catch (e) {
        console.warn('connect failed', e);
        msg.textContent = t('net.connectFailed');
        btn.classList.remove('hide');
        onFail();
        await new Promise<void>((ok) => btn.addEventListener('click', () => ok(), { once: true }));
      }
    }
  } finally {
    el.remove();
  }
}
