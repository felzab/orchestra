// What an agent may not reach in its copy, and about which of orchestra's own files nobody is asked.
import type { ToolCheckInput, ToolCheckResult } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { allowOwn, refuseDenied } from '../mod/events/allow.ts'
import { data, inProject, makeCaller, workRecord } from './caller.ts'
import { type Given, standIn } from './engine.ts'

const copy = '/shop/.claude/worktrees/agent-a1'
const checkOf = (tool: string, input: Readonly<Record<string, unknown>>, agentId?: string): ToolCheckInput =>
  ({ tool, input, ...(agentId === undefined ? {} : { agentId }) })

/** A project whose rules Claude Code answers as `denies` says of the call as text. */
function guarded(denies: (call: string) => boolean, given: Given = {}, rules: readonly object[] = [{ behavior: 'deny', rule: 'Read(/x)' }]) {
  const engine = inProject(makeCaller(given))
  engine.state.set('rules', { rules, directories: [] })
  const asked: string[] = []
  const check = (call: object) => {
    const text = JSON.stringify(call)
    asked.push(text)
    return Promise.resolve(denies(text) ? { decision: 'deny', rule: 'Read(/x)' } : { decision: 'allow' })
  }
  return { $: standIn(engine.$, { tool: { check } }), asked }
}

test("a deny rule that names the project's folder holds in an agent's copy, however the call writes the path", async () => {
  const { $ } = guarded(
    (call) =>
      (/"tool":"(?:Read|Grep)"/.test(call) && call.includes('"/shop/secret.txt"')) || /cat (?:\/shop\/)?secret\.txt/.test(call),
  )
  for (const [tool, input] of [
    ['Read', { file_path: `${copy}/secret.txt` }],
    // The rule is one for `Read`, which bars both of these too.
    ['Edit', { file_path: `${copy}/secret.txt`, old_string: 'a', new_string: 'b' }],
    ['Write', { file_path: `${copy}/secret.txt`, content: 'b' }],
    ['Grep', { path: `${copy}/secret.txt`, pattern: 'a' }],
    ['Bash', { command: `cat ${copy}/secret.txt` }],
    ['Bash', { command: 'cat secret.txt' }],
    // The copy of another agent is no way round it.
    ['Read', { file_path: '/shop/.claude/worktrees/agent-b2/secret.txt' }],
  ] as const) {
    expect([tool, input, (await refuseDenied($, checkOf(tool, input, 'a1')))?.decision]).toEqual([tool, input, 'deny'])
  }
  expect(await refuseDenied($, checkOf('Read', { file_path: `${copy}/open.txt` }, 'a1'))).toBe(null)
})

test('on Windows the copy is known by either separator, in any case, and as Git Bash writes a drive', async () => {
  const shop = 'C:/Users/ada/shop'
  const engine = makeCaller({
    platform: 'windows',
    env: { USERPROFILE: 'C:/Users/ada' },
    root: shop,
    files: { [`${shop}/a.txt`]: '' },
  })
  engine.state.set('rules', { rules: [{ behavior: 'deny', rule: 'Read(/x)' }], directories: [] })
  const asked: string[] = []
  const $ = standIn(engine.$, {
    tool: {
      check: ({ input }: { readonly input: Readonly<Record<string, string>> }) => {
        asked.push(Object.values(input).join())
        return Promise.resolve({ decision: 'allow' })
      },
    },
  })
  await refuseDenied($, checkOf('Read', { file_path: 'c:\\Users\\ada\\shop\\.claude\\worktrees\\agent-a1\\x.txt' }, 'a1'))
  await refuseDenied($, checkOf('Bash', { command: 'cat /c/Users/ada/shop/.claude/worktrees/agent-a1/x.txt' }, 'a1'))
  expect(asked).toEqual([`${shop}\\x.txt`, `cat ${shop}/x.txt`])
})

test('nothing is asked for the main conversation or without a rule on files, and no refusal comes from anything but a rule', async () => {
  const bash = { command: 'cat secret.txt' }
  const main = guarded(() => true)
  expect([await refuseDenied(main.$, checkOf('Bash', bash)), main.asked]).toEqual([null, []])
  const free = guarded(() => true, {}, [{ behavior: 'deny', rule: 'Bash(rm *)' }])
  expect([await refuseDenied(free.$, checkOf('Bash', bash, 'a1')), free.asked]).toEqual([null, []])
  const byMode = standIn(main.$, { tool: { check: () => Promise.resolve({ decision: 'deny', reason: 'the mode' }) } })
  expect(await refuseDenied(byMode, checkOf('Bash', bash, 'a1'))).toBe(null)
  const lacking = standIn(main.$, { tool: { check: () => Promise.reject(new Error('no such tool')) } })
  expect(await refuseDenied(lacking, checkOf('Bash', bash, 'a1'))).toBe(null)
})

/** What Claude Code is told where it would answer so itself. */
async function verdictOf($: Parameters<typeof allowOwn>[0], e: ToolCheckInput, beneath: ToolCheckResult = { decision: 'ask' }) {
  return (await allowOwn($, e, () => Promise.resolve(beneath))).decision
}

test("a read of orchestra's pages, of the settings and of this project's works is allowed, and no other", async () => {
  const other = `${data}/works/till`
  const { $ } = inProject(
    makeCaller({
      work: {},
      files: {
        '/plugin/guide/asking.md': '',
        [`${data}/my-settings.json`]: '{}',
        [`${data}/approvals.json`]: '{}',
        [`${data}/works/shop/reports/a1.1.md`]: '',
        [`${other}/work.json`]: JSON.stringify(workRecord({ name: 'till', folder: '/till' })),
        '/home/ada/private.txt': '',
      },
      links: { '/plugin/guide/way-out': '/home/ada' },
    }),
  )
  for (const [path, decision] of [
    ['/plugin/guide/asking.md', 'allow'],
    [`${data}/my-settings.json`, 'allow'],
    [`${data}/works/shop/reports/a1.1.md`, 'allow'],
    [`${data}/approvals.json`, 'ask'],
    [`${other}/work.json`, 'ask'],
    ['/plugin/guide/way-out/private.txt', 'ask'],
    ['/home/ada/private.txt', 'ask'],
    ['guide/asking.md', 'ask'],
    // Nothing is there, so where it leads cannot be told.
    ['/plugin/guide/gone.md', 'ask'],
  ] as const) {
    expect([path, await verdictOf($, checkOf('Read', { file_path: path }, 'a1'))]).toEqual([path, decision])
  }
  const page = checkOf('Read', { file_path: '/plugin/guide/asking.md' })
  expect(await verdictOf($, checkOf('Grep', { path: '/plugin/guide', pattern: 'x' }))).toBe('allow')
  expect(await verdictOf($, page, { decision: 'ask', rule: 'Read(//plugin/**)' })).toBe('ask')
  expect(await verdictOf($, page, { decision: 'deny' })).toBe('deny')
})

test("an agent may bring its own copy to a commit, by that one command alone, unless a rule of the person's asks", async () => {
  const { $ } = makeCaller()
  const inside = (cwd: string) => standIn($, { session: { cwd: () => Promise.resolve(cwd) } })
  const step = 'git checkout --detach 0123abc'
  const on = (command: string, agentId: string | undefined = 'a1', more = {}) => checkOf('Bash', { command, ...more }, agentId)
  expect(await verdictOf(inside(copy), on(step))).toBe('allow')
  expect(await verdictOf(inside(copy.replaceAll('/', '\\')), checkOf('PowerShell', { command: step }, 'a1'))).toBe('allow')
  for (const e of [
    on(`${step} && rm -rf .`),
    on('git checkout --detach main'),
    on('git checkout --detach --force 0123abc'),
    on(step, 'a1', { dangerouslyDisableSandbox: true }),
    checkOf('Bash', { command: step }),
  ]) {
    expect([e, await verdictOf(inside(copy), e)]).toEqual([e, 'ask'])
  }
  expect(await verdictOf(inside('/shop'), on(step))).toBe('ask')
  expect(await verdictOf(inside(copy), on(step), { decision: 'ask', rule: 'Bash(git checkout:*)' })).toBe('ask')
})
