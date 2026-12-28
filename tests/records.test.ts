import { expect, test } from 'claude-code/testing'
import type { FaultReport } from '../mod/core/fault.ts'
import { cacheFiles, dataFiles } from '../mod/core/files.ts'
import { workFile, workFolder } from '../mod/core/paths.ts'
import {
  asAsked,
  asHeld,
  asStarted,
  asHelper,
  asIssue,
  asLedgerLine,
  asLeftBySetUp,
  asLogLine,
  asPolicy,
  asReport,
  asRuling,
  asWaitingEntry,
  asWork,
  asWrittenThing,
  fileSchemas,
  isOfKind,
  openEntries,
  readByHand,
  writtenKinds,
} from '../mod/core/records.ts'
import type {
  Held,
  Helper,
  Issue,
  LedgerChange,
  LedgerClose,
  LedgerLine,
  LedgerOpen,
  LeftBySetUp,
  LogFields,
  LogLine,
  Policy,
  Report,
  Ruling,
  Started,
  WaitingEntry,
  Work,
  WrittenThing,
} from '../mod/core/records.ts'
import type { Form, JsonObject, JsonValue, Read, Scope } from '../mod/core/types.ts'
import { changeJson } from '../mod/io/store.ts'
import { makeEngine } from './engine.ts'

const at = '2026-01-02T03:04:05+01:00'

// One value for each file, with every field it can have. An object whose fields are free is empty here.

const policy: Required<Policy> = {
  id: '20260102T030405Z-0a1b2c3d',
  words: 'Run it',
  question: 'pnpm test',
  work: 'shop',
  at,
  workspace: '/shop',
  digest: 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
}
const written: Required<WrittenThing> = {
  kind: 'gitConfig',
  target: '/shop/.git/config',
  value: 'core.autocrlf=false',
  work: 'shop',
  session: 'shop-1',
  at,
  takenBack: at,
}
/** What an entry of the ledger can hold beside what it always has, but for `askedAt`, `class` and `ruling`. */
const besideEntry = {
  trigger: 'reported:CART',
  agent: 'CART',
  options: ['Yes', 'No'],
  recommended: 'Yes',
  note: 'It costs nothing.',
} as const
const waiting: Required<WaitingEntry> = {
  id: 'L-1',
  at,
  kind: 'action',
  text: 'Publish the page.',
  holder: 'person',
  ...besideEntry,
  class: 'minor',
  askedAt: at,
  ruling: 3,
  work: 'shop',
  movedAt: at,
}
const held: Required<Held> = { conversation: 'c1', title: 'Shop', work: 'shop' }
const started: Required<Started> = {
  work: 'shop',
  name: 'S1-BUILD',
  type: 'orchestra:writer',
  session: 'shop-1',
  conversation: 'c1',
}
const report: FaultReport = {
  signature: '0123456789ab',
  versions: { plugin: '1.0.0', claudeCode: '2.1.352', system: 'linux 6' },
  where: {},
  what: {},
}
const issue: Required<Issue> = {
  signature: '0123456789ab',
  count: 2,
  firstSeen: at,
  lastSeen: at,
  report,
  isShown: true,
  newer: '1.0.1',
}
const work: Required<Work> = {
  format: 1,
  name: 'shop',
  kind: 'build',
  workspace: '/shop',
  remote: 'https://example.com/shop.git',
  pluginVersion: '1.0.0',
  createdAt: at,
  confirmed: at,
  end: { at, how: 'done' },
  sessions: [
    {
      number: 1,
      name: 'shop-1',
      branch: 'shop-1',
      base: 'main',
      conversations: [{ id: 'c1', title: 'Shop', since: at }],
      start: at,
      end: at,
      way: 'quick',
      wayReason: 'One file changes.',
      stoppedAt: at,
      isSwitching: true,
      isBranchOurs: true,
      beganAt: '0123abc',
      carried: ['src/price.ts'],
      sweptAt: at,
      mayUseCredits: true,
      nextStage: 'The members.',
    },
  ],
  away: { since: at, told: ['waits'] },
}
const helper: Required<Helper> = {
  name: 'CHECK-2',
  agentId: 'a1',
  type: 'general-purpose',
  job: 'check',
  item: 'shop-1',
  session: 'shop-1',
  model: 'opus',
  effort: 'high',
  tree: '/shop/.claude/worktrees/agent-a1',
  branch: 'worktree-agent-a1',
  rounds: 1,
  state: 'running',
  dispatchedAt: at,
  lastEventAt: at,
  report: 'reports/CHECK-2.1.md',
  created: ['/shop/.claude/worktrees/agent-a1'],
  succeeds: 'CHECK',
  keptAt: at,
  use: 0.42,
  tokens: 120_000,
}
const left: Required<LeftBySetUp> = {
  files: [{ path: 'generated.ts', isNew: true, size: 12, mtimeMs: 1767323045000.5 }],
}
const reported: Required<Report> = { name: 'CHECK', round: 2, at, commit: '0123abc', unstructured: 'Nothing is wrong.' }
/** Without the three fields whose `null` stands in a change, as tests/ledger.test.ts shows. */
const changed: Omit<Required<LedgerChange>, 'askedAt' | 'class' | 'ruling'> = {
  id: 'L-1',
  at,
  event: 'change',
  kind: 'action',
  text: 'Land the cart.',
  holder: 'coordinator',
  ...besideEntry,
}
const opened: Required<LedgerOpen> = { ...changed, event: 'open', askedAt: at, class: 'minor', ruling: 3 }
const closed: Required<LedgerClose> = { id: 'L-1', at, event: 'close', how: 'landed', evidence: '0123abc' }
const logged: LogLine = { at, kind: 'opened', session: 'shop-1', conversation: 'c1' }
/** What `logLine` is given for each kind whose fields the program reads again. */
const kindFields = {
  treeMade: { agentId: 'a7', path: '/trees/one', branch: 'worktree-agent-a7', commit: '0a1b2c3', isOurs: true },
  discarded: { agent: 'CART', branches: [{ branch: 'worktree-agent-a7', tip: '4d5e6f7' }], reason: 'Not needed.' },
  gateRan: {
    commit: '4d5e6f7',
    commands: [{ command: 'pnpm test', exitCode: 0, seconds: 7, output: '/cache/shop/shop-1/gate/1.txt' }],
    notRun: ['pnpm e2e'],
  },
  heldPrompt: { tool: 'Bash', about: 'npm publish', agent: 'CART' },
  away: { isOn: true },
  ending: { step: 'note', words: 'Go on.' },
} satisfies { readonly [K in 'treeMade' | 'discarded' | 'gateRan' | 'heldPrompt' | 'away' | 'ending']: LogFields<K> }
/** The fields of these lines that read as `null` where a file leaves them empty, and those that read as missing. */
const emptyInKind = [
  'commit of treeMade',
  'commands.0.exitCode of gateRan',
  'agent of heldPrompt',
]
const missingInKind = ['notRun of gateRan']
const ruling: Required<Ruling> = {
  number: 3,
  at,
  session: 'shop-1',
  question: 'How many rounds of fixes?',
  options: ['Two', 'Three'],
  recommended: 'Two',
  answer: 'Three this time.',
  reach: 'session',
  source: 'dialog',
  withdraws: 1,
  sets: {},
  note: 'He asked twice.',
  replaces: 2,
  page: 'colours',
  round: 1,
  item: 4,
  marked: true,
}
const asked = {
  format: 1,
  page: 'colours',
  session: 'shop-1',
  link: 'https://example.com/colours',
  rounds: [{ round: 1, at, state: 'waiting', ruling: null, items: [{}] }],
}

interface Case {
  readonly file: string
  readonly form: Form<unknown>
  readonly value: object
  /** The fields that read as `null` where they are `null` or missing. */
  readonly nullable?: readonly string[]
  /** The fields that read as missing where they are `null` or missing. */
  readonly optional?: readonly string[]
}
const ledger = '<work>/ledger/<k>.jsonl'
/** The fields that such a list names of one kind. */
const fieldsIn = (named: readonly string[], kind: string): readonly string[] =>
  named.filter((one) => one.endsWith(` of ${kind}`)).map((one) => one.split(' of ')[0] ?? '')
const cases: readonly Case[] = [
  {
    file: 'policies/<id>.json',
    form: asPolicy,
    value: policy,
  },
  {
    file: 'written/<id>.json',
    form: asWrittenThing,
    value: written,
    nullable: ['value', 'work', 'session', 'takenBack'],
  },
  {
    file: 'waiting/<workspace>/<work>-<id>.json',
    form: asWaitingEntry,
    value: waiting,
    optional: [...Object.keys(besideEntry), 'askedAt', 'class', 'ruling'],
  },
  { file: 'held/<workspace>.json', form: asHeld, value: held, nullable: ['title'] },
  { file: 'started/<agentId>.json', form: asStarted, value: started },
  { file: 'issues/<signature>.json', form: asIssue, value: issue, optional: ['isShown', 'newer'] },
  {
    file: '<work>/work.json',
    form: asWork,
    value: work,
    nullable: [
      'remote',
      'confirmed',
      'end',
      'sessions.0.branch',
      'sessions.0.base',
      'sessions.0.conversations.0.title',
      'sessions.0.end',
      'sessions.0.wayReason',
      'sessions.0.stoppedAt',
    ],
    optional: [
      ...['isSwitching', 'isBranchOurs', 'beganAt', 'carried', 'sweptAt', 'mayUseCredits', 'nextStage'].map(
        (name) => `sessions.0.${name}`,
      ),
      'away',
      'away.told',
    ],
  },
  { file: '<work>/reports/<NAME>.<round>.json', form: asReport, value: reported, optional: ['commit', 'unstructured'] },
  {
    file: '<work>/agents/<NAME>.json',
    form: asHelper,
    value: helper,
    nullable: ['report'],
    optional: Object.keys(helper).filter((name) => !['name', 'session', 'state', 'report'].includes(name)),
  },
  {
    file: '<work>/<session>/scratch/agent-<id>/set-up.json',
    form: asLeftBySetUp,
    value: left,
  },
  { file: ledger, form: asLedgerLine, value: opened, optional: [...Object.keys(besideEntry), 'askedAt', 'class', 'ruling'] },
  {
    file: ledger,
    form: asLedgerLine,
    value: changed,
    optional: ['kind', 'text', 'holder', ...Object.keys(besideEntry)],
  },
  { file: ledger, form: asLedgerLine, value: closed },
  { file: '<work>/log/<k>.jsonl', form: asLogLine, value: logged },
  ...Object.entries(kindFields).map(([kind, fields]) => ({
    file: '<work>/log/<k>.jsonl',
    form: asLogLine,
    value: { ...logged, kind, ...fields },
    nullable: fieldsIn(emptyInKind, kind),
    optional: fieldsIn(missingInKind, kind),
  })),
  {
    file: '<work>/rulings.jsonl',
    form: asRuling,
    value: ruling,
    nullable: ['question', 'recommended', 'withdraws', 'sets', 'note', 'replaces'],
    optional: ['page', 'round', 'item', 'marked'],
  },
  { file: '<work>/asked/<page>.json', form: asAsked, value: asked, nullable: ['link', 'rounds.0.ruling'] },
]

const plain = (value: object): JsonObject => JSON.parse(JSON.stringify(value)) as JsonObject
const isObject = (value: JsonValue | undefined): value is JsonObject =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** Each field in a value at every depth, by its path. */
function fieldsOf(value: JsonValue, path: readonly string[] = []): readonly (readonly string[])[] {
  if (Array.isArray(value)) return value.flatMap((item: JsonValue, index) => fieldsOf(item, [...path, String(index)]))
  if (!isObject(value)) return []
  return Object.entries(value).flatMap(([name, below]) => [[...path, name], ...fieldsOf(below, [...path, name])])
}

const valueAt = (value: object, path: readonly string[]): JsonValue | undefined =>
  path.reduce<JsonValue | undefined>((inner, step) => (inner as Record<string, JsonValue>)[step], plain(value))

/** The value with one field changed, or taken out where `to` is `undefined`. */
function changeAt(value: object, path: readonly string[], to: JsonValue | undefined): JsonValue {
  const copy = plain(value)
  let inner = copy as Record<string, JsonValue | undefined>
  for (const step of path.slice(0, -1)) inner = inner[step] as Record<string, JsonValue | undefined>
  inner[path.at(-1) ?? ''] = to
  return JSON.parse(JSON.stringify(copy)) as JsonValue
}

const reasonOf = (read: Read<unknown>): string => (read.kind === 'misfit' ? read.reason : '')

/** Whether a field at this place takes the value. */
const takes = (form: Form<unknown>, value: object, path: string, given: JsonValue): boolean =>
  form(changeAt(value, path.split('.'), given)).kind === 'fits'

/** Each case with a name that tells the forms of one file apart. */
const named = cases.map(({ nullable = [], optional = [], ...one }) => {
  const { event, kind } = plain(one.value)
  const name = [one.file, event, kind].filter((part) => typeof part === 'string').join(' ')
  return { ...one, nullable, optional, name, fields: fieldsOf(plain(one.value)) }
})

test('a field that is null reads as one that is missing, and only the named ones may be either', () => {
  for (const { name, form, value, nullable, optional, fields } of named) {
    for (const path of fields) {
      const field = path.join('.')
      const isNullable = nullable.includes(field)
      for (const empty of [null, undefined]) {
        const read = form(changeAt(value, path, empty))
        const fitting = { kind: 'fits', value: changeAt(value, path, isNullable ? null : undefined) }
        const expected = isNullable || optional.includes(field) ? fitting : { kind: 'misfit' }
        expect({ name, field, empty, read }).toMatchObject({ name, field, empty, read: expected })
        if (read.kind === 'fits') expect(read).toEqual(fitting)
      }
    }
  }
})

test('a field of another kind is refused, and so is a time that cannot be compared', () => {
  const taken = named.flatMap(({ name, form, value, fields }) =>
    fields.flatMap((path) => {
      const field = path.join('.')
      const inside = valueAt(value, path)
      const wrong = [Array.isArray(inside) ? 7 : [], ...(inside === at ? ['yesterday'] : [])]
      return wrong.filter((one) => takes(form, value, field, one)).map(() => `${name}: ${field}`)
    }),
  )
  expect(taken).toEqual(['written/<id>.json gitConfig: value'])
})

test('a value is handed on whole, with a field a later orchestra added at any depth', () => {
  for (const { name, form, value, fields } of named) {
    for (const path of [[], ...fields].filter((one) => isObject(valueAt(value, one)))) {
      const later = changeAt(value, [...path, 'addedLater'], { by: '1.4.0' })
      expect({ name, read: form(later) }).toEqual({ name, read: { kind: 'fits', value: later } })
    }
  }
})

test('each file of JSON has a schema, but for the one another file describes', () => {
  const json = [...dataFiles, ...cacheFiles].filter((file) => /\.jsonl?$/.test(file) && file !== 'my-settings.json')
  expect(Object.keys(fileSchemas).sort()).toEqual([...json].sort())
  expect([...new Set(cases.map((one) => one.file))].sort()).toEqual([...json].sort())
})

test('a word outside its list and a number outside its range are refused, and so is an id the next one could not be counted from', () => {
  const fields: readonly [Form<unknown>, object, string, fitting: readonly JsonValue[], other: readonly JsonValue[]][] =
    [
      [asIssue, issue, 'count', [1], [0]],
      [asWork, work, 'sessions.0.number', [1], [0, 1.5]],
      [asWork, work, 'sessions.0.way', ['quick', 'simple', 'thorough'], ['small', 'full']],
      [asWork, work, 'away.told.0', ['waits', 'week', 'ended'], ['other']],
      [asWrittenThing, written, 'kind', writtenKinds, ['page']],
      [asHelper, helper, 'effort', ['high', 32_000], [true]],
      [asLedgerLine, opened, 'id', ['L-12'], ['L-0', 'L-1a', '12']],
      [asLedgerLine, opened, 'class', ['important', 'minor', 'optional'], ['other']],
    ]
  for (const [form, value, path, fitting, other] of fields) {
    const taken = [...fitting, ...other].filter((one) => takes(form, value, path, one))
    expect({ path, taken }).toEqual({ path, taken: fitting })
  }
})

test('a line of a kind that is read again is told from the others', () => {
  const ran = { ...logged, kind: 'gateRan', ...kindFields.gateRan }
  const commits: readonly string[] = [logged, ran]
    .filter((line) => isOfKind(line, 'gateRan'))
    .map(({ commit }) => commit)
  expect(commits).toEqual(['4d5e6f7'])
})

test('a work of a later format is named as newer with its version, and any other misfit as broken', () => {
  const newer = { kind: 'misfit', cause: 'newer' }
  const sentence = 'This work was written by orchestra 1.4.0. Update orchestra to go on with it.'
  expect(asWork({ format: 2, pluginVersion: '1.4.0' })).toEqual({ ...newer, reason: sentence })
  expect(asWork({ format: 2, sessions: 'elsewhere' })).toEqual({
    ...newer,
    reason: 'This work was written by a later orchestra. Update orchestra to go on with it.',
  })
  for (const value of [{ ...plain(work), format: 0 }, { ...plain(work), format: '2' }, null, []]) {
    expect(asWork(value)).toMatchObject({ kind: 'misfit', cause: 'broken' })
  }
})

test('a work of a kind that an earlier version had reads as a question, which it ran as', () => {
  for (const kind of ['review', 'plan']) {
    expect(asWork({ ...plain(work), kind })).toEqual({ kind: 'fits', value: { ...work, kind: 'question' } })
  }
})

test('a wrong time or id is refused in words that show a right one', () => {
  const time = '"createdAt" takes a time such as 2026-01-02T03:04:05+01:00'
  expect(reasonOf(asWork(changeAt(work, ['createdAt'], 'yesterday')))).toBe(time)
  expect(reasonOf(asLedgerLine(changeAt(opened, ['id'], '7')))).toBe('"id" takes an id such as L-7')
})

test('a line of the ledger with an event nobody knows is refused with the three there are', () => {
  for (const event of ['closed', undefined]) {
    expect(reasonOf(asLedgerLine(changeAt(closed, ['event'], event)))).toContain('open, change or close')
  }
})

test('what does not fit is named for the event of its line alone', () => {
  expect(reasonOf(asLedgerLine(changeAt(closed, ['how'], undefined)))).toBe('"how" is missing; it takes a text')
})

test('an entry stays open over the sessions of a work until a line closes it', () => {
  const line = (fields: JsonObject): LedgerLine => {
    const read = asLedgerLine({ at, ...fields })
    if (read.kind === 'misfit') throw new Error(read.reason)
    return read.value
  }
  const open = { event: 'open', holder: 'coordinator' }
  const first = [
    line({ ...open, id: 'L-1', kind: 'finding', text: 'The total is wrong.', severity: 'high' }),
    line({ ...open, id: 'L-2', kind: 'step', text: 'Ask for the key.' }),
  ]
  const second = [
    line({ ...open, id: 'L-3', kind: 'of-a-later-release', text: 'Something new.', trigger: 'go-on' }),
    line({ id: 'L-1', event: 'change', at: '2026-01-03T03:04:05+01:00', holder: 'CART' }),
    line({ id: 'L-2', event: 'close', how: 'done', evidence: 'The key is there.' }),
  ]
  expect(openEntries([...first, ...second])).toEqual([
    { id: 'L-1', at, kind: 'finding', text: 'The total is wrong.', severity: 'high', holder: 'CART' },
    { id: 'L-3', at, kind: 'of-a-later-release', text: 'Something new.', holder: 'coordinator', trigger: 'go-on' },
  ])
})

test('each line of byhand.md is read, in its form or not', () => {
  const line = '2026-01-02T03:04:05+01:00 · close · closed L-2 · the key is there'
  expect(readByHand(`- ${line}\r\n\nclosed L-3 too\n`)).toEqual([line, 'closed L-3 too'])
})

// Written and read back by the store

const roots = { data: '/data/orchestra', cache: '/cache/orchestra' }
const makeScope = (): Scope => ({
  place: { conversation: 'this-conversation', workspace: '/shop', workspaceKey: '0123456789abcdef', roots },
  signal: new AbortController().signal,
  patience: { msLeft: 30_000 },
  whatBars: () => Promise.resolve(null),
})
const shop = workFolder(roots, 'shop')

test('a change of a work keeps what a later orchestra added, in the record of a session too', async () => {
  const [session] = work.sessions
  const later = { ...work, addedLater: 1, sessions: [{ ...session, addedLater: 2 }] }
  const { $, files } = makeEngine({ files: { [workFile(shop)]: JSON.stringify(later) } })
  const answer = await changeJson($, makeScope(), workFile(shop), asWork, (old) =>
    old === null ? null : { sessions: old.sessions.map((one) => ({ ...one, branch: 'shop-1b' })) },
  )
  expect(answer).toEqual({ kind: 'written' })
  expect(JSON.parse(files.get(workFile(shop)) ?? '')).toEqual({
    ...later,
    sessions: [{ ...session, addedLater: 2, branch: 'shop-1b' }],
  })
})
