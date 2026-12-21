const attemptWindowMs = 60_000;
const maxFailures = 10;
const maxEntries = 10_000;
const redemptionAttempts = new Map<string, { failures: number[]; pending: number }>();

function pruneExpiredAttempts(now: number) {
  for (const [userId, state] of redemptionAttempts) {
    const failures = state.failures.filter(createdAt => now - createdAt < attemptWindowMs);
    if (!failures.length && state.pending === 0) redemptionAttempts.delete(userId);
    else if (failures.length !== state.failures.length) redemptionAttempts.set(userId, { failures, pending: state.pending });
  }
}

function writeAttemptState(userId: string, state: { failures: number[]; pending: number }, now: number) {
  pruneExpiredAttempts(now);
  redemptionAttempts.delete(userId);
  redemptionAttempts.set(userId, state);
  while (redemptionAttempts.size > maxEntries) {
    const oldest = redemptionAttempts.keys().next().value;
    if (oldest === undefined) break;
    redemptionAttempts.delete(oldest);
  }
}

function activeAttemptState(userId: string, now: number) {
  const current = redemptionAttempts.get(userId);
  const failures = current?.failures.filter(createdAt => now - createdAt < attemptWindowMs) ?? [];
  const state = { failures, pending: current?.pending ?? 0 };
  if (!failures.length && !state.pending) redemptionAttempts.delete(userId);
  return state;
}

function isRedemptionFailure(cause: unknown) {
  const status = (cause as { status?: unknown } | null)?.status;
  return typeof status === "number" && status >= 400 && status < 500 && status !== 429;
}

export async function withRedemptionRateLimit<T>(userId: string, operation: () => Promise<T>): Promise<T> {
  const state = activeAttemptState(userId, Date.now());
  if (state.failures.length + state.pending >= maxFailures) {
    throw Object.assign(new Error("尝试次数过多，请稍后再试"), { status: 429 });
  }
  const now = Date.now();
  state.pending += 1;
  writeAttemptState(userId, state, now);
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
    const now = Date.now();
    const current = activeAttemptState(userId, now);
    current.pending = Math.max(0, current.pending - 1);
    if (!current.failures.length && !current.pending) redemptionAttempts.delete(userId);
    else writeAttemptState(userId, current, now);
  }
}
