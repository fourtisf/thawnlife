import { enAlliance } from './en.alliance';
import { enAccount } from './en.account';
import { enApp } from './en.app';
import { enArmy } from './en.army';
import { enCity } from './en.city';
import { enBoost } from './en.boost';
import { enTopup } from './en.topup';
import { enDaily } from './en.daily';
import { enData } from './en.data';
import { enHud } from './en.hud';
import { enNet } from './en.net';
import { enPvp } from './en.pvp';
import { enShop } from './en.shop';
import { enWorld } from './en.world';

/** English UI strings. Keys are dot-separated; values may contain {placeholders}. */
export const en = {
  'app.title': 'THAWLINE',
  'app.tagline': 'Keep the fire burning.',
  'title.start': 'START',
  'title.newGame': 'Start a new game',
  'title.continue': 'CONTINUE',
  ...enHud,
  ...enCity,
  ...enNet,
  ...enArmy,
  ...enWorld,
  ...enAlliance,
  ...enPvp,
  ...enShop,
  ...enDaily,
  ...enBoost,
  ...enTopup,
  ...enApp,
  ...enAccount,
  ...enData,
} as const;

export type I18nKey = keyof typeof en;
