import { describe, expect, it } from 'vitest'
import { BACKOFF_SCHEDULE_MS, backoffDelayMs, nextRetries, readDue } from '../src/quota-cadence.ts'

// The request button in the settings page writes a nonce, the cadence sees a
// changed key, and the read happens at once. Everywhere else the ticker drives
// the interval, so `readDue` only has to answer "has enough time passed".
const steadyTick = {
  changed: false,
  retries: 0,
  maxRetries: 6,
  wantsUsage: true,
  sinceLastAttemptMs: 0,
}

const minute = 60_000

/**
 * The rule a user feels: flipping "read quota through the local login" must show
 * a number immediately, while a steady state must not spawn a CLI subprocess
 * every interval.
 */
describe('readDue', () => {
  it('reads as soon as the configuration changes', () => {
    // The switch was just flipped and the user is looking at the card. Even with
    // retries exhausted and the last attempt a moment ago, a change is a new
    // question and deserves a read; the backoff never delays it.
    expect(readDue({ ...steadyTick, changed: true, retries: 6, sinceLastAttemptMs: 0 })).toBe(true)
    expect(readDue({ ...steadyTick, changed: true, retries: 99, sinceLastAttemptMs: 0 })).toBe(true)
    expect(readDue({ ...steadyTick, changed: true, wantsUsage: false })).toBe(true)
  })

  it('does not read when the configuration does not want quota', () => {
    // The vela source is off and there is no session to consult, so a read would
    // spawn a subprocess to learn nothing. This one does not even start a streak.
    expect(readDue({ ...steadyTick, wantsUsage: false })).toBe(false)
    expect(readDue({ ...steadyTick, wantsUsage: false, retries: 99 })).toBe(false)
  })

  it('reads every tick while the streak is under the cap', () => {
    // Steady state, including the first minutes of an outage: the 60-second
    // ticker decides the interval, so elapsed time must not gate the read.
    expect(readDue({ ...steadyTick, sinceLastAttemptMs: 0 })).toBe(true)
    expect(readDue({ ...steadyTick, retries: 5, sinceLastAttemptMs: 0 })).toBe(true)
  })

  it('honours the backoff once the streak reaches the cap', () => {
    const backoff = { ...steadyTick, retries: 6 }
    expect(readDue({ ...backoff, sinceLastAttemptMs: 5 * minute - 1 })).toBe(false)
    expect(readDue({ ...backoff, sinceLastAttemptMs: 5 * minute })).toBe(true)

    const second = { ...steadyTick, retries: 7 }
    expect(readDue({ ...second, sinceLastAttemptMs: 15 * minute - 1 })).toBe(false)
    expect(readDue({ ...second, sinceLastAttemptMs: 15 * minute })).toBe(true)

    const settled = { ...steadyTick, retries: 8 }
    expect(readDue({ ...settled, sinceLastAttemptMs: 60 * minute - 1 })).toBe(false)
    expect(readDue({ ...settled, sinceLastAttemptMs: 60 * minute })).toBe(true)
  })

  it('keeps the last backoff step instead of stopping', () => {
    // Regression: `retries >= maxRetries` used to answer false for the rest of
    // the session, so the card froze on the last reading until the user touched
    // the configuration. An outage now settles at one read an hour, forever.
    expect(readDue({ ...steadyTick, retries: 99, sinceLastAttemptMs: 60 * minute })).toBe(true)
    expect(backoffDelayMs(99, 6)).toBe(60 * minute)
  })
})

describe('backoffDelayMs', () => {
  it('walks 5, 15, then 60 minutes and stays on the last step', () => {
    expect(BACKOFF_SCHEDULE_MS).toEqual([5 * minute, 15 * minute, 60 * minute])
    expect(backoffDelayMs(6, 6)).toBe(5 * minute)
    expect(backoffDelayMs(7, 6)).toBe(15 * minute)
    expect(backoffDelayMs(8, 6)).toBe(60 * minute)
    expect(backoffDelayMs(1000, 6)).toBe(60 * minute)
  })
})

describe('a source that never recovers', () => {
  /** Milliseconds in the window the budget is measured over. */
  const day = 24 * 60 * minute

  it('costs a bounded number of reads in 24 hours', () => {
    // Mirrors `tick` in src/index.ts: the read increments the streak before it
    // runs, and a failed read keeps the incremented value. The ticker fires once
    // a minute regardless, so this counts the subprocesses an unreachable source
    // would cost over one day — the number the old "give up" rule zeroed after
    // six minutes.
    const state = { retries: 0, lastAttemptAt: Number.NEGATIVE_INFINITY }
    const attempts: number[] = []
    const read = (now: number): void => {
      const due = readDue({
        ...steadyTick,
        retries: state.retries,
        sinceLastAttemptMs: now - state.lastAttemptAt,
      })
      if (!due) return
      state.retries += 1
      state.lastAttemptAt = now
      state.retries = nextRetries(state.retries, false)
      attempts.push(now)
    }
    for (let now = 0; now <= day; now += minute) read(now)

    // 6 steady attempts (t=0..300s), one at +5min (600s), one at +15min
    // (1500s), then hourly from 5100s: 8 + floor((86400-5100)/3600) + 1 = 31.
    expect(attempts.length).toBe(31)
    // Still polling a day in: the card can recover on its own once the source
    // does, without the user having to touch the configuration.
    expect(attempts.at(-1)).toBeGreaterThan(day - 60 * minute)
    // A hard ceiling for the number a reader has to trust: fewer than 50
    // subprocesses per day. The steady interval alone would have cost 1,441.
    expect(attempts.length).toBeLessThan(50)
  })
})

describe('nextRetries', () => {
  it('keeps the streak while reads keep failing', () => {
    // The streak selects the backoff step, so a failed read must not clear it.
    expect(nextRetries(2, false)).toBe(2)
  })

  it('clears the streak after a usable read, so polling carries on', () => {
    // Regression: the success path used to set the counter to `maxRetries`,
    // which is the "give up" value. `readDue` then answered false for the rest
    // of the session and the card froze on the first reading — the reported
    // symptom was a quota card stuck at one timestamp while the numbers behind
    // it kept moving.
    const afterSuccess = nextRetries(3, true)
    expect(afterSuccess).toBe(0)
    expect(readDue({ ...steadyTick, retries: afterSuccess })).toBe(true)
  })
})
