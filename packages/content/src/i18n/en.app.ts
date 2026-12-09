/** App-level strings (M8): number and duration formats, and the language setting. */
export const enApp = {
  // formats used by the client's fmtN / fmtT
  'fmt.thousands': '{n}K',
  'fmt.millions': '{n}M',
  'fmt.hm': '{h}h {m}m',
  // long countdowns (the weekly alliance boss): "3d 4h"
  'fmt.dh': '{d}d {h}h',
  // speedup items and rewards: "5m", "1h"
  'fmt.minutes': '{n}m',
  'fmt.hours': '{n}h',

  // Settings → Language
  'settings.lang': 'Language',
  'settings.lang.en': 'English',
  'settings.lang.id': 'Bahasa Indonesia',
  'settings.lang.changed': 'Language changed — reloading…',

  // Settings → Graphics (M8)
  'settings.gfx': 'Graphics',
  'settings.gfx.note': 'Low reduces detail and snow effects for smoother play on older devices.',
  'settings.gfx.auto': 'Auto',
  'settings.gfx.autoIs': 'Auto ({tier})',
  'settings.gfx.high': 'High',
  'settings.gfx.low': 'Low',
  'settings.gfx.changed': 'Graphics changed — reloading…',

  // Settings → HUD size (the town zoom itself is a pinch, the wheel or + / −)
  'settings.ui': 'HUD Size',
  'settings.ui.note':
    'Adjusts the size of buttons, panels and the top bar. To zoom the city, pinch, use the mouse wheel or tap + / −.',
  'settings.ui.xs': 'Tiny',
  'settings.ui.s': 'Small',
  'settings.ui.m': 'Normal',
  'settings.ui.l': 'Large',

  // Settings → Credits (every audio file, its source and license: docs/AUDIO_CREDITS.md)
  'settings.credits': 'Credits',
  'settings.credits.audio':
    'Music: "Snowland Town" and the "Lively Meadow" victory fanfare by Matthew Pablo (matthewpablo.com), CC BY 3.0 (creativecommons.org/licenses/by/3.0), edited for the game. Battle music and jingles by MintoDog; sound effects by Kenney, rubberduck, artisticdude, lentikula, IgnasD, Tsorthan Grove and other OpenGameArt.org artists, CC0. Full list with sources and licenses: AUDIO_CREDITS.md.',

  // survivor traits (GAME_DATA.survivors.traits; the save keeps the English trait id)
  'city.surv.trait.Hardy': 'Hardy',
  'city.surv.trait.Hardy.desc': 'Rarely falls ill',
  'city.surv.trait.Swift': 'Swift',
  'city.surv.trait.Swift.desc': 'Moves 25% faster',
  'city.surv.trait.Strong': 'Strong',
  'city.surv.trait.Strong.desc': 'Carries 4 instead of 3',
  'city.surv.trait.Frugal': 'Frugal',
  'city.surv.trait.Frugal.desc': 'Eats 50% less',
  'city.surv.trait.Cheerful': 'Cheerful',
  'city.surv.trait.Cheerful.desc': '+2 Hope citywide',
} as const;
