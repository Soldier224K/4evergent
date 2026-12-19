import type { ActivityStore, ApprovalRecord, ApprovalStore, ExecutionStore } from "@4evergent/database";
import type { AuthModule } from "./auth.js";

export interface DataRetentionOptions {
  store: Pick<ActivityStore, "sweepDailySpending" | "releaseExpiredIdempotencyKeys"> & Partial<Pick<ActivityStore, "sweepActivity">>;
  executionStore?: Partial<Pick<ExecutionStore, "sweepExecutions">>;
  approvalStore?: Pick<ApprovalStore, "sweepExpired"> | null;
  authModule?: Pick<AuthModule, "sweepExpiredSessions"> | null;
  now?: number;
  authSessionDays?: number;
  dailySpendingDays?: number;
  executionDays?: number;
  activityDays?: number;
  deadLetterDays?: number;
  /**
   * #109: Idempotency-Key replay window in ms. Keys bound to activities older
   * than this are released (the activity record itself is kept). Omit to skip.
   */
  idempotencyWindowMs?: number;
  batchSize?: number;
  onApprovalExpired?: (approval: ApprovalRecord) => void | Promise<void>;
}

export interface DataRetentionResult {
  authSessionsRemoved: number;
  dailySpendingRemoved: number;
  expiredApprovalsSwept: number;
  idempotencyKeysReleased: number;
  executionsRemoved: number;
  activitiesRemoved: number;
}

/** One bounded sweep. A zero-day window disables cleanup for that table. */
export async function sweepRetainedData(options: DataRetentionOptions): Promise<DataRetentionResult> {
  const now = options.now ?? Date.now();
  const sessionDays = Number.isFinite(options.authSessionDays) && (options.authSessionDays ?? -1) >= 0
    ? options.authSessionDays!
    : 30;
  const spendingDays = Number.isFinite(options.dailySpendingDays) && (options.dailySpendingDays ?? -1) >= 0
    ? options.dailySpendingDays!
    : 90;
  const executionDays = Number.isFinite(options.executionDays) && (options.executionDays ?? -1) >= 0 ? options.executionDays! : 90;
  const activityDays = Number.isFinite(options.activityDays) && (options.activityDays ?? -1) >= 0 ? options.activityDays! : 90;
  const deadLetterDays = Number.isFinite(options.deadLetterDays) && (options.deadLetterDays ?? -1) >= 0 ? options.deadLetterDays! : 365;
  const batchSize = Number.isInteger(options.batchSize) && (options.batchSize ?? 0) > 0
    ? options.batchSize!
    : 500;
  const sessionCutoff = now - sessionDays * 24 * 60 * 60_000;
  const spendingCutoffDate = new Date(now);
  spendingCutoffDate.setUTCDate(spendingCutoffDate.getUTCDate() - spendingDays);
  const spendingCutoff = spendingCutoffDate.toISOString().slice(0, 10);
  const executionCutoff = executionDays > 0 ? new Date(now - executionDays * 86_400_000).toISOString() : null;
  const activityCutoff = activityDays > 0 ? new Date(now - activityDays * 86_400_000).toISOString() : null;
  const deadLetterCutoff = executionDays > 0 && deadLetterDays > 0
    ? new Date(now - deadLetterDays * 86_400_000).toISOString() : null;

  const authSessionsRemoved = sessionDays > 0
    ? options.authModule?.sweepExpiredSessions(sessionCutoff, batchSize) ?? 0
    : 0;
  const dailySpendingRemoved = spendingDays > 0
    ? await options.store.sweepDailySpending(spendingCutoff, batchSize)
    : 0;
  const executionsRemoved = options.executionStore?.sweepExecutions && (executionCutoff !== null || deadLetterCutoff !== null)
    ? await options.executionStore.sweepExecutions(executionCutoff, deadLetterCutoff, batchSize) : 0;
  const activitiesRemoved = activityCutoff !== null && options.store.sweepActivity
    ? await options.store.sweepActivity(activityCutoff, batchSize) : 0;
  const expiredApprovalsSwept = options.approvalStore
    ? await options.approvalStore.sweepExpired(new Date(now).toISOString(), batchSize, options.onApprovalExpired)
    : 0;

  const idempotencyWindowMs = options.idempotencyWindowMs;
  const idempotencyKeysReleased =
    typeof idempotencyWindowMs === "number" && Number.isFinite(idempotencyWindowMs) && idempotencyWindowMs > 0
      && options.store.releaseExpiredIdempotencyKeys
      ? await options.store.releaseExpiredIdempotencyKeys(new Date(now - idempotencyWindowMs).toISOString(), batchSize)
      : 0;

  return { authSessionsRemoved, dailySpendingRemoved, expiredApprovalsSwept, idempotencyKeysReleased, executionsRemoved, activitiesRemoved };
}
