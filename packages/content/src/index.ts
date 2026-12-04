export { GAME_DATA } from './generated/gameData';
// types only: the zod schema checks GAME_DATA at generation time and in tests (import it from
// './schema'); its runtime objects would otherwise ship in every client bundle
export type * from './schema';
export * from './pacing';
export * from './city';
export * from './army';
export * from './world';
export * from './alliance';
export * from './pvp';
export * from './shop';
export * from './live';
export * from './moderation';
export * from './i18n/index';
