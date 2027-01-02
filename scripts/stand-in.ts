// A local server that takes the model's place for a run of the real Claude Code, so that the run asks for the calls it is told
// to, needs no sign-in and costs nothing. It proves nothing about a model.

import { once } from 'node:events'
import { writeFileSync } from 'node:fs'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { json } from 'node:stream/consumers'

export interface Call {
  readonly tool: string
  readonly input: object
}

/** A request for the model's next answer. */
interface Asked {
  /** The id of the agent that asks, which is empty for the session itself. */
  readonly agentId: string
  /** The calls of its conversation that Claude Code has answered. */
  readonly answered: readonly { readonly id: string; readonly isError: boolean; readonly said: string }[]
  /** Its whole conversation, as JSON. */
  readonly conversation: string
}

interface Block {
  readonly type: string
  readonly tool_use_id?: string
  readonly is_error?: boolean
  readonly content?: string | readonly { readonly text?: string }[]
}

/** What a call's answer says. */
const textOf = (content: Block['content'] = ''): string =>
  typeof content === 'string' ? content : content.map(({ text = '' }) => text).join('\n')

/**
 * Starts the server. `answer` gives the next call, or a text that ends the turn, and a call's id is the tool's name and how
 * many were answered before it. `env` is for the runs of Claude Code: it leads them here and gives them a home in the folder,
 * for Git too, with nothing of whoever starts them.
 */
export async function standIn(folder: string, answer: (asked: Asked) => Call | string) {
  const respond = async (request: IncomingMessage, response: ServerResponse): Promise<void> => {
    // Claude Code goes on without whatever else it asks for (https://code.claude.com/docs/en/llm-gateway-protocol).
    if (request.method !== 'POST' || request.url?.startsWith('/v1/messages?') !== true) {
      response.writeHead(404).end()
      return
    }
    const { model, messages } = (await json(request)) as {
      readonly model: string
      readonly messages: readonly { readonly content: string | readonly Block[] }[]
    }
    const answered = messages
      .flatMap(({ content }) => (typeof content === 'string' ? [] : content))
      .flatMap(({ type, tool_use_id: id = '', is_error: isError = false, content }) =>
        type === 'tool_result' ? [{ id, isError, said: textOf(content) }] : [],
      )
    const agentId = String(request.headers['x-claude-code-agent-id'] ?? '')
    const next = answer({ agentId, answered, conversation: JSON.stringify(messages) })

    // The events of a streamed answer: https://platform.claude.com/docs/en/build-with-claude/streaming
    const [block, delta, reason] =
      typeof next === 'string'
        ? [{ type: 'text', text: '' }, { type: 'text_delta', text: next }, 'end_turn']
        : [
            { type: 'tool_use', id: `${next.tool}-${String(answered.length)}`, name: next.tool, input: {} },
            { type: 'input_json_delta', partial_json: JSON.stringify(next.input) },
            'tool_use',
          ]
    const usage = { input_tokens: 1, output_tokens: 1 }
    const events = [
      { type: 'message_start', message: { id: 'msg', type: 'message', role: 'assistant', model, content: [], stop_reason: null, stop_sequence: null, usage } },
      { type: 'content_block_start', index: 0, content_block: block },
      { type: 'content_block_delta', index: 0, delta },
      { type: 'content_block_stop', index: 0 },
      { type: 'message_delta', delta: { stop_reason: reason, stop_sequence: null }, usage },
      { type: 'message_stop' },
    ]
    response.writeHead(200, { 'content-type': 'text/event-stream' })
    response.end(events.map((event) => `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`).join(''))
  }
  const server = createServer((request, response) => {
    respond(request, response).catch((error: unknown) => {
      console.error(error)
      response.destroy()
    })
  })
  await once(server.listen(0, '127.0.0.1'), 'listening')

  writeFileSync(`${folder}/gitconfig`, '[user]\n\tname = Drive\n\temail = drive@localhost\n')
  // What somebody has set for Claude Code could lead the run to a real model.
  const inherited = Object.entries(process.env).filter(([name]) => !/^(ANTHROPIC|CLAUDE)/i.test(name) || name === 'CLAUDE_CODE_EXECPATH')
  const env = {
    ...Object.fromEntries(inherited),
    ANTHROPIC_API_KEY: 'stand-in',
    ANTHROPIC_BASE_URL: `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`,
    CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
    CLAUDE_CODE_TMPDIR: folder,
    CLAUDE_CONFIG_DIR: `${folder}/config`,
    // Otherwise a model has to search for most tools before it may call them.
    ENABLE_TOOL_SEARCH: 'false',
    GIT_CONFIG_GLOBAL: `${folder}/gitconfig`,
    GIT_CONFIG_NOSYSTEM: '1',
  }
  return { env, close: () => server.close() }
}
