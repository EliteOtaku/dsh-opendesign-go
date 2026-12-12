/**
 * Reasoning replay through the Chat Completions projection (issue #8).
 *
 * The capability is opt-in because a gateway may reject a client-supplied copy
 * of the model's thinking, so the default projection must stay exactly the one
 * that never sends it and only an explicit flag may add `reasoning_content`.
 */
import { describe, expect, it } from 'vitest'
import {
  ToolCallId,
  createAssistantMessage,
  createToolResultMessage,
  createUserMessage,
} from '@deepseek-ai/dsh-llm'
import type { ContentBlock, GenerateOptions, RequestMessage } from '@deepseek-ai/dsh-llm'
import { toChatMessages } from '../src/conversion.ts'

const MODEL = 'deepseek-v4.1-flash'

/** One user turn carrying plain text. */
function userTurn(text: string): RequestMessage {
  return createUserMessage({ content: [{ type: 'text', text }], source: { kind: 'user' } })
}

/** One assistant turn attributed to this route, built from raw blocks. */
function assistantTurn(blocks: ContentBlock[]): RequestMessage {
  return createAssistantMessage({ content: blocks, source: { provider: 'dsh-opendesign-go', model: MODEL } })
}

/** Project a history the way the adapter does, with replay opt-in explicit. */
function project(
  messages: RequestMessage[],
  replayReasoning?: boolean,
): Record<string, unknown>[] {
  const options = { provider: 'dsh-opendesign-go', model: MODEL, messages } as GenerateOptions
  return toChatMessages(options, undefined, replayReasoning) as Record<string, unknown>[]
}

describe('reasoning replay', () => {
  it('projects the previous bytes exactly while the flag is off', () => {
    // The whole point of the default is that nothing about an existing request
    // changes: this pins key order and the absence of the new field, not just
    // structural equality.
    const callId = ToolCallId('call_1')
    const projected = project([
      userTurn('今天巴黎天气？'),
      assistantTurn([
        { type: 'reasoning', text: '先查天气。' },
        { type: 'text', text: '我来查一下。' },
        { type: 'tool-call', id: callId, name: 'get_weather', arguments: '{"city":"Paris"}' },
      ]),
      createToolResultMessage({ callId, content: [{ type: 'text', text: '晴' }], isError: false }),
    ])

    const expected = [
      { role: 'user', content: '今天巴黎天气？' },
      {
        role: 'assistant',
        content: '我来查一下。',
        tool_calls: [
          { id: 'call_1', type: 'function', function: { name: 'get_weather', arguments: '{"city":"Paris"}' } },
        ],
      },
      { role: 'tool', tool_call_id: 'call_1', content: '晴' },
    ]

    expect(JSON.stringify(projected)).toBe(JSON.stringify(expected))
    expect('reasoning_content' in projected[1]!).toBe(false)
  })

  it('drops a reasoning-only turn while the flag is off', () => {
    // Providers reject an empty assistant turn, and that is the only turn a
    // dropped reasoning block could leave behind.
    expect(project([assistantTurn([{ type: 'reasoning', text: '想了想，没有可用结论。' }])])).toEqual([])
  })

  it('replays reasoning_content for a reasoning-then-tool-call turn', () => {
    // The case from the issue: content is empty and the tool call is all the
    // next turn otherwise sees, so the thinking that chose it is lost.
    const callId = ToolCallId('call_2')
    const projected = project(
      [
        assistantTurn([
          { type: 'reasoning', text: '需要先查天气。' },
          { type: 'tool-call', id: callId, name: 'get_weather', arguments: '{}' },
        ]),
        createToolResultMessage({ callId, content: [{ type: 'text', text: '晴' }], isError: false }),
      ],
      true,
    )

    expect(projected[0]).toEqual({
      role: 'assistant',
      content: '',
      tool_calls: [{ id: 'call_2', type: 'function', function: { name: 'get_weather', arguments: '{}' } }],
      reasoning_content: '需要先查天气。',
    })
    expect(projected[1]).toEqual({ role: 'tool', tool_call_id: 'call_2', content: '晴' })
  })

  it('keeps a reasoning-only turn as an empty-content assistant message', () => {
    const projected = project(
      [assistantTurn([{ type: 'reasoning', text: '只有一个想法。' }])],
      true,
    )

    expect(projected).toEqual([
      { role: 'assistant', content: '', reasoning_content: '只有一个想法。' },
    ])
  })

  it('replays reasoning next to visible text', () => {
    const projected = project(
      [assistantTurn([
        { type: 'reasoning', text: '用户在问天气。' },
        { type: 'text', text: '今天是晴天。' },
      ])],
      true,
    )

    expect(projected).toEqual([
      { role: 'assistant', content: '今天是晴天。', reasoning_content: '用户在问天气。' },
    ])
  })

  it('joins several reasoning blocks in block order', () => {
    // One wire field holds the whole chain of thought, so the order of the
    // blocks is the only information that survives.
    const projected = project(
      [assistantTurn([
        { type: 'reasoning', text: '第一步。' },
        { type: 'text', text: '中间说一句。' },
        { type: 'reasoning', text: '第二步。' },
      ])],
      true,
    )

    expect(projected[0]).toEqual({
      role: 'assistant',
      content: '中间说一句。',
      reasoning_content: '第一步。第二步。',
    })
  })

  it('omits the field for a turn that did not think', () => {
    const projected = project([assistantTurn([{ type: 'text', text: '直接回答。' }])], true)

    expect(projected[0]).toEqual({ role: 'assistant', content: '直接回答。' })
    expect('reasoning_content' in projected[0]!).toBe(false)
  })

  it('omits the field for an empty reasoning block', () => {
    // An empty string would claim the turn reasoned and thought nothing, which
    // strict gateways reject.
    const projected = project(
      [assistantTurn([
        { type: 'reasoning', text: '' },
        { type: 'text', text: '照常回答。' },
      ])],
      true,
    )

    expect(projected[0]).toEqual({ role: 'assistant', content: '照常回答。' })
    expect('reasoning_content' in projected[0]!).toBe(false)
  })

  it('never adds the field to user or tool messages', () => {
    const callId = ToolCallId('call_3')
    const projected = project(
      [
        userTurn('继续。'),
        createToolResultMessage({ callId, content: [{ type: 'text', text: '好的' }], isError: false }),
      ],
      true,
    )

    expect(projected).toEqual([
      { role: 'user', content: '继续。' },
      { role: 'tool', tool_call_id: 'call_3', content: '好的' },
    ])
  })
})
