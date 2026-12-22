// What a rule of the person's says of a file: Claude Code is asked, and only where a rule can say something of files.
import type { EngineInterface, ToolCheckResult } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { ruleFor } from '../mod/io/deny-rules.ts'
import { broken, makeCaller, me, worked } from './caller.ts'

const secret = '/shop/.env'
const read = { tool: 'Read', input: { file_path: secret } }
const change = { tool: 'Write', input: { file_path: secret, content: '' } }
const edit = { tool: 'Edit', input: { file_path: secret, old_string: '', new_string: '' } }

/** Claude Code with these rules in force, `undefined` where it gives none, and this answer to a question on each tool. */
function asking(answer: (tool: string) => Promise<ToolCheckResult>) {
  const engine = makeCaller(worked(me))
  const calls: unknown[] = []
  const check = (call: { readonly tool: string }) => {
    calls.push(call)
    return answer(call.tool)
  }
  const $ = { ...engine.$, tool: { ...engine.$.tool, check } } as unknown as EngineInterface
  return {
    calls,
    setRules: (rules: readonly (readonly ['allow' | 'ask' | 'deny', string])[] | undefined) => {
      const listed = rules?.map(([behavior, rule]) => ({ behavior, rule, source: 'userSettings' }))
      engine.state.set('rules', listed && { rules: listed, directories: [] })
    },
    ask: async (use: 'read' | 'change') => ruleFor($, use, secret),
    $,
  }
}

const denied: ToolCheckResult = { decision: 'deny', rule: 'Read(./.env)' }
const allowed: ToolCheckResult = { decision: 'allow' }

test('where a rule can say something of files, or the rules are not known, Claude Code is asked about the file itself', async () => {
  for (const rules of [
    [['deny', 'Read(./.env)']],
    [['ask', 'Edit(//shop/**)']],
    [['deny', 'Read(**/.ENV)']],
    [['deny', 'Read(.e*)']],
    // Each of these is read by Claude Code alone.
    [['deny', 'Read(~/**)']],
    [['deny', 'Read(/**)']],
    [['deny', 'Read(../**)']],
    [['deny', 'Read([.]env)']],
    [['deny', 'Read(\\.env)']],
    [['deny', 'Read(.env )']],
    [['deny', 'Read(für.txt)']],
    [['deny', 'Edit']],
    [['deny', 'NotebookEdit(*)']],
    [['ask', 'Grep(shop/**)']],
    [['deny', '*']],
    [
      ['allow', 'Read'],
      ['deny', 'Bash(rm *)'],
      ['deny', 'Write'],
    ],
    undefined,
  ] as const) {
    for (const [use, calls] of [
      ['read', [read]],
      ['change', [change, edit]],
    ] as const) {
      const claude = asking((tool) => Promise.resolve(calls.some((call) => call.tool === tool) ? denied : allowed))
      claude.setRules(rules)
      expect([rules, await claude.ask(use), claude.calls]).toEqual([rules, 'deny', calls])
    }
  }
})

test('without a deny or ask rule that can mean the file nothing is asked, and a rule added since counts at the next call', async () => {
  const claude = asking(() => Promise.resolve(denied))
  for (const rules of [
    [],
    [
      ['allow', 'Read(./.env)'],
      ['allow', 'Edit'],
    ],
    [
      ['deny', 'Bash(cat *)'],
      ['ask', 'WebFetch(domain:*.example.com)'],
      ['deny', 'mcp__*'],
    ],
    [
      ['deny', 'Read(./secrets/keys.txt)'],
      ['deny', 'Edit(secrets/**)'],
      ['ask', 'Read(*.pem)'],
    ],
  ] as const) {
    claude.setRules(rules)
    expect([rules, await claude.ask('change'), claude.calls]).toEqual([rules, null, []])
  }
  claude.setRules([['deny', 'Read(./.env)']])
  expect(await claude.ask('change')).toBe('deny')
})

test("an ask counts where it names the person's rule, and not where the mode or Claude Code's own list asks", async () => {
  for (const [answer, says] of [
    [{ decision: 'ask', rule: 'Edit(./.env)' }, 'ask'],
    [{ decision: 'ask' }, null],
    [allowed, null],
    [{ decision: 'allow', rule: 'Edit' }, null],
  ] as const) {
    const claude = asking(() => Promise.resolve(answer))
    expect([answer, await claude.ask('change')]).toEqual([answer, says])
  }
})

test('a rule on one whole tool that changes files bars no file, and hides no rule on the path', async () => {
  const asks: ToolCheckResult = { decision: 'ask', rule: 'Edit(./.env)' }
  for (const [onWrite, onEdit, says] of [
    [denied, allowed, null],
    [allowed, denied, null],
    [denied, asks, 'ask'],
    [asks, denied, 'ask'],
  ] as const) {
    const claude = asking((tool) => Promise.resolve(tool === 'Write' ? onWrite : onEdit))
    expect([onWrite, onEdit, await claude.ask('change')]).toEqual([onWrite, onEdit, says])
  }
})

test('a question that fails, or rules that cannot be read, is thrown on and answered neither way', async () => {
  await expect(asking(broken).ask('read')).rejects.toThrow('planted')
  const { $ } = asking(() => Promise.resolve(allowed))
  const unread = { ...$, state: { ...$.state, get: broken } } as unknown as EngineInterface
  await expect(ruleFor(unread, 'read', secret)).rejects.toThrow('planted')
})
