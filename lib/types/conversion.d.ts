import type { ContentBlock, GenerateOptions } from '@deepseek-ai/dsh-llm';
/**
 * Resolve one durable image reference to an inline data URL.
 *
 * The harness stores normalized bytes on disk, so the adapter reads them and
 * base64-encodes them: Chat Completions accepts `data:` URLs for `image_url`
 * and this avoids depending on a host-visible upload endpoint.
 */
export type ImageDataUrlResolver = (attachment: unknown) => string | undefined;
/**
 * Split one block list into visible text and inline images.
 *
 * Reasoning is never part of the returned text: a user, system or tool turn has
 * none, and an assistant turn replays it only through an explicit opt-in (see
 * {@link toChatMessages}). Tool blocks are projected by the caller, so they
 * contribute nothing here.
 *
 * An image the route cannot carry is replaced by its harness placeholder text
 * rather than throwing: a conversation that already contains an image must stay
 * usable on a text-only model, and the placeholder names the image and its path
 * so the model is not silently lied to.
 * @param blocks - model-facing blocks of one message.
 * @param resolveImage - turns one durable reference into a data URL, or
 * undefined when this route cannot carry images.
 * @returns text and image parts.
 */
export declare function partsOf(blocks: readonly ContentBlock[], resolveImage: ImageDataUrlResolver | undefined): {
    text: string;
    images: string[];
};
/**
 * Visible text of an assistant turn, ignoring the pictures it produced.
 *
 * Companion to {@link partsOf} for the assistant role only. `partsOf` turns an
 * unsendable image into the harness's text-only placeholder, which is the honest
 * answer for a user attachment on a text model but wrong here: the model produced
 * this picture itself, so telling it "this model accepts text only" about its own
 * output would be both untrue and confusing. The occurrence is simply not
 * replayed, and its durable attachment stays in the session for the gallery and
 * for a later `read_image`.
 * @param blocks - model-facing blocks of one assistant message.
 * @returns the turn's visible text.
 */
export declare function assistantText(blocks: readonly ContentBlock[]): string;
/**
 * Join the one-shot system prompt with the leading system-role message.
 * @param system - system prompt supplied through {@link GenerateOptions.system}.
 * @param existing - text of the leading system-role message.
 * @returns the merged prompt, request prompt first.
 */
export declare function mergeSystem(system: string, existing: string): string;
/**
 * Convert a harness request into Chat Completions `messages`.
 *
 * A one-shot `options.system` becomes the leading system message; when the
 * history already starts with one, the two texts merge instead of competing.
 *
 * `replayReasoning` is off by default: echoing the model's own thinking back is
 * optional conduct that a strict gateway may reject, so the safe projection is
 * the one that never sends it. A caller turns it on per route where losing the
 * chain-of-thought across a tool call costs more than that risk.
 * @param options - fully assembled request.
 * @param resolveImage - image resolver, absent for text-only routes.
 * @param replayReasoning - echo each assistant turn's reasoning as
 * `reasoning_content`.
 * @returns OpenAI Chat Completions messages, in conversation order.
 */
export declare function toChatMessages(options: GenerateOptions, resolveImage?: ImageDataUrlResolver, replayReasoning?: boolean): unknown[];
/**
 * Convert harness tool schemas into Chat Completions `tools`.
 *
 * `deferLoading` is not projected: this adapter always declares the complete
 * active tool list, which is the non-deferred behaviour the flag opts out of.
 * @param options - fully assembled request.
 * @returns the tools array, or undefined when the request declares none.
 */
export declare function toChatTools(options: GenerateOptions): unknown[] | undefined;
