import type { enApp } from './en.app';

/** App-level strings, Indonesian (see GLOSSARY.id.md). */
export const idApp: { [K in keyof typeof enApp]: string } = {
  'fmt.thousands': '{n}rb',
  'fmt.millions': '{n}jt',
  'fmt.hm': '{h}j {m}m',
  'fmt.minutes': '{n}m',
  'fmt.hours': '{n}j',

  'settings.lang': 'Bahasa',
  'settings.lang.en': 'English',
  'settings.lang.id': 'Bahasa Indonesia',
  'settings.lang.changed': 'Bahasa diganti — memuat ulang…',

  'settings.gfx': 'Grafis',
  'settings.gfx.note': 'Rendah menggambar lebih sedikit piksel dan salju: lebih lancar di ponsel lama.',
  'settings.gfx.auto': 'Otomatis',
  'settings.gfx.autoIs': 'Otomatis ({tier})',
  'settings.gfx.high': 'Tinggi',
  'settings.gfx.low': 'Rendah',
  'settings.gfx.changed': 'Grafis diganti — memuat ulang…',

  'settings.ui': 'Ukuran tampilan',
  'settings.ui.note':
    'Perkecil atau perbesar tombol, panel, dan bar atas. Untuk zoom kota, cubit dengan dua jari, putar scroll mouse, atau ketuk + / −.',
  'settings.ui.xs': 'Mini',
  'settings.ui.s': 'Kecil',
  'settings.ui.m': 'Normal',
  'settings.ui.l': 'Besar',

  'city.surv.trait.Hardy': 'Tangguh',
  'city.surv.trait.Hardy.desc': 'Jarang sakit',
  'city.surv.trait.Swift': 'Gesit',
  'city.surv.trait.Swift.desc': 'Berjalan 25% lebih cepat',
  'city.surv.trait.Strong': 'Kuat',
  'city.surv.trait.Strong.desc': 'Membawa 4, bukan 3',
  'city.surv.trait.Frugal': 'Hemat',
  'city.surv.trait.Frugal.desc': 'Makan setengah porsi',
  'city.surv.trait.Cheerful': 'Ceria',
  'city.surv.trait.Cheerful.desc': '+2 Harapan untuk seluruh kota',
};
