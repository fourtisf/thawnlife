/**
 * The Daily screen (M9; prototype `openTasks` and `openDaily`), behind the DAILY button:
 * - DAILY TASKS: today's activity with its five chests and the eleven tasks;
 * - WEEKLY: the week's activity and its four chests;
 * - SIGN-IN: Seven Nights of Fire, one reward a UTC day, the hero on day 7.
 * Online every claim waits for the server (`/tasks/claim`, `/tasks/chest`, `/signin/claim`) and
 * the city adopts its answer; local play claims on the same shared rules.
 */
import { GAME_DATA, dataText, t } from '@thawline/content';
import { canSignin, type DailyBody, type SigninBody } from '@thawline/shared';
import { esc, fmtT } from '../format';
import { activityView, signinView, taskViews, type ActivityView, type SignDayView } from '../daily-model';
import { lootHtml, tk } from '../world-model';
import type { ScreenHost } from './host';

export type DailyTab = 'day' | 'week' | 'sign';

const ui = { tab: 'day' as DailyTab };

const CHEST_SVG =
  '<svg viewBox="0 0 24 24"><path d="M3 10h18v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" fill="currentColor" opacity=".9"/><path d="M3 10l2-5h14l2 5" fill="currentColor" opacity=".65"/><rect x="10.5" y="9" width="3" height="5" rx="1" fill="#0b1a28"/></svg>';

function chestBar(a: ActivityView, key: 'day' | 'week'): string {
  const chests = a.chests
    .map(
      (c) =>
        `<button class="achest ${c.state === 'locked' ? '' : c.state}" style="left:${c.pct}%" data-ch="${key}:${c.i}" aria-label="${esc(String(c.points))}">${CHEST_SVG}<span>${c.points}</span></button>`,
    )
    .join('');
  return `<div class="actv"><div class="actv-bar"><i style="width:${a.pct}%"></i></div>${chests}</div>`;
}

const resetsIn = (b: { resetsAt: number }, now: number): string => fmtT((b.resetsAt - now) / 1000);

/** Where GO takes each task (tasks done out in the city say what to do instead). */
const GO: Record<string, (h: ScreenHost) => void> = {
  train: (h) => h.openCamp(),
  beast: (h) => h.openMap(),
  gath: (h) => h.openMap(),
  fish: (h) => h.openFishing(),
  build: (h) => h.openBuildMenu(),
  hero: (h) => h.openHeroes(),
  help: (h) => h.openAlliance(),
};

/** What to do for a task, in a few words (`daily.hint.<id>`). */
export const hintOf = (id: string): string => tk(`daily.hint.${id}`);

/** GO for a daily task: open its screen, or (for tasks done out in the city) say what to do. */
export function goDailyTask(h: ScreenHost, id: string): void {
  const go = GO[id];
  if (go) go(h);
  else h.toast(esc(hintOf(id)), 'ember');
}

/** The three steps: do tasks, claim their points, open the chests. */
const howHtml = (): string =>
  `<ol class="tk-how">${[1, 2, 3].map((n) => `<li><b>${n}</b>${esc(t(`daily.how.${n}` as 'daily.how.1'))}</li>`).join('')}</ol>`;

/** Each chest's reward under the bar: what the points are for. */
function chestRewards(a: ActivityView, key: 'day' | 'week'): string {
  const cells = a.chests
    .map(
      (c) =>
        `<button class="tk-chest ${c.state}" data-ch="${key}:${c.i}"><span class="tk-chest-p">${CHEST_SVG}${c.points}</span><span class="items">${lootHtml(c.reward)}</span></button>`,
    )
    .join('');
  return `<div class="m-kicker" style="margin-top:14px">${esc(t('daily.rewards'))}</div><div class="tk-chests">${cells}</div>`;
}

function dayBody(v: DailyBody, now: number): string {
  const a = activityView(v, 'day');
  const tasks = taskViews(v)
    .map((x) => {
      const right =
        x.state === 'done'
          ? `<span class="pill2 good">${esc(t('daily.done'))}</span>`
          : x.state === 'ready'
            ? `<button class="btn ember sm" data-tk="${esc(x.id)}">${esc(t('daily.claim'))}</button>`
            : `<button class="btn ice sm" data-go="${esc(x.id)}">${esc(t('daily.go'))}</button>`;
      const hint = x.state === 'todo' ? `<span class="tk-hint">${esc(hintOf(x.id))}</span>` : '';
      return `<div class="li tk ${x.state}"><span class="tk-p">+${x.points}</span><div class="grow"><h4>${esc(x.name)}</h4><div class="tbar" style="margin:6px 0 2px"><i style="width:${x.pct}%"></i></div><p><b>${esc(x.prog)}</b>${hint}</p></div>${right}</div>`;
    })
    .join('');
  return `${howHtml()}<div class="tk-top"><div><div class="m-kicker">${esc(t('daily.today'))}</div><b class="tk-pts">${a.points}</b><span class="tk-sub" id="dyReset">${esc(t('daily.todaySub', { max: a.max, time: resetsIn(v, now) }))}</span></div></div>${chestBar(a, 'day')}
    <div class="list" style="margin-top:16px">${tasks}</div>${chestRewards(a, 'day')}`;
}

function weekBody(v: DailyBody): string {
  const a = activityView(v, 'week');
  const rewards = a.chests
    .map(
      (c) =>
        `<div class="wkr ${c.state === 'got' ? 'got' : ''}"><b>${c.points}</b><div class="items" style="margin:6px 0 0;justify-content:center">${lootHtml(c.reward)}</div></div>`,
    )
    .join('');
  return `<div class="tk-top"><div><div class="m-kicker">${esc(t('daily.week'))}</div><b class="tk-pts">${a.points}</b><span class="tk-sub">${esc(t('daily.weekSub', { max: a.max }))}</span></div></div>${chestBar(a, 'week')}
    <div class="items" style="justify-content:center;margin-top:18px">${rewards}</div>`;
}

const dayCell = (d: SignDayView): string => {
  const icon = d.icon.kind === 'hero' ? `data-hero="${esc(d.icon.v)}"` : `data-ic="${esc(d.icon.v)}"`;
  return `<div class="day ${d.state === 'later' ? '' : d.state}"><div class="dn">${esc(t('signin.day', { n: d.day }))}</div><div class="di"><canvas ${icon} width="68" height="68"></canvas></div><div class="dv">${esc(d.label)}</div></div>`;
};

function signBody(b: SigninBody, h: ScreenHost, busy: boolean): string {
  const v = signinView(b);
  const last = v.hero
    ? `<div class="day d7 ${v.last.state === 'later' ? '' : v.last.state}"><div class="port"><canvas data-hero="${esc(v.hero)}" width="132" height="132"></canvas></div><div><span class="rar SSR">${esc(t('signin.hero'))}</span><div style="font:900 19px Cinzel,Georgia,serif">${esc(heroName(v.hero))}</div><div style="color:var(--muted);font:500 12.5px Inter,system-ui,sans-serif">${esc(heroDesc(v.hero))}</div></div></div>`
    : dayCell(v.last);
  const next =
    !b.canClaim && b.day < b.rewards.length
      ? `<div class="note" id="siNext">${esc(t('signin.next', { time: resetsIn(b, h.city.now()) }))}</div>`
      : '';
  return `<div class="m-kicker" style="margin-top:4px">${esc(t('signin.kicker'))}</div><h3 class="si-title">${esc(t('signin.title'))}</h3><p class="sub">${esc(t('signin.sub'))}</p>
    <div class="daily">${v.days.map(dayCell).join('')}${last}</div>
    <div class="center"><button class="btn ember" id="claimDaily" ${v.canClaim && !busy ? '' : 'disabled'}>${esc(v.button)}</button></div>${next}
    <div class="note">${esc(t('signin.vip'))}</div>`;
}

const heroName = (id: string): string =>
  (GAME_DATA.heroes as Record<string, { name: string } | undefined>)[id]?.name ?? id;
const heroDesc = (id: string): string => dataText.heroDesc(id);

export function openDaily(h: ScreenHost, tab?: DailyTab): void {
  if (tab) ui.tab = tab;
  let daily: DailyBody | null = null;
  let sign: SigninBody | null = null;
  let busy = false;

  const tabs = (): string => {
    const ready = sign ? sign.canClaim : canSignin(h.city.signin, h.city.now());
    const signLabel = ready ? t('daily.tab.signReady') : t('daily.tab.sign');
    return (['day', 'week', 'sign'] as const)
      .map(
        (k) =>
          `<button class="tab ${ui.tab === k ? 'on' : ''}" data-dt="${k}">${esc(k === 'sign' ? signLabel : t(k === 'day' ? 'daily.tab.day' : 'daily.tab.week'))}</button>`,
      )
      .join('');
  };

  const draw = (): string => {
    const now = h.city.now();
    const body =
      ui.tab === 'sign'
        ? sign
          ? signBody(sign, h, busy)
          : `<div class="note">${esc(t('live.loading'))}</div>`
        : daily
          ? ui.tab === 'day'
            ? dayBody(daily, now)
            : weekBody(daily)
          : `<div class="note">${esc(t('live.loading'))}</div>`;
    return `<div id="dailyScreen"><div class="m-kicker">${esc(t('daily.kicker'))}</div><h2>${esc(t('daily.title'))}</h2><div class="tabs">${tabs()}</div>${body}</div>`;
  };

  // the reset countdowns tick in place
  const tick = () => {
    const now = h.city.now();
    const r = h.modal.$('dyReset');
    if (r && daily) {
      const s = t('daily.todaySub', { max: activityView(daily, 'day').max, time: resetsIn(daily, now) });
      if (r.textContent !== s) r.textContent = s;
      if (now >= daily.resetsAt) void load();
    }
    const n = h.modal.$('siNext');
    if (n && sign) {
      const s = t('signin.next', { time: resetsIn(sign, now) });
      if (n.textContent !== s) n.textContent = s;
      if (now >= sign.resetsAt) void load();
    }
  };

  const show = () => {
    if (!h.modal.$('dailyScreen')) return;
    h.modal.reopen(open);
  };

  const open = () => {
    h.modal.open(draw(), null, tick);
    for (const b of h.modal.all('[data-dt]'))
      b.onclick = () => {
        ui.tab = b.dataset.dt as DailyTab;
        h.sfx('ui');
        show();
      };
    for (const b of h.modal.all('[data-tk]'))
      b.onclick = () => {
        if (busy) return;
        busy = true;
        b.setAttribute('disabled', '');
        void h.shop.claimTask(b.dataset.tk!).then((r) => {
          busy = false;
          if (r) {
            daily = r.daily;
            h.sfx('coin');
            h.toast(esc(t('daily.points', { n: r.points })), 'ember');
          }
          show();
        });
      };
    for (const b of h.modal.all('[data-go]'))
      b.onclick = () => {
        const id = b.dataset.go ?? '';
        h.sfx('ui');
        h.modal.close();
        goDailyTask(h, id);
      };
    for (const b of h.modal.all('[data-ch]'))
      b.onclick = () => {
        if (busy || !daily) return;
        const [kind, si] = b.dataset.ch!.split(':') as ['day' | 'week', string];
        const c = activityView(daily, kind).chests[Number(si)];
        if (!c) return;
        if (c.state !== 'ready') {
          h.toast(esc(c.state === 'got' ? t('daily.chestGot') : t('daily.chestNeed', { n: c.points })), '');
          return;
        }
        busy = true;
        void h.shop.claimChest(kind, c.i).then((r) => {
          busy = false;
          if (r) {
            daily = r.daily;
            h.fly.reward(r.reward, b);
            h.sfx('win');
            h.toast(`${esc(t('daily.chestOpened'))} · ${lootHtml(r.reward)}`, 'ember');
            h.save();
          }
          show();
        });
      };
    const cl = h.modal.$('claimDaily');
    if (cl)
      cl.onclick = () => {
        if (busy || !sign?.canClaim) return;
        busy = true;
        cl.setAttribute('disabled', '');
        void h.shop.claimSignin().then(async (r) => {
          if (r) {
            h.fly.reward(r.reward, cl);
            h.sfx('quest');
            h.toast(esc(t('signin.claimed', { n: r.day })), 'ember');
            h.save();
          }
          sign = (await h.shop.signin()) ?? sign;
          busy = false;
          show();
        });
      };
  };

  const load = async () => {
    const [d, s] = await Promise.all([h.shop.daily(), h.shop.signin()]);
    daily = d ?? daily;
    sign = s ?? sign;
    show();
  };

  h.track('screen_view', { screen: 'daily' });
  open();
  void load();
}
