/** App-level strings (M8): number and duration formats, and the language setting. */
export const enApp = {
  // formats used by the client's fmtN / fmtT
  'fmt.thousands': '{n}K',
  'fmt.millions': '{n}M',
  'fmt.hm': '{h}h {m}m',
  // speed-up items and rewards: "5m", "1h"
  'fmt.minutes': '{n}m',
  'fmt.hours': '{n}h',

  // Settings → Language
  'settings.lang': 'Language',
  'settings.lang.en': 'English',
  'settings.lang.id': 'Bahasa Indonesia',
  'settings.lang.changed': 'Language changed — reloading…',

  // Settings → Graphics (M8)
  'settings.gfx': 'Graphics',
  'settings.gfx.note': 'Low shows less detail and snow: runs smoother on older phones.',
  'settings.gfx.auto': 'Auto',
  'settings.gfx.autoIs': 'Auto ({tier})',
  'settings.gfx.high': 'High',
  'settings.gfx.low': 'Low',
  'settings.gfx.changed': 'Graphics changed — reloading…',

  // Settings → HUD size (the town zoom itself is a pinch, the wheel or + / −)
  'settings.ui': 'HUD size',
  'settings.ui.note':
    'Make the buttons, panels and top bar smaller or bigger. To zoom the town, pinch with two fingers, scroll the mouse wheel or tap + / −.',
  'settings.ui.xs': 'Tiny',
  'settings.ui.s': 'Small',
  'settings.ui.m': 'Normal',
  'settings.ui.l': 'Big',

  // survivor traits (GAME_DATA.survivors.traits; the save keeps the English trait id)
  'city.surv.trait.Hardy': 'Tough',
  'city.surv.trait.Hardy.desc': 'Rarely gets sick',
  'city.surv.trait.Swift': 'Fast',
  'city.surv.trait.Swift.desc': 'Walks 25% faster',
  'city.surv.trait.Strong': 'Strong',
  'city.surv.trait.Strong.desc': 'Carries 4 instead of 3',
  'city.surv.trait.Frugal': 'Saver',
  'city.surv.trait.Frugal.desc': 'Eats half as much',
  'city.surv.trait.Cheerful': 'Happy',
  'city.surv.trait.Cheerful.desc': '+2 Hope for the whole city',
} as const;
