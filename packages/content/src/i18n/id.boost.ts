import type { enBoost } from './en.boost';

/** Penguat tempur dan tab ITEM di toko (M10). */
export const idBoost: { [K in keyof typeof enBoost]: string } = {
  'boost.horn.name': 'Terompet Perang',
  'boost.banner.name': 'Panji Perang',
  'boost.ward.name': 'Perisai Beku',
  'boost.bulwark.name': 'Benteng Besi',
  'boost.fury.name': 'Amarah Chief',
  'boost.kind.atk': 'Serangan pasukan',
  'boost.kind.hp': 'Nyawa pasukan',
  'boost.kind.chief': 'Kerusakan Chief',
  'boost.effect': '{kind} +{pct}% · {time}',
  'boost.held': 'Dimiliki: {n}',
  'boost.buy': 'BELI',
  'boost.use': 'PAKAI',
  'boost.active': 'Penguat aktif',
  'boost.none': 'Tidak ada penguat aktif. Pakai satu sebelum bertempur.',
  'boost.left': '{kind} +{pct}% · sisa {time}',
  'boost.used': '{name} aktif · {time}',
  'boost.bought': '{name} ×{n} dibeli',
  'shop.tab.topup': 'TOP-UP',
  'shop.tab.items': 'ITEM',
  'shop.items.sub':
    'Beli penguat tempur dengan gems dan pakai sebelum bertempur, menyerbu, atau melawan Colossus.',
  'hud.aria.boosts': 'Penguat aktif',
  'net.error.boost_none': 'Kamu tidak punya item ini',
  'net.error.boost_full': 'Kamu bisa menyimpan paling banyak 99 per item',
  'net.error.boost_stronger_active': 'Penguat yang lebih kuat untuk jenis ini sedang berjalan',
  'net.error.boost_max_time': 'Penguat ini sudah berjalan 24 jam',
};
