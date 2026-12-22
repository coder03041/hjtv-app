const attemptWindowMs = 60_000;
const maxFailures = 10;
const maxEntries = 10_000;

type AttemptState = {
  failures: number[];
  pending: number;
};

const redemptionAttempts = new Map<string, AttemptState>();

function pruneExpiredAttempts(now: number) {
  for (const [userId, state] of redemptionAttempts) {
    const failures = state.failures.filter(createdAt => now - createdAt < attemptWindowMs);
    if (!failures.length && state.pending === 0) {
      redemptionAttempts.delete(userId);
    } else if (failures.length !== state.failures.length) {
      redemptionAttempts.set(userId, { failures, pending: state.pending });
    }
  }
}

function writeAttemptState(userId: string, state: AttemptState, now: number) {
  pruneExpiredAttempts(now);
  redemptionAttempts.delete(userId);
  redemptionAttempts.set(userId, state);

  while (redemptionAttempts.size > maxEntries) {
    const oldestUserId = redemptionAttempts.keys().next().value;
    if (oldestUserId === undefined) break;
    redemptionAttempts.delete(oldestUserId);
  }
}

function activeAttemptState(userId: string, now: number): AttemptState {
  const current = redemptionAttempts.get(userId);
  const failures = current?.failures.filter(createdAt => now - createdAt < attemptWindowMs) ?? [];
  const state = { failures, pending: current?.pending ?? 0 };
  if (!failures.length && state.pending === 0) redemptionAttempts.delete(userId);
  return state;
}

function isRedemptionFailure(cause: unknown) {
  const status = (cause as { status?: unknown } | null)?.status;
  return typeof status === "number" && status >= 400 && status < 500 && status !== 429;
}

/**
 * 单进程兑换尝试保护：同一成员一分钟内连续业务失败或并发尝试过多时临时拒绝。
 * 多实例部署需要在共享存储中实现同一计数；当前与旧版保持一致，只保护单个站点进程。
 */
export async function withRedemptionRateLimit<T>(userId: string, operation: () => Promise<T>): Promise<T> {
  const startedAt = Date.now();
  const initial = activeAttemptState(userId, startedAt);
  if (initial.failures.length + initial.pending >= maxFailures) {
    throw Object.assign(new Error("兑换尝试过于频繁，请稍后再试"), { status: 429, code: "REDEEM_RATE_LIMITED" });
  }

  initial.pending += 1;
  writeAttemptState(userId, initial, startedAt);

  try {
    return await operation();
  } catch (cause) {
    if (isRedemptionFailure(cause)) {
      const failedAt = Date.now();
      const current = activeAttemptState(userId, failedAt);
      current.failures.push(failedAt);
      writeAttemptState(userId, current, failedAt);
    }
    throw cause;
  } finally {
    const finishedAt = Date.now();
    const current = activeAttemptState(userId, finishedAt);
    current.pending = Math.max(0, current.pending - 1);
    if (!current.failures.length && current.pending === 0) redemptionAttempts.delete(userId);
    else writeAttemptState(userId, current, finishedAt);
  }
}
