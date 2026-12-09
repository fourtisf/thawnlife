import type { enApp } from './en.app';

/** App-level strings, Indonesian (see GLOSSARY.id.md). */
export const idApp: { [K in keyof typeof enApp]: string } = {
  'fmt.thousands': '{n}rb',
  'fmt.millions': '{n}jt',
  'fmt.hm': '{h}j {m}m',
  'fmt.dh': '{d}h {h}j',
  'fmt.minutes': '{n}m',
  'fmt.hours': '{n}j',

  'settings.lang': 'Bahasa',
  'settings.lang.en': 'English',
  'settings.lang.id': 'Bahasa Indonesia',
  'settings.lang.changed': 'Bahasa diganti — memuat ulang…',

  'settings.gfx': 'Grafis',
  'settings.gfx.note': 'Rendah mengurangi detail dan efek salju agar lebih lancar di perangkat lama.',
  'settings.gfx.auto': 'Otomatis',
  'settings.gfx.autoIs': 'Otomatis ({tier})',
  'settings.gfx.high': 'Tinggi',
  'settings.gfx.low': 'Rendah',
  'settings.gfx.changed': 'Grafis diganti — memuat ulang…',

  'settings.ui': 'Ukuran HUD',
  'settings.ui.note':
    'Mengatur ukuran tombol, panel, dan bar atas. Untuk zoom kota, cubit layar, gunakan roda mouse, atau ketuk + / −.',
  'settings.ui.xs': 'Mini',
  'settings.ui.s': 'Kecil',
  'settings.ui.m': 'Normal',
  'settings.ui.l': 'Besar',

  'settings.credits': 'Kredit',
  'settings.credits.audio':
    'Musik: "Snowland Town" dan fanfare kemenangan "Lively Meadow" oleh Matthew Pablo (matthewpablo.com), CC BY 3.0 (creativecommons.org/licenses/by/3.0), disunting untuk gim ini. Musik pertempuran dan jingle oleh MintoDog; efek suara oleh Kenney, rubberduck, artisticdude, lentikula, IgnasD, Tsorthan Grove, dan seniman OpenGameArt.org lainnya, CC0. Daftar lengkap beserta sumber dan lisensi: AUDIO_CREDITS.md.',

  'city.surv.trait.Hardy': 'Tangguh',
  'city.surv.trait.Hardy.desc': 'Jarang sakit',
  'city.surv.trait.Swift': 'Gesit',
  'city.surv.trait.Swift.desc': 'Bergerak 25% lebih cepat',
  'city.surv.trait.Strong': 'Kuat',
  'city.surv.trait.Strong.desc': 'Membawa 4, bukan 3',
  'city.surv.trait.Frugal': 'Hemat',
  'city.surv.trait.Frugal.desc': 'Makan 50% lebih sedikit',
  'city.surv.trait.Cheerful': 'Ceria',
  'city.surv.trait.Cheerful.desc': '+2 Harapan seluruh kota',
};
