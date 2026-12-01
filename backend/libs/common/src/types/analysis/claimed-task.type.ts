export type ClaimedTask = {
  status: string;
  startedAt: Date | null;
  leaseExpiresAt: Date | null;
  fencingToken: number;
  attemptCount: number;
};
