/**
 * Decide whether a quota reading is due on this tick.
 *
 * Extracted because the rule is the one users feel: a configuration change must
 * read immediately, while steady state must not spawn a subprocess every second.
 * Keeping it here makes that trade explicit and testable instead of embedding it
 * in a timer callback.
 *
 * @module dsh-opendesign-go/quota-cadence
 */

/** Waits between attempts once the retry cap is reached: 5, 15, then 60 minutes.
 *
 * The reads used to stop for the rest of the session after the cap, which froze
 * the card on the last number until the configuration changed. The card is the
 * only place a nearly spent window shows up, so the reads continue — slowly
 * enough that a source that never answers costs a handful of subprocesses a day.
 */
export const BACKOFF_SCHEDULE_MS: readonly [number, number, number] = [5 * 60_000, 15 * 60_000, 60 * 60_000]

/** Inputs that decide whether a read is due. */
export interface CadenceInput {
  /** Whether the configuration key changed since the previous tick. */
  readonly changed: boolean
  /** Consecutive attempts that produced no usable reading. */
  readonly retries: number
  /** Attempts made at the steady-state interval before backing off. */
  readonly maxRetries: number
  /** Whether the current configuration expects quota at all. */
  readonly wantsUsage: boolean
  /** Milliseconds since the previous attempt; infinite before the first one. */
  readonly sinceLastAttemptMs: number
}

/**
 * Minimum gap before the next read, given a failure streak that reached the cap.
 *
 * The first attempt past the cap waits 5 minutes, the next 15, and everything
 * after that an hour. Keeping the last step rather than falling back to the
 * steady interval is what bounds an outage that never ends: 24 hours of failure
 * settles at one read per hour instead of one per minute.
 * @param retries - consecutive failed attempts, at least `maxRetries`.
 * @param maxRetries - the cap that selects the step.
 * @returns the gap to observe, in milliseconds.
 */
export function backoffDelayMs(retries: number, maxRetries: number): number {
  const step = Math.max(0, retries - maxRetries)
  if (step === 0) return BACKOFF_SCHEDULE_MS[0]
  if (step === 1) return BACKOFF_SCHEDULE_MS[1]
  return BACKOFF_SCHEDULE_MS[2]
}

/**
 * Decide whether this tick should read quota.
 *
 * A change always reads: the user just flipped a switch and is watching the
 * result, so the reading is the point of the interaction. Otherwise the read
 * repeats at the steady interval while the streak is under the cap, then at the
 * backoff schedule — never zero, so an outage no longer freezes the card.
 * @param input - the current tick's state.
 * @returns true when a read should be queued.
 */
export function readDue(input: CadenceInput): boolean {
  if (input.changed) return true
  if (!input.wantsUsage) return false
  if (input.retries < input.maxRetries) return true
  return input.sinceLastAttemptMs >= backoffDelayMs(input.retries, input.maxRetries)
}

/**
 * Retry budget to carry into the next tick.
 *
 * The cap in `readDue` exists for a source that will not answer: it bounds how
 * many subprocesses one outage may cost at the steady interval. A readable
 * answer therefore has to clear the streak. Leaving the counter at the cap after
 * a success — which this module used to do — keeps `readDue` on the backoff
 * schedule instead of the steady interval, so a working source would keep being
 * read only once an hour.
 * @param previous - the budget after the previous attempt.
 * @param usable - whether that attempt produced a reading worth keeping.
 * @returns the budget the next tick decides with.
 */
export function nextRetries(previous: number, usable: boolean): number {
  return usable ? 0 : previous
}
