/**
 * Reconcile the output reservation with the input budget.
 *
 * Both supported surfaces check `input + output reservation ≤ contextWindow`
 * before running a request, so a request can only fill the part of the window
 * its own reservation leaves free. This module answers three questions about
 * that arithmetic: how much of the window the user may fill with input (the
 * number the settings page shows), how much a request may reserve for output,
 * and what the harness is told about either.
 *
 * The harness matters here because `@deepseek-ai/dsh-compaction-basic` decides
 * when to compact from the values an adapter declares, and it subtracts the
 * declared reservation itself:
 *
 *     messageBudget = contextWindow - reservedCompletionTokens
 *     pressure      = messageBudget - headroomTokens        (default 65,536)
 *     threshold     = min(contextWindow * thresholdRatio, pressure)  (ratio 0.8)
 *
 * So the declared `contextWindow` must be the model's real window and the
 * declared reservation must be the output a request actually asks for. Sending
 * the window already net of the reservation makes the host subtract it twice:
 * a 1M window with 384K output declared 750,000 / 250,000 and compacted at
 * 434,464, whereas the window really leaves 550,464 for input before a reply
 * stops fitting. That double deduction is why 0.1.25 declares the advertised
 * window and the advertised output cap, and keeps the input budget for display
 * only.
 *
 * @module dsh-opendesign-go/output-budget
 */
/**
 * Share of the context window kept for output when showing the input budget.
 *
 * A quarter is enough to keep long answers from being truncated for ordinary
 * requests, and small enough that usable input stays recognisable as the model's
 * advertised window. Reserving the full advertised output cap instead would
 * leave some models with no input budget at all — a 256K-context model that also
 * advertises 256K output would report zero.
 *
 * This is the display half of the budget only: it feeds the settings page's
 * 「可用输入」 annotation, not what the host is told.
 */
export declare const OUTPUT_RESERVE_FRACTION = 0.25;
/**
 * Largest share of the window declared to the host as an output reservation.
 *
 * The host turns the declared reservation into its message budget, so a
 * reservation as large as the window leaves no message budget and the host
 * rejects the route outright (a 256K-context model advertising 256K output is
 * the real case). Half is the point beyond which "what is left for the
 * conversation" stops being a usable number, so the declaration is capped there.
 */
export declare const MAX_DECLARED_RESERVE_FRACTION = 0.5;
/** Smallest reservation worth sending; below this a reply is cut mid-sentence. */
export declare const MIN_OUTPUT_TOKENS = 1024;
/**
 * Output tokens this model may reserve out of its window.
 * @param contextWindow - the model's advertised context window.
 * @param maxOutputTokens - the model's advertised maximum output.
 * @returns the reservation, never more than the window itself.
 */
export declare function reservedOutputTokens(contextWindow: number, maxOutputTokens: number): number;
/**
 * Output tokens declared to the host as this route's reservation.
 *
 * The host subtracts this number from the declared window before deriving its
 * compaction threshold, and it also uses it as the default `max_tokens` of a
 * request that names none — so it has to be the output a request may really ask
 * for, which is the model's advertised cap, not the display reserve above.
 * Declaring the model cap alone would exceed the window on models that advertise
 * as much output as context, hence the half-window ceiling.
 *
 * For a 1M window advertising 384K output this declares 384,000, which leaves
 * the host a 616,000 message budget and a 550,464 pressure threshold — within 2%
 * of the 562,500 that 0.1.9 documented as the intended trigger.
 * @param contextWindow - the model's advertised context window.
 * @param maxOutputTokens - the model's advertised maximum output.
 * @returns the reservation to declare, never more than half the window.
 */
export declare function declaredOutputReservation(contextWindow: number, maxOutputTokens: number): number;
/**
 * The part of the window a request may fill with input.
 *
 * This is the number the settings page shows as 「可用输入」: the largest prompt
 * that still leaves the display reserve for a reply. It is deliberately not what
 * the host is told — the host derives its own message budget from the advertised
 * window and the declared reservation above.
 * @param contextWindow - the model's advertised context window.
 * @param maxOutputTokens - the model's advertised maximum output.
 * @returns the input budget, never zero.
 */
export declare function usableInputTokens(contextWindow: number, maxOutputTokens: number): number;
/**
 * Clamp the output reservation so the request fits the window.
 * @param requested - the reservation the caller or the model table asked for.
 * @param contextWindow - the model's advertised context window.
 * @param estimatedInputTokens - conservative estimate of this request's prompt.
 * @returns the reservation to send, or undefined when even the minimum cannot fit.
 */
export declare function fitMaxTokens(requested: number, contextWindow: number, estimatedInputTokens: number): number | undefined;
/**
 * Conservative estimate of the prompt tokens a projected request will cost.
 *
 * Deliberately errs high: an over-estimate only shortens the reservation, while
 * an under-estimate is refused by the provider. ASCII text measured at ~4.4
 * characters per token and CJK at ~2, so runs are counted separately rather than
 * averaging the two. Image parts are counted at their documented per-image cap
 * rather than at the length of their base64 payload, which would overstate a
 * photograph by three orders of magnitude.
 * @param messages - projected request messages, on either surface.
 * @param tools - projected tool declarations, if any.
 * @param imageTokens - tokens to charge per image part.
 * @returns an estimate at or above the true prompt size.
 */
export declare function estimatePromptTokens(messages: readonly unknown[], tools: readonly unknown[] | undefined, imageTokens?: number): number;
