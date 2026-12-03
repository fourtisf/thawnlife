import { enCity } from './en.city';
import { enHud } from './en.hud';

/** English UI strings. Keys are dot-separated; values may contain {placeholders}. */
export const en = {
  'app.title': 'THAWLINE',
  'app.tagline': 'Keep the fire burning.',
  'title.start': 'START',
  'title.newGame': 'Start a new game',
  'title.continue': 'CONTINUE',
  ...enHud,
  ...enCity,
} as const;

export type I18nKey = keyof typeof en;
