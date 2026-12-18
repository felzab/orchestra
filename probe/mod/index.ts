// One file: up to 2.1.346 at least, `claude plugin validate --strict` refuses a `.ts` import from outside hooks/.
import type { EngineInterface, Register } from 'claude-code'

// The state file: one JSON object a line, at <data root>/claude-probe/state.jsonl.

const lines: string[] = []
let path = ''
let queue: Promise<void> = Promise.resolve()

// A long string is cut, so that a recorded event stays readable.
function plain(value: unknown): unknown {
  return JSON.parse(
    JSON.stringify(value ?? null, (_key, v) =>
      typeof v === 'string' && v.length > 2000 ? `${v.slice(0, 2000)}... [${v.length} characters]` : v,
    ),
  )
}

async function open($: EngineInterface): Promise<void> {
  const data = await $.env.get('XDG_DATA_HOME')
  if (!data) throw new Error('XDG_DATA_HOME is unset: the probe writes nowhere else')
  path = `${data.replaceAll('\\', '/')}/claude-probe/state.jsonl`
  if (await $.fs.exists(path)) lines.push(...(await $.fs.read(path)).split('\n').filter(Boolean))
}

async function append($: EngineInterface, kind: string, saw: unknown): Promise<void> {
  if (path === '') await open($)
  lines.push(JSON.stringify({ t: await $.clock.now(), kind, saw: plain(saw) }))
  await $.fs.write(path, `${lines.join('\n')}\n`)
}

// Adds one line; calls take turns, and a failed write rejects for its own caller alone.
async function record($: EngineInterface, kind: string, saw: unknown): Promise<void> {
  const done = queue.then(() => append($, kind, saw))
  queue = done.catch(() => {})
  return done
}

export const register: Register = (on) => {
  on('session.start', async ($, e, next) => {
    await record($, 'session.start', { e, version: await $.session.version(), root: $.plugin.root })
    await $.tool.register({
      name: 'echo',
      description: 'Probe tool: answers "echo" and the text it was given.',
      inputSchema: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] },
      isDeferred: false,
    })
    await $.command.register({ name: 'probe', description: 'Probe: exit 0 says the mod loaded' })
    return next(e)
  })

  // /probe            exits 0: the mod loaded
  // /probe exit <n>   exits <n>
  // /probe ask        opens the mod's own dialog; exits 0 on an answer, 3 where the call rejects
  on('command.run', { command: 'probe' }, async ($, e) => {
    const [verb, value] = e.args.trim().split(/\s+/)
    if (verb === 'exit') {
      await record($, 'command.run', { e, exitCode: Number(value) })
      return { text: `exit ${value}`, exitCode: Number(value) }
    }
    if (verb === 'ask') {
      try {
        const answer = await $.ui.ask('Mod: which colour?', ['Red', 'Blue'])
        await record($, 'ui.ask', { answer })
        return { text: `answered ${answer}`, exitCode: 0 }
      } catch (error) {
        await record($, 'ui.ask', { rejected: String(error) })
        return { text: `rejected: ${String(error)}`, exitCode: 3 }
      }
    }
    await record($, 'command.run', { e, exitCode: 0 })
    return { text: 'loaded', exitCode: 0 }
  })

  on('tool.call', { tool: 'mcp__probe__echo' }, async ($, e) => {
    await record($, 'tool.call echo', { e })
    return { result: `echo ${String(e.text)}` }
  })

  on('tool.call', { tool: 'AskUserQuestion' }, async ($, e, next) => {
    const result = await next(e)
    await record($, 'tool.call AskUserQuestion', { e, result })
    return result
  })

  on('turn.complete', async ($, e, next) => {
    await record($, 'turn.complete', { e })
    return next(e)
  })

  on('session.end', async ($, e, next) => {
    await record($, 'session.end', { e })
    return next(e)
  })
}
