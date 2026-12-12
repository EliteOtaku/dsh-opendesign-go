/**
 * Project the harness request vocabulary onto OpenAI Chat Completions wire
 * shapes.
 *
 * Chat Completions carries images as `content` parts rather than a string, so a
 * message with images projects to an array while a text-only one keeps the
 * simpler string form. Deferred tool declarations are still named as
 * unsupported rather than dropped silently. The functions here are pure, so the
 * mapping is testable without a gateway.
 *
 * @module dsh-opendesign-go/conversion
 */
import { LlmError, textOnlyImageText } from '@deepseek-ai/dsh-llm'
import type { ContentBlock, GenerateOptions, RequestMessage, ToolSchema } from '@deepseek-ai/dsh-llm'
import { GATEWAY_CODES } from './gateway-error.ts'

/** One `function` tool call inside an assistant message. */
interface ChatToolCall {
  readonly id: string
  readonly type: 'function'
  readonly function: {
    readonly name: string
    readonly arguments: string
  }
}

/** One `image_url` content part. */
interface ChatImagePart {
  readonly type: 'image_url'
  readonly image_url: { readonly url: string }
}

/** One `text` content part, used only when a message also has images. */
interface ChatTextPart {
  readonly type: 'text'
  readonly text: string
}

/** Content is a bare string unless the message carries images. */
type ChatContent = string | readonly (ChatTextPart | ChatImagePart)[]

/** One Chat Completions message; only the fields this adapter emits. */
interface ChatMessage {
  readonly role: 'system' | 'user' | 'assistant' | 'tool'
  readonly content: ChatContent
  readonly tool_calls?: readonly ChatToolCall[]
  readonly tool_call_id?: string
  /**
   * Replayed thinking of an assistant turn.
   *
   * Optional and absent by default: the field exists only when the caller opts
   * into replay and the turn actually thought. An empty string is never sent,
   * because it would claim the turn reasoned and thought nothing.
   */
  readonly reasoning_content?: string
}

/**
 * Resolve one durable image reference to an inline data URL.
 *
 * The harness stores normalized bytes on disk, so the adapter reads them and
 * base64-encodes them: Chat Completions accepts `data:` URLs for `image_url`
 * and this avoids depending on a host-visible upload endpoint.
 */
export type ImageDataUrlResolver = (attachment: unknown) => string | undefined

/** One `tools[]` declaration. */
interface ChatTool {
  readonly type: 'function'
  readonly function: {
    readonly name: string
    readonly description: string
    readonly parameters: Record<string, unknown>
  }
}

/**
 * Name one content block this protocol cannot carry yet.
 * @param message - diagnostic naming the block and its message role.
 * @returns the error the projection throws.
 */
function unsupportedBlock(message: string): LlmError {
  return new LlmError(message, GATEWAY_CODES.unsupported)
}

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
export function partsOf(
  blocks: readonly ContentBlock[],
  resolveImage: ImageDataUrlResolver | undefined,
): { text: string, images: string[] } {  let text = ''
  const images: string[] = []
  for (const block of blocks) {
    switch (block.type) {
      case 'text':
        text += block.text
        break
      case 'reasoning':
      case 'tool-call':
      case 'tool-addition':
      case 'tool-removal':
        break
      case 'image': {
        const url = block.offloaded === true ? undefined : resolveImage?.(block.attachment)
        if (url === undefined) {
          const placeholder = textOnlyImageText(block.attachment)
          text += text.length > 0 ? '\n' + placeholder : placeholder
        } else {
          images.push(url)
        }
        break
      }
      case 'file':
        throw unsupportedBlock(
          'OpenDesign receives files as text handles; a raw file block reached projection',
        )
      default:
        break
    }
  }
  return { text, images }
}

/**
 * Build wire content from text and images.
 *
 * A text-only message keeps the bare-string form, which every compatible server
 * accepts; only a message with images needs the parts array.
 * @param text - visible text.
 * @param images - data URLs in message order.
 * @returns wire content.
 */
function contentOf(text: string, images: readonly string[]): ChatContent {
  if (images.length === 0) return text
  const parts: (ChatTextPart | ChatImagePart)[] = []
  if (text.length > 0) parts.push({ type: 'text', text })
  for (const url of images) parts.push({ type: 'image_url', image_url: { url } })
  return parts
}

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
export function assistantText(blocks: readonly ContentBlock[]): string {
  let text = ''
  for (const block of blocks) {
    if (block.type !== 'text') continue
    text += block.text
  }
  return text
}

/**
 * Thinking text of one assistant turn, in block order.
 *
 * The wire field holds one string, so the blocks are joined exactly the way
 * {@link assistantText} joins visible text. Only a turn that actually thought
 * yields a non-empty result, which is what keeps the field off messages with
 * nothing to replay.
 * @param blocks - model-facing blocks of one assistant message.
 * @returns the turn's reasoning text, empty when it produced none.
 */
function assistantReasoning(blocks: readonly ContentBlock[]): string {
  let reasoning = ''
  for (const block of blocks) {
    if (block.type !== 'reasoning') continue
    reasoning += block.text
  }
  return reasoning
}

/**
 * Project one assistant message, including its tool calls.
 *
 * Reasoning is replayed only on request. The gateway derives its own thinking
 * for every turn and may reject a client-supplied copy with a 400, so sending
 * the field unconditionally would put every request at that risk to save one
 * round of thinking; `replayReasoning` opts in where the trade is wanted.
 * @param content - assistant content blocks.
 * @param _resolveImage - unused: assistant images are never replayed.
 * @param replayReasoning - echo the turn's reasoning as `reasoning_content`.
 * @returns the wire message, or undefined when it would carry nothing.
 */
function assistantMessage(
  content: readonly ContentBlock[],
  _resolveImage: ImageDataUrlResolver | undefined,
  replayReasoning: boolean,
): ChatMessage | undefined {
  // Assistant images are never sent back. The harness calls `ImageBlock`
  // role-neutral, but assistant-side images are forward compatibility rather than
  // a supported wire shape: `dsh-llm-deepseek` and `dsh-llm-pi-ai` both reject
  // them with `UNSUPPORTED_CONTENT`, and a gateway that took them would re-send a
  // picture the model itself produced on every later turn — which is exactly how
  // one generated image doubles the request body forever.
  const text = assistantText(content)
  // Read only when asked for, so the default path keeps emitting exactly the
  // fields it emitted before this option existed.
  const reasoning = replayReasoning ? assistantReasoning(content) : ''
  const toolCalls: ChatToolCall[] = []
  for (const block of content) {
    if (block.type !== 'tool-call') continue
    toolCalls.push({
      id: block.id,
      type: 'function',
      function: { name: block.name, arguments: block.arguments },
    })
  }
  // An assistant turn that produced neither visible text, a tool call, nor
  // replayed reasoning has nothing to send; providers reject an empty turn.
  if (text === '' && toolCalls.length === 0 && reasoning === '') return undefined
  const message: ChatMessage = toolCalls.length === 0
    ? { role: 'assistant', content: text }
    : { role: 'assistant', content: text, tool_calls: toolCalls }
  // Omitted rather than sent as `''`: an empty `reasoning_content` would claim
  // the turn reasoned and thought nothing, and strict gateways reject it.
  return reasoning === '' ? message : { ...message, reasoning_content: reasoning }
}

/**
 * Text that introduces images lifted out of a tool result.
 *
 * It states what the pictures are so the model does not read them as something
 * the user attached in a new turn.
 */
const HOISTED_TOOL_IMAGES_NOTE = '(Image content from the preceding tool result.)'

/**
 * Move a tool result's images into a following user message.
 *
 * Chat Completions has no agreed shape for non-text parts on the `tool` role:
 * the gateway here accepts them, but intermediaries on the way routinely
 * rebuild tool content as a plain string and lose the pictures silently — the
 * model then answers about a file it cannot see. A `user` message carries
 * `image_url` parts reliably everywhere, so the bytes ride there and the tool
 * message keeps its text.
 *
 * @param images - inline data URLs lifted from one tool result.
 * @returns the user message carrying them, in the same order.
 */
function hoistedImages(images: readonly string[]): ChatMessage {
  const parts: (ChatTextPart | ChatImagePart)[] = [
    { type: 'text', text: HOISTED_TOOL_IMAGES_NOTE },
  ]
  for (const url of images) parts.push({ type: 'image_url', image_url: { url } })
  return { role: 'user', content: parts }
}

/** One projected request message, plus the images that must follow it. */
interface Projection {
  readonly wire: ChatMessage
  /** Images lifted out of a tool result; always empty for other roles. */
  readonly hoisted: readonly string[]
}

/**
 * Project one request message onto a Chat Completions message.
 * @param message - harness request message.
 * @param resolveImage - route image resolver, absent for text-only routes.
 * @param replayReasoning - echo assistant reasoning as `reasoning_content`.
 * @returns the wire message and any images to append after it, or undefined
 * when the message would carry nothing.
 */
function toChatMessage(
  message: RequestMessage,
  resolveImage: ImageDataUrlResolver | undefined,
  replayReasoning: boolean,
): Projection | undefined {
  switch (message.role) {
    case 'system': {
      const text = partsOf(message.content, undefined).text
      // `''` records "no system prompt"; an empty system message is rejected by
      // strict gateways, so it is not sent at all.
      return text === '' ? undefined : { wire: { role: 'system', content: text }, hoisted: [] }
    }
    case 'developer': {
      // Tool additions/removals only matter to deferred declarations (M6); the
      // remaining text is system-level guidance and keeps that meaning.
      const text = partsOf(message.content, undefined).text
      return text === '' ? undefined : { wire: { role: 'system', content: text }, hoisted: [] }
    }
    case 'user': {
      const { text, images } = partsOf(message.content, resolveImage)
      // An image-only turn is legal: it carries no text but still says something.
      if (text === '' && images.length === 0) return undefined
      return { wire: { role: 'user', content: contentOf(text, images) }, hoisted: [] }
    }
    case 'assistant': {
      const wire = assistantMessage(message.content, resolveImage, replayReasoning)
      return wire === undefined ? undefined : { wire, hoisted: [] }
    }
    case 'tool': {
      // A tool result may carry an image: `read_image` answers with the bytes it
      // read, and that reply is a tool message. Its pictures are lifted into the
      // next turn rather than sent on the `tool` role — see {@link hoistedImages}.
      // Dropping the resolver here entirely is what once turned every tool-side
      // image into placeholder text.
      const { text, images } = partsOf(message.content, resolveImage)
      // A tool message answers a call, so it is always sent even when empty.
      return {
        wire: { role: 'tool', tool_call_id: message.toolCallId, content: text },
        hoisted: images,
      }
    }
  }
}

/**
 * Join the one-shot system prompt with the leading system-role message.
 * @param system - system prompt supplied through {@link GenerateOptions.system}.
 * @param existing - text of the leading system-role message.
 * @returns the merged prompt, request prompt first.
 */
export function mergeSystem(system: string, existing: string): string {
  return existing === '' ? system : `${system}\n\n${existing}`
}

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
export function toChatMessages(
  options: GenerateOptions,
  resolveImage?: ImageDataUrlResolver,
  replayReasoning = false,
): unknown[] {
  const messages: ChatMessage[] = []
  // One assistant turn may issue several tool calls, whose results arrive as a
  // run of consecutive `tool` messages. Those must stay adjacent: a message
  // wedged between them breaks the call/result pairing that strict gateways
  // validate. So the lifted images are collected for the whole run and emitted
  // once, right after the last result.
  let lifted: string[] = []
  const flushLifted = (): void => {
    if (lifted.length === 0) return
    messages.push(hoistedImages(lifted))
    lifted = []
  }
  for (const message of options.messages) {
    const converted = toChatMessage(message, resolveImage, replayReasoning)
    if (converted === undefined) continue
    if (converted.wire.role !== 'tool') flushLifted()
    messages.push(converted.wire)
    // Images a tool result handed back ride in a user message after the run,
    // because that is the one place every hop in the chain preserves them.
    if (converted.hoisted.length > 0) lifted.push(...converted.hoisted)
  }
  flushLifted()

  const system = options.system
  if (system !== undefined && system.trim() !== '') {
    const first = messages[0]
    if (first !== undefined && first.role === 'system') {
      // The leading system message is text-only by construction, so its
      // content is always the bare string this merge expects.
      messages[0] = {
        role: 'system',
        content: mergeSystem(system, typeof first.content === 'string' ? first.content : ''),
      }
    } else {
      messages.unshift({ role: 'system', content: system })
    }
  }

  return messages
}

/**
 * Convert harness tool schemas into Chat Completions `tools`.
 *
 * `deferLoading` is not projected: this adapter always declares the complete
 * active tool list, which is the non-deferred behaviour the flag opts out of.
 * @param options - fully assembled request.
 * @returns the tools array, or undefined when the request declares none.
 */
export function toChatTools(options: GenerateOptions): unknown[] | undefined {
  const tools = options.tools
  if (tools === undefined || tools.length === 0) return undefined
  return tools.map(toChatTool)
}

/**
 * Project one tool schema.
 * @param tool - harness tool declaration.
 * @returns the OpenAI `function` tool declaration.
 */
function toChatTool(tool: ToolSchema): ChatTool {
  return {
    type: 'function',
    function: {
      name: tool.name,
      description: tool.description,
      parameters: tool.parameters,
    },
  }
}
