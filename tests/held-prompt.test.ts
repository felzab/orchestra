// A permission prompt while the person is away: it is refused and listed for them.
import { expect, test } from 'claude-code/testing'
import { asLogLine } from '../mod/core/records.ts'
import { parseLines } from '../mod/core/segments.ts'
import { holdPrompt } from '../mod/events/away.ts'
import { awayTexts } from '../mod/text/away.ts'
import { secretStrings } from '../mod/text/secrets.ts'
import { agentFiles, data, makeCaller, me, recorded, run, worked } from './caller.ts'

const shop = `${data}/shop`
const log = `${shop}/log/0001.jsonl`

/** The fields that are read of checks/payloads/windows/classic.PermissionRequest.json, whose command goes into `asked`. */
const asked = { tool_name: 'Bash', tool_input: { command: "python -c \"open('ruled.txt','w').close()\"" } }

/** The index of the agent `a1` with the conversation that sent it out. */
function startedBy(conversation: string): Record<string, string> {
  const path = `${data}/started/a1.json`
  const index = JSON.parse(agentFiles('a1', 'S1-BUILD')[path] ?? '') as object
  return { [path]: JSON.stringify({ ...index, conversation }) }
}

/** The work `shop` with the person away or here, and one agent of its own that runs. */
function shopWith({ isAway = true, holder = me, sentBy = me } = {}) {
  const { files = {} } = worked(holder)
  const path = `${shop}/work.json`
  const record = JSON.parse(files[path] ?? '') as object
  const left = isAway ? { away: { since: recorded.createdAt, words: null } } : {}
  const engine = makeCaller({
    files: { ...files, ...agentFiles('a1', 'S1-BUILD'), ...startedBy(sentBy), [path]: JSON.stringify({ ...record, ...left }) },
  })
  if (holder === me) engine.state.set('heldWork', 'shop')
  const redact = (text: string) => Promise.resolve(text.replaceAll('the-word', '[REDACTED]'))
  const $ = { ...engine.$, session: { ...engine.$.session, redact } }
  return {
    ...engine,
    $,
    listed: () =>
      parseLines(log, engine.files.get(log) ?? '', asLogLine, Infinity).items.map((line) => [
        line.kind,
        line.tool,
        line.about,
        line.agent,
      ]),
  }
}

test('a prompt is refused while the person is away, and listed with its tool, what it was about and who asked', async () => {
  const cases: readonly (readonly [Parameters<typeof holdPrompt>[1], string, string | null])[] = [
    [asked, asked.tool_input.command, null],
    [{ ...asked, agent_id: 'a1' }, asked.tool_input.command, 'S1-BUILD'],
    [{ tool_name: 'Write', tool_input: { file_path: '/etc/a', content: 'long' }, agent_id: 'a9' }, '/etc/a', 'a9'],
    [{ tool_name: 'mcp__mail__send', tool_input: { to: ['Ada'] } }, '{"to":["Ada"]}', null],
    [{ tool_name: 'Bash', tool_input: { command: 'x'.repeat(501) } }, `${'x'.repeat(500)}…`, null],
    [{ tool_name: 'Bash', tool_input: { command: 'login the-word' } }, `login ${secretStrings.removed}`, null],
    [{ tool_name: 'mcp__mail__send', tool_input: { to: 'the-word' } }, `{"to":"${secretStrings.removed}"}`, null],
  ]
  for (const [e, about, agent] of cases) {
    const folder = shopWith()
    expect(await holdPrompt(folder.$, e, run)).toBe(awayTexts.noPrompt(true))
    expect(folder.listed()).toEqual([['heldPrompt', e.tool_name, about, agent]])
  }
})

test('one that cannot be listed is refused all the same, and says so', async () => {
  const folder = shopWith()
  folder.holdFile(log, 'EPERM', 1000)
  expect(await holdPrompt(folder.$, asked, run)).toBe(awayTexts.noPrompt(false))
})

test('a prompt reaches a person who is here, and one in a chat beside the work', async () => {
  for (const folder of [shopWith({ isAway: false }), shopWith({ holder: 'other' })]) {
    expect([await holdPrompt(folder.$, asked, run), folder.listed()]).toEqual([null, []])
  }
})

test("after a clear an agent's prompt is refused and listed too, but where another conversation took the folder", async () => {
  const ofAgent = { ...asked, agent_id: 'a1' }
  const before = 'before-the-clear'
  const cleared = shopWith({ holder: before, sentBy: before })
  expect(await holdPrompt(cleared.$, ofAgent, run)).toBe(awayTexts.noPrompt(true))
  expect(cleared.listed()).toEqual([['heldPrompt', 'Bash', asked.tool_input.command, 'S1-BUILD']])
  for (const [setting, e] of [
    [{ holder: 'other', sentBy: before }, ofAgent],
    [{ holder: before, sentBy: before, isAway: false }, ofAgent],
    [{ holder: before, sentBy: before }, { ...asked, agent_id: 'a9' }],
  ] as const) {
    const folder = shopWith(setting)
    expect([await holdPrompt(folder.$, e, run), folder.listed()]).toEqual([null, []])
  }
})
