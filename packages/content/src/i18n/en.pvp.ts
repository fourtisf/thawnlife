/** English strings for PvP and rankings (M6): mails, errors and the PvP screens. */
export const enPvp = {
  // ------------------------------------------------------------------ mails
  'mail.report.pvp.win.title': 'Victory · [{tag}] {name}',
  'mail.report.pvp.lose.title': 'Defeat · [{tag}] {name}',
  'mail.report.def.raided.title': 'Your city was raided',
  'mail.report.def.held.title': 'Raid repelled!',
  'mail.scout.title': 'Scout report · [{tag}] {name}',
  'mail.scout.body': 'Your scouts counted the army at home and what can be taken.',
  'mail.scouted.title': 'Your city was scouted',
  'mail.scouted.body': '[{tag}] {name} sent scouts to your city. A Peace Shield stops scouts and raids.',
  'mail.season.title': 'Season {n} · {board} #{rank}',
  'mail.season.body': 'The season ended. Your reward for finishing #{rank} is attached.',
  'rank.board.power': 'Chief power',
  'rank.board.alliance': 'Alliances',
  'rank.board.arena': 'Cross-State Arena',
  'pvp.noTag': '—',

  // ------------------------------------------------------------------ errors
  'net.error.target_not_found': 'That city is gone',
  'net.error.cannot_attack_self': 'That is your own city',
  'net.error.same_alliance': 'You can’t attack a member of your alliance',
  'net.error.target_protected': 'That city is protected by a Peace Shield',
  'net.error.other_state': 'That city is in another state',
  'net.error.no_tickets': 'No arena tickets left — they refill over time',
  'net.error.bad_opponent': 'That opponent left the list — refresh it',
  'net.error.refresh_cooldown': 'Wait a moment before refreshing again',
  'net.error.bad_board': 'Unknown ranking',
  'net.error.raid_arrived': 'Your troops are already fighting there',
} as const;
