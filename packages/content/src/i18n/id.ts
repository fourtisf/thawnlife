import type { I18nKey } from './en';
import { idAlliance } from './id.alliance';
import { idAccount } from './id.account';
import { idApp } from './id.app';
import { idArmy } from './id.army';
import { idCity } from './id.city';
import { idBoost } from './id.boost';
import { idTopup } from './id.topup';
import { idDaily } from './id.daily';
import { idData } from './id.data';
import { idHud } from './id.hud';
import { idNet } from './id.net';
import { idPvp } from './id.pvp';
import { idShop } from './id.shop';
import { idWorld } from './id.world';

/**
 * Indonesian UI strings (see GLOSSARY.id.md). Typed against the English keys, so a key added to
 * English without a translation fails the typecheck; the parity test checks placeholders and markup.
 */
export const id: { [K in I18nKey]: string } = {
  'app.title': 'THAWLINE',
  'app.tagline': 'Jaga apinya tetap menyala.',
  'title.start': 'MULAI',
  'title.newGame': 'Mulai permainan baru',
  'title.continue': 'LANJUTKAN',
  ...idHud,
  ...idCity,
  ...idNet,
  ...idArmy,
  ...idWorld,
  ...idAlliance,
  ...idPvp,
  ...idShop,
  ...idDaily,
  ...idBoost,
  ...idTopup,
  ...idApp,
  ...idAccount,
  ...idData,
};
