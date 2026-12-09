/** A member's `SyncPayload.alliance` for tests (defaults: an R5 leader of [ICE] with full donations). */
import { noTech, type AllianceSync } from '@thawline/shared';

const T0 = 1_780_000_000_000;

export const allySync = (o: Partial<AllianceSync> = {}): AllianceSync => ({
  id: 'a1',
  tag: 'ICE',
  name: 'Ice Wolves',
  rank: 5,
  tech: noTech(),
  don: 10,
  donAt: T0,
  donMax: 10,
  donRegenSec: 360,
  gifts: 0,
  helpable: 0,
  helpReadyAt: 0,
  myHelps: 0,
  rallies: { today: 0, limit: 3 },
  joinedOnce: true,
  colossus: { n: 0, at: null, best: 0, cap: 1e9 },
  boss: null,
  ...o,
});
