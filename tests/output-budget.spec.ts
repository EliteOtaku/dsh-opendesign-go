import { describe, expect, it } from 'vitest'
import {
  MAX_DECLARED_RESERVE_FRACTION,
  MIN_OUTPUT_TOKENS,
  OUTPUT_RESERVE_FRACTION,
  declaredOutputReservation,
  estimatePromptTokens,
  fitMaxTokens,
  reservedOutputTokens,
  usableInputTokens,
} from '../src/output-budget.ts'
import { MODEL_DEFAULTS } from '../src/model-params.ts'

/** Compaction headroom the host keeps beyond the declared reservation. */
const HOST_HEADROOM_TOKENS = 65_536

/** Window fraction the host uses as its own upper bound on the threshold. */
const HOST_THRESHOLD_RATIO = 0.8

/**
 * The threshold `@deepseek-ai/dsh-compaction-basic` derives from what we declare.
 *
 * Mirrors `resolveCompactSpec` in that package: the message budget is the window
 * minus the declared reservation, the pressure budget is that minus the host's
 * headroom, and the threshold is the smaller of the ratio bound and the pressure
 * bound. Kept here rather than in `src` because the host owns the formula; the
 * plugin only owns the numbers it hands over.
 */
function hostThreshold(contextWindow: number, reserved: number): number {
  const messageBudget = contextWindow - reserved
  const pressure = messageBudget - HOST_HEADROOM_TOKENS
  return Math.floor(Math.min(contextWindow * HOST_THRESHOLD_RATIO, pressure))
}

describe('output budget', () => {
  it('reserves a quarter of the window, capped by the model output limit', () => {
    // 1M window, 384K output: the quarter share wins.
    expect(reservedOutputTokens(1_000_000, 384_000)).toBe(250_000)
    // 1M window, 64K output: the model cap wins because it is smaller.
    expect(reservedOutputTokens(1_000_000, 64_000)).toBe(64_000)
    // 128K window, 128K output: a quarter, not the whole window.
    expect(reservedOutputTokens(128_000, 128_000)).toBe(32_000)
    expect(OUTPUT_RESERVE_FRACTION).toBe(0.25)
  })

  it('reports the input budget the settings page shows', () => {
    // 1M window with 384K output: a reply may reserve 250K, so 750K of prompt is
    // what the user can fill. That annotation is display only — the host derives
    // its own budget from the advertised window and the declaration below.
    expect(usableInputTokens(1_000_000, 384_000)).toBe(750_000)
    expect(usableInputTokens(1_000_000, 64_000)).toBe(936_000)
    // A model advertising an output as large as its window must not report zero.
    expect(usableInputTokens(262_144, 262_144)).toBe(196_608)
  })

  it('never reports a zero or negative window', () => {
    // Even a window smaller than the smallest sensible reservation stays usable.
    expect(usableInputTokens(1_000, 10_000)).toBeGreaterThan(0)
    expect(reservedOutputTokens(1_000, 10_000)).toBe(250)
    expect(usableInputTokens(0, 10_000)).toBe(0)
  })

  it('keeps the requested reservation when the prompt leaves room', () => {
    expect(fitMaxTokens(384_000, 1_048_576, 100_000)).toBe(384_000)
    expect(fitMaxTokens(4_096, 1_048_576, 900_000)).toBe(4_096)
  })

  it('clamps the reservation to the room left by the prompt', () => {
    // 1M window with a 900K prompt leaves ~148K; asking for 384K must not fail
    // the whole request when 148K is available.
    expect(fitMaxTokens(384_000, 1_048_576, 900_000)).toBe(148_576)
  })

  it('omits the reservation entirely when the prompt already fills the window', () => {
    // Sending any reservation here is refused, and sending the advertised one is
    // what produced "context window exceeded" at a third of the real window.
    expect(fitMaxTokens(384_000, 1_048_576, 1_048_000)).toBeUndefined()
    expect(fitMaxTokens(384_000, 1_048_576, 1_200_000)).toBeUndefined()
    expect(MIN_OUTPUT_TOKENS).toBe(1_024)
  })

  it('estimates ASCII and wide text at their own rates, not a shared average', () => {
    /** Strip the structural characters the JSON envelope adds. */
    const content = (text: string): unknown[] => [{ role: 'user', content: text }]
    const ascii = estimatePromptTokens(content('a'.repeat(3_500)), undefined)
    // Measured upstream at ~4.4 chars/token; the estimate sits below that so
    // token-dense text (code, JSON) is never under-counted.
    expect(ascii).toBeGreaterThanOrEqual(1_000)
    expect(ascii).toBeLessThanOrEqual(1_100)

    // CJK measured ~2 chars/token: twice the tokens per character of ASCII.
    const cjk = estimatePromptTokens(content('中'.repeat(2_000)), undefined)
    expect(cjk).toBeGreaterThanOrEqual(1_000)
    expect(cjk).toBeLessThanOrEqual(1_100)
  })

  it('charges an image a flat rate instead of the length of its data URL', () => {
    const huge = `data:image/jpeg;base64,${'A'.repeat(2_000_000)}`
    const estimated = estimatePromptTokens(
      [{ role: 'user', content: [{ type: 'image_url', image_url: { url: huge } }] }],
      undefined,
    )
    // A photograph costs ~1000 tokens upstream while its base64 payload is
    // ~2M characters; counting those would overstate it three orders of
    // magnitude and refuse requests that fit comfortably.
    expect(estimated).toBeLessThan(1_200)
  })

  it('charges a Responses image part the same flat rate', () => {
    // The two surfaces spell the part differently — `{image_url:{url}}` versus a
    // bare data URL — and only the `type` is common. Reading just the Chat
    // spelling would bill a 2M-character base64 payload as text on this surface.
    const huge = `data:image/jpeg;base64,${'A'.repeat(2_000_000)}`
    const estimated = estimatePromptTokens(
      [{ role: 'user', content: [{ type: 'input_image', image_url: huge }] }],
      undefined,
    )

    expect(estimated).toBeLessThan(1_200)
  })

  it('counts tool declarations, because they ride in the same input budget', () => {
    const message = [{ role: 'user', content: 'hi' }]
    const withoutTools = estimatePromptTokens(message, undefined)
    const withTools = estimatePromptTokens(message, [
      { type: 'function', function: { name: 'a', description: 'b'.repeat(3_500), parameters: {} } },
    ])
    // 326 declarations cost ~163K tokens on this host's real tool set; ignoring
    // them makes every estimate a third too small.
    expect(withTools - withoutTools).toBeGreaterThanOrEqual(1_000)
    expect(withTools - withoutTools).toBeLessThanOrEqual(1_100)
  })
})

describe('declared capacity', () => {
  it('declares the output a request may actually ask for', () => {
    // 1M window, 384K output: the advertised cap is the reservation, so the host
    // keeps a 616K message budget rather than a 500K one it never had.
    expect(declaredOutputReservation(1_000_000, 384_000)).toBe(384_000)
    // A smaller output cap is declared as is.
    expect(declaredOutputReservation(1_000_000, 64_000)).toBe(64_000)
    // 1M window, 524288 output: half the window is the ceiling, so the message
    // budget never collapses to nothing.
    expect(declaredOutputReservation(1_000_000, 524_288)).toBe(500_000)
    // 256K window advertising 256K output: the old quarter rule declared 64K and
    // left the host subtracting a reservation the window could not afford twice.
    expect(declaredOutputReservation(262_144, 262_144)).toBe(131_072)
    expect(MAX_DECLARED_RESERVE_FRACTION).toBe(0.5)
  })

  it('lands the host trigger where 0.1.9 said it should be', () => {
    // Before: window declared net of the reservation (750,000) plus the
    // reservation again (250,000) meant the host subtracted it twice.
    expect(hostThreshold(750_000, 250_000)).toBe(434_464)
    // After: 1,000,000 - 616,000 - 65,536 = 550,464, a 2.1% margin under the
    // documented 562,500 (0.75 x the 750K input budget).
    const declared = declaredOutputReservation(1_000_000, 384_000)
    expect(hostThreshold(1_000_000, declared)).toBe(550_464)
    expect(Math.abs(550_464 - 562_500) / 562_500).toBeLessThan(0.03)
  })

  it('keeps a full-length reply fitting at every seeded model', () => {
    // The invariant the window arithmetic exists for: when the host compacts,
    // the room left is at least the output a request may reserve, so compaction
    // never schedules a request the provider would refuse.
    for (const [model, params] of Object.entries(MODEL_DEFAULTS)) {
      const reserved = declaredOutputReservation(params.contextWindow, params.maxTokens)
      const threshold = hostThreshold(params.contextWindow, reserved)
      expect(reserved, model).toBeGreaterThan(0)
      expect(reserved, model).toBeLessThanOrEqual(params.contextWindow / 2)
      // A non-positive threshold would make the host reject the route outright.
      expect(threshold, model).toBeGreaterThan(0)
      expect(params.contextWindow - threshold, model).toBeGreaterThanOrEqual(reserved)
    }
  })
})
