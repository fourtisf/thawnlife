/** Shapes of the `/admin/*` answers the pages read (dates arrive as ISO strings). */

export interface PlayerRow {
  id: string;
  name: string;
  stateId: number;
  vipPts: number;
  gems: number;
  createdAt: string;
  lastSeenAt: string;
  banned: boolean;
  deletedAt: string | null;
}

export interface PurchaseRow {
  id: string;
  playerId: string;
  platform: string;
  storeTxId: string;
  productId: string;
  env: string;
  cents: number;
  vipPts: number;
  status: string;
  createdAt: string;
  finishedAt: string | null;
  refundedAt: string | null;
  player?: { name: string };
}

export interface AdminAction {
  id: string;
  admin: string;
  action: string;
  target: string | null;
  params: unknown;
  createdAt: string;
}

export interface PlayerDetail {
  player: PlayerRow & {
    deviceId: string | null;
    appleSub: boolean;
    googleSub: boolean;
    /** The email of an email + password account, or null. */
    email: string | null;
    city: {
      furnaceLvl: number;
      power: number;
      wood: number;
      coal: number;
      meat: number;
      tokens: number;
    } | null;
    meta: {
      chiefLv: number;
      starter: boolean;
      builder2: boolean;
      monthlyUntil: string | null;
      passPrem: boolean;
      firstTopUp: number;
    } | null;
    member: { rank: number; alliance: { tag: string; name: string } } | null;
  };
  purchases: PurchaseRow[];
  audits: { id: string; reason: string; ref: string | null; delta: unknown; createdAt: string }[];
  adminActions: AdminAction[];
}

export interface LiveValues {
  offers: { enabled: boolean };
  wheel: { enabled: boolean };
  festival: { enabled: boolean };
  hall: { enabled: boolean };
  motd: { text: string; until: number | null };
  words: { extra: string[] };
  client: { minVersion: { ios: string; android: string; web: string } };
}

export interface ReportRow {
  id: string;
  reporterId: string;
  reporterName: string | null;
  kind: 'chat' | 'player' | 'alliance';
  targetId: string;
  targetName: string | null;
  targetBanned: boolean;
  targetReports: number;
  ref: string;
  reason: string;
  note: string;
  text: string;
  status: 'open' | 'dismissed' | 'actioned';
  createdAt: string;
  resolvedAt: string | null;
  resolvedBy: string | null;
  resolution: string;
}
