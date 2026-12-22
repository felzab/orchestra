import { expect, test } from 'claude-code/testing'
import type { FaultReport } from '../mod/core/fault.ts'
import { cacheFiles, dataFiles } from '../mod/core/files.ts'
import { amendmentsFile, ledgerFolder, policiesFolder, workFile, workFolder, writtenFolder } from '../mod/core/paths.ts'
import {
  asAmendment,
  asHeld,
  asStarted,
  asHelper,
  asIssue,
  asIssueDraft,
  asLedgerLine,
  asLeftBySetUp,
  asLogLine,
  asPlan,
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
  Amendment,
  GivenReport,
  Held,
  Helper,
  Issue,
  IssueDraft,
  LedgerChange,
  LedgerClose,
  LedgerLine,
  LedgerOpen,
  LeftBySetUp,
  LogFields,
  LogLine,
  Plan,
  Policy,
  Ruling,
  Started,
  UnstructuredReport,
  WaitingEntry,
  Work,
  WrittenThing,
} from '../mod/core/records.ts'
import type { Form, JsonObject, JsonValue, Read, Scope } from '../mod/core/types.ts'
import { appendLine, changeJson, readEntries, readLines, writeJson } from '../mod/io/store.ts'
import { makeEngine } from './engine.ts'

const at = '2026-01-02T03:04:05+01:00'

// One value for each file, with every field it can have. An object whose fields are free is empty here.

const policy: Required<Policy> = {
  id: '20260102T030405Z-0a1b2c3d',
  words: 'Never send a mail.',
  question: 'May I send the mail?',
  argument: 'It cannot be taken back.',
  work: 'shop',
  at,
  workspace: '/shop',
  digest: 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
}
const written: Required<WrittenThing> = {
  kind: 'projectConfig',
  target: '/shop/.claude/orchestra/config.json',
  value: 'gate',
  work: 'shop',
  session: 'shop-1',
  at,
  takenBack: at,
}
const waiting: Required<WaitingEntry> = {
  id: 'L-1',
  at,
  kind: 'action',
  text: 'Publish the page.',
  holder: 'person',
  trigger: 'landed:TILL',
  agent: 'TILL',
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
  payload: {},
  around: {},
}
const issue: Required<Issue> = {
  signature: '0123456789ab',
  count: 2,
  firstSeen: at,
  lastSeen: at,
  report,
  filed: 'draft',
}
const draft: Required<IssueDraft> = { kind: 'wish', title: 'wish: a shorter list', sections: {} }
const work: Work = {
  format: 1,
  name: 'shop',
  kind: 'build',
  workspace: '/shop',
  remote: 'https://example.com/shop.git',
  capabilities: { git: true, remote: true, publish: true, browser: true, gh: true },
  pluginVersion: '1.0.0',
  createdAt: at,
  confirmed: at,
  sentOn: { reason: 'git', at },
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
      way: 'small',
      wayReason: 'One file changes.',
      changedLinesAtOpen: 0,
      stoppedAt: at,
      isSwitching: true,
      isBranchOurs: true,
      beganAt: '0123abc',
      carried: ['src/price.ts'],
      sweptAt: at,
    },
  ],
}
const plan: Required<Plan> = {
  format: 1,
  sessions: [
    {
      number: 1,
      name: 'shop-1',
      state: 'planned',
      specification: 'specs/shop-1.md',
      preconditions: [
        { text: 'The tests pass.', command: ['npm', 'test'] },
        { text: 'The page is there.', requirement: 'REQ-4' },
      ],
    },
  ],
  requirements: [
    { id: 'REQ-4', statement: 'The cart shows its total.', source: 'request 2', proof: 'by test, one cart of two' },
  ],
  items: [
    {
      id: 'S1',
      title: 'The total of the cart',
      paths: ['src/cart.ts'],
      requirements: ['REQ-4'],
      premises: [{ claim: 'Prices are in cents.', source: 'src/price.ts' }],
      expectedChangedLines: 40,
      landed: '0123abc',
    },
  ],
}
const helper: Required<Helper> = {
  name: 'CART',
  agentId: 'a1',
  type: 'writer',
  job: 'write',
  item: 'S4',
  session: 'shop-1',
  model: 'opus',
  effort: 'high',
  tree: '/shop/.claude/worktrees/agent-a1',
  branch: 'worktree-agent-a1',
  tip: '0123abc',
  rounds: 1,
  state: 'running',
  dispatchedAt: at,
  lastEventAt: at,
  report: 'reports/CART.1.md',
  created: ['/shop/.claude/worktrees/agent-a1'],
  succeeds: 'S4-BUILD',
  isSentBack: false,
  stepsBegan: at,
  landCommits: ['0123abc'],
}
const left: Required<LeftBySetUp> = {
  files: [{ path: 'generated.ts', isNew: true, size: 12, mtimeMs: 1767323045000.5 }],
}
const given: Required<GivenReport> = {
  name: 'CART',
  round: 1,
  at,
  status: 'done-with-concerns',
  summary: 'The cart shows its total.',
  done: [{ what: 'Added the total.', evidence: 'npm test, exit 0' }],
  requirements: [{ id: 'REQ-4', verdict: 'met-in-part', evidence: 'npm test', reason: 'Without taxes.' }],
  findings: [
    {
      title: 'The total ignores taxes',
      class: 'minor',
      silent: true,
      origin: 'earlier',
      place: { path: 'src/cart.ts', symbol: 'total' },
      harm: 'A bill is too low.',
      likelihood: 'Every cart with taxes.',
      checklist: 'money: each sum names its currency',
      repair: 'Add the taxes in total.',
      proof: 'grep -n tax src/cart.ts',
      unproven: false,
    },
  ],
  questions: ['Are taxes shown apart?'],
  notVerified: ['The page in a browser.'],
  wrongInBrief: ['Prices are in euros, not in cents.'],
  besides: ['The price list is old.'],
  notTested: ['A cart of a thousand items.'],
  riskiestLine: 'src/cart.ts :: total',
}
const unstructured: Required<UnstructuredReport> = {
  name: 'CART',
  round: 2,
  at,
  unstructured: 'I am done.',
  notNamed: ['REQ-4'],
}
const opened: Required<LedgerOpen> = {
  id: 'L-1',
  at,
  event: 'open',
  kind: 'action',
  text: 'Land the cart.',
  holder: 'coordinator',
  trigger: 'reported:CART',
  agent: 'CART',
}
const changed: Required<LedgerChange> = { ...opened, event: 'change' }
const closed: Required<LedgerClose> = { id: 'L-1', at, event: 'close', how: 'landed', evidence: '0123abc' }
const logged: LogLine = { at, kind: 'opened', session: 'shop-1', conversation: 'c1' }
/** What `logLine` is given for each kind whose fields the program reads again. */
const kindFields = {
  treeMade: { agentId: 'a7', path: '/trees/one', branch: 'worktree-agent-a7', commit: '0a1b2c3', isOurs: true },
  landed: {
    agent: 'CART',
    commit: '4d5e6f7',
    item: 'S1',
    paths: ['src/cart.ts'],
    steps: [{ command: 'pnpm run format', exitCode: 0 }],
  },
  undone: { landing: '4d5e6f7', revert: '8a9b0c1' },
  discarded: { agent: 'CART', branches: [{ branch: 'worktree-agent-a7', tip: '4d5e6f7' }], reason: 'Not needed.' },
  gateRan: {
    commit: '4d5e6f7',
    commands: [{ command: 'pnpm test', exitCode: 0, seconds: 7, output: '/cache/shop/shop-1/gate/1.txt' }],
  },
  ownEdit: { path: '/shop/src/cart.ts' },
} satisfies { readonly [K in 'treeMade' | 'landed' | 'undone' | 'discarded' | 'gateRan' | 'ownEdit']: LogFields<K> }
/** The fields of these lines that a file may leave empty. */
const emptyInKind = ['commit of treeMade', 'item of landed', 'commands.0.exitCode of gateRan']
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
}
const amendment: Required<Amendment> = {
  id: 'AM-1',
  at,
  requirement: 'REQ-4',
  planned: 'A page.',
  built: 'A dialog.',
  reason: 'It is read at once.',
  evidence: 'The run of the second of January.',
  decidedBy: 'coordinator',
  ruling: 3,
  specificationLines: ['REQ-4'],
  costOfReversal: 'One file.',
}

interface Case {
  readonly file: string
  readonly form: Form<unknown>
  readonly value: object
  /** The fields that read as `null` where they are `null` or missing. */
  readonly nullable: readonly string[]
  /** The fields that read as missing where they are `null` or missing. */
  readonly optional: readonly string[]
}
const ledger = '<work>/ledger/<k>.jsonl'
const cases: readonly Case[] = [
  {
    file: 'policies/<id>.json',
    form: asPolicy,
    value: policy,
    nullable: ['question', 'argument'],
    optional: ['workspace', 'digest'],
  },
  {
    file: 'written/<id>.json',
    form: asWrittenThing,
    value: written,
    nullable: ['value', 'work', 'session', 'takenBack'],
    optional: [],
  },
  {
    file: 'waiting/<workspace>/<work>-<id>.json',
    form: asWaitingEntry,
    value: waiting,
    nullable: [],
    optional: ['trigger', 'agent'],
  },
  { file: 'held/<workspace>.json', form: asHeld, value: held, nullable: ['title'], optional: [] },
  { file: 'started/<agentId>.json', form: asStarted, value: started, nullable: [], optional: [] },
  { file: 'issues/<signature>.json', form: asIssue, value: issue, nullable: ['filed'], optional: [] },
  { file: 'issues/<id>.json', form: asIssueDraft, value: draft, nullable: [], optional: [] },
  {
    file: '<work>/work.json',
    form: asWork,
    value: work,
    nullable: [
      'remote',
      ...['git', 'remote', 'publish', 'browser', 'gh'].map((name) => `capabilities.${name}`),
      'confirmed',
      'sentOn',
      'end',
      'sessions.0.branch',
      'sessions.0.base',
      'sessions.0.conversations.0.title',
      'sessions.0.end',
      'sessions.0.wayReason',
      'sessions.0.changedLinesAtOpen',
      'sessions.0.stoppedAt',
    ],
    optional: ['isSwitching', 'isBranchOurs', 'beganAt', 'carried', 'sweptAt'].map((name) => `sessions.0.${name}`),
  },
  {
    file: '<work>/plan.json',
    form: asPlan,
    value: plan,
    nullable: ['sessions.0.specification'],
    optional: ['requirements', 'items', 'items.0.expectedChangedLines', 'items.0.landed'],
  },
  {
    file: '<work>/reports/<NAME>.<round>.json',
    form: asReport,
    value: given,
    nullable: ['requirements.0.reason', 'findings.0.checklist', 'findings.0.proof'],
    optional: ['notTested', 'riskiestLine', 'findings.0.unproven'],
  },
  { file: '<work>/reports/<NAME>.<round>.json', form: asReport, value: unstructured, nullable: [], optional: [] },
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
    nullable: [],
    optional: [],
  },
  { file: ledger, form: asLedgerLine, value: opened, nullable: [], optional: ['trigger', 'agent'] },
  {
    file: ledger,
    form: asLedgerLine,
    value: changed,
    nullable: [],
    optional: ['kind', 'text', 'holder', 'trigger', 'agent'],
  },
  { file: ledger, form: asLedgerLine, value: closed, nullable: [], optional: [] },
  { file: '<work>/log/<k>.jsonl', form: asLogLine, value: logged, nullable: [], optional: [] },
  ...Object.entries(kindFields).map(([kind, fields]) => ({
    file: '<work>/log/<k>.jsonl',
    form: asLogLine,
    value: { ...logged, kind, ...fields },
    nullable: emptyInKind.filter((one) => one.endsWith(` of ${kind}`)).map((one) => one.split(' of ')[0] ?? ''),
    optional: [],
  })),
  {
    file: '<work>/rulings.jsonl',
    form: asRuling,
    value: ruling,
    nullable: ['question', 'recommended', 'withdraws', 'sets'],
    optional: [],
  },
  {
    file: '<work>/amendments.jsonl',
    form: asAmendment,
    value: amendment,
    nullable: ['ruling'],
    optional: [],
  },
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
const fits = (form: Form<unknown>, value: JsonValue): boolean => form(value).kind === 'fits'
const namesOf = (paths: readonly (readonly string[])[]): readonly string[] => paths.map((path) => path.join('.')).sort()
const sorted = (names: readonly string[]): readonly string[] => [...names].sort()

/** The ones of `tried` that a field takes. */
const taken = (form: Form<unknown>, value: object, path: string, tried: readonly JsonValue[]): readonly JsonValue[] =>
  tried.filter((one) => fits(form, changeAt(value, path.split('.'), one)))

for (const { file, form, value, nullable, optional } of cases) {
  const ofLog = 'kind' in value && form === asLogLine ? ` ${String(value.kind)}` : ''
  const name = `${file}${ofLog}${'event' in value ? ` ${String(value.event)}` : ''}${'unstructured' in value ? ' unstructured' : ''}`
  const fields = fieldsOf(plain(value))

  test(`${name}: the form hands on the value with every field it can have`, () => {
    const given = plain(value)
    const read = form(given)
    expect(read).toEqual({ kind: 'fits', value: given })
  })

  test(`${name}: a field that is null reads as one that is missing, and only the named ones may be either`, () => {
    for (const path of fields) {
      const field = path.join('.')
      const isNullable = nullable.includes(field)
      for (const empty of [null, undefined]) {
        const read = form(changeAt(value, path, empty))
        const fitting = { kind: 'fits', value: changeAt(value, path, isNullable ? null : undefined) }
        const expected = isNullable || optional.includes(field) ? fitting : { kind: 'misfit' }
        expect({ field, empty, read }).toMatchObject({ field, empty, read: expected })
        if (read.kind === 'fits') expect(read).toEqual(fitting)
      }
    }
  })

  test(`${name}: a field of another kind is refused`, () => {
    const another = (path: readonly string[]): JsonValue => (Array.isArray(valueAt(value, path)) ? 7 : [])
    const ofAnyKind = fields.filter((path) => fits(form, changeAt(value, path, another(path))))
    expect(namesOf(ofAnyKind)).toEqual(file === 'written/<id>.json' ? ['value'] : [])
  })

  const times = fields.filter((path) => [at, '2030-01-01T00:00:00.000Z'].includes(valueAt(value, path) as string))
  if (times.length > 0) {
    test(`${name}: a time that cannot be compared is refused`, () => {
      expect(namesOf(times.filter((path) => fits(form, changeAt(value, path, 'yesterday'))))).toEqual([])
    })
  }

  test(`${name}: a field a later orchestra added is handed on at every depth`, () => {
    const objects = [[], ...fields].filter((path) => isObject(valueAt(value, path)))
    for (const path of objects) {
      const later = changeAt(value, [...path, 'addedLater'], { by: '1.4.0' })
      expect(form(later)).toEqual({ kind: 'fits', value: later })
    }
  })
}

test('each file of JSON has a schema, but for those another file or a later session describes', () => {
  const elsewhere = ['my-settings.json', '<work>/asked/<page>.json']
  const json = [...dataFiles, ...cacheFiles].filter((file) => /\.jsonl?$/.test(file) && !elsewhere.includes(file))
  expect(sorted(Object.keys(fileSchemas))).toEqual(sorted(json))
  expect(sorted([...new Set(cases.map((one) => one.file))])).toEqual(sorted(json))
})

test('a field with a list of words takes those and no other', () => {
  const ends = ['done', 'stopped', 'paused']
  expect(taken(asWork, work, 'end.how', ends)).toEqual(['done', 'stopped'])
  const kinds = ['build', 'research', 'question', 'review', 'plan']
  expect(taken(asWork, work, 'kind', [...kinds, 'other'])).toEqual(kinds)
  const reasons = ['git', 'outerRepository']
  expect(taken(asWork, work, 'sentOn.reason', [...reasons, 'other'])).toEqual(reasons)
  expect(taken(asWork, work, 'sessions.0.way', ['small', 'full', 'other'])).toEqual(['small', 'full'])
  const planned = ['planned', 'running', 'ended', 'dropped']
  expect(taken(asPlan, plan, 'sessions.0.state', [...planned, 'other'])).toEqual(planned)
  const states = ['dispatched', 'running', 'reported', 'ended', 'failed', 'stopped']
  expect(taken(asHelper, helper, 'state', [...states, 'other'])).toEqual(states)
  const statuses = ['done', 'done-with-concerns', 'needs-answer']
  expect(taken(asReport, given, 'status', [...statuses, 'other'])).toEqual(statuses)
  const verdicts = ['met', 'met-in-part', 'not-met', 'built-differently']
  expect(taken(asReport, given, 'requirements.0.verdict', [...verdicts, 'not-named'])).toEqual(verdicts)
  const classes = ['important', 'minor', 'optional']
  expect(taken(asReport, given, 'findings.0.class', [...classes, 'defect'])).toEqual(classes)
  const origins = ['this-change', 'earlier']
  expect(taken(asReport, given, 'findings.0.origin', [...origins, 'other'])).toEqual(origins)
  const reaches = ['question', 'session', 'work']
  expect(taken(asRuling, ruling, 'reach', [...reaches, 'other'])).toEqual(reaches)
  expect(taken(asRuling, ruling, 'source', ['dialog', 'chat', 'page', 'other'])).toEqual(['dialog', 'chat', 'page'])
})

test('a thing orchestra made outside its folders is of one of eight kinds', () => {
  expect(writtenKinds).toHaveLength(8)
  expect(taken(asWrittenThing, written, 'kind', [...writtenKinds, 'other'])).toEqual([...writtenKinds])
})

test("an agent's effort is a word or a number, as Claude Code gives it", () => {
  expect(taken(asHelper, helper, 'effort', ['high', 32_000, true])).toEqual(['high', 32_000])
})

test('a number outside its range is refused', () => {
  expect(taken(asIssue, issue, 'count', [0, 1])).toEqual([1])
  expect(taken(asWork, work, 'sessions.0.number', [0, 1, 1.5])).toEqual([1])
  expect(taken(asWork, work, 'sessions.0.changedLinesAtOpen', [-1, 0])).toEqual([0])
})

test('an id that the next one could not be counted from is refused', () => {
  expect(taken(asLedgerLine, opened, 'id', ['L-12', 'L-0', 'L-1a', '12'])).toEqual(['L-12'])
  expect(taken(asAmendment, amendment, 'id', ['AM-12', 'AM-0', '12'])).toEqual(['AM-12'])
  expect(taken(asPlan, plan, 'items.0.id', ['S12', 'S0', 'S-1', '12'])).toEqual(['S12'])
  const requirements = ['REQ-12', 'REQ-0', 'REQ12', '12']
  expect(taken(asPlan, plan, 'requirements.0.id', requirements)).toEqual(['REQ-12'])
  expect(taken(asPlan, plan, 'items.0.requirements.0', requirements)).toEqual(['REQ-12'])
})

test('a line of a kind that is read again is told from the others, and one that lacks a field is named', () => {
  const lines = [logged, ...Object.entries(kindFields).map(([kind, fields]) => ({ ...logged, kind, ...fields }))]
  const read = lines.map((line) => asLogLine(plain(line))).flatMap((one) => (one.kind === 'fits' ? [one.value] : []))
  const commits: readonly string[] = read.filter((line) => isOfKind(line, 'landed')).map(({ commit }) => commit)
  expect([read.length, commits]).toEqual([7, ['4d5e6f7']])
  expect(reasonOf(asLogLine({ ...plain(logged), kind: 'landed' }))).toContain('"agent" is missing')
})

test('an item whose line count is negative is named', () => {
  expect(reasonOf(asPlan(changeAt(plan, ['items', '0', 'expectedChangedLines'], -1)))).toContain(
    'items[0].expectedChangedLines',
  )
})

test('a report without wrongInBrief is named, and an unstructured one needs its text alone', () => {
  expect(reasonOf(asReport(changeAt(given, ['wrongInBrief'], undefined)))).toContain('"wrongInBrief" is missing')
  expect(reasonOf(asReport(changeAt(unstructured, ['unstructured'], 7)))).toContain('"unstructured"')
})

test('a work or a plan of a later format is named as newer with its version, whatever else it holds', () => {
  const sentence = 'This work was written by orchestra 1.4.0. Update orchestra to go on with it.'
  const newer = { kind: 'misfit', cause: 'newer', reason: sentence }
  expect(asWork({ format: 2, pluginVersion: '1.4.0' })).toEqual(newer)
  expect(asWork({ ...plain(work), format: 2, pluginVersion: '1.4.0' })).toEqual(newer)
  expect(asPlan({ format: 2, pluginVersion: '1.4.0', sessions: 'elsewhere' })).toEqual(newer)
  expect(asPlan({ format: 2 })).toEqual({
    ...newer,
    reason: 'This work was written by a later orchestra. Update orchestra to go on with it.',
  })
})

test('a work without a format this orchestra knows is broken, and so is what is no object', () => {
  for (const format of [0, '2', null, undefined]) {
    expect(asWork(changeAt(work, ['format'], format))).toMatchObject({ kind: 'misfit', cause: 'broken' })
  }
  for (const value of [null, [], 'work', 2]) expect(asWork(value)).toMatchObject({ kind: 'misfit', cause: 'broken' })
})

test('what does not fit is named by its field', () => {
  expect(reasonOf(asWork(changeAt(work, ['sessions', '0', 'way'], 'other')))).toContain('way')
})

test('a wrong time or id is refused in words that show a right one', () => {
  const time = 'a time such as 2026-01-02T03:04:05+01:00'
  expect(reasonOf(asWork(changeAt(work, ['createdAt'], 'yesterday')))).toBe(`"createdAt" takes ${time}`)
  expect(reasonOf(asWork(changeAt(work, ['confirmed'], 'yesterday')))).toBe(`"confirmed" takes ${time} or null`)
  expect(reasonOf(asLedgerLine(changeAt(opened, ['id'], '7')))).toBe('"id" takes an id such as L-7')
  expect(reasonOf(asAmendment(changeAt(amendment, ['id'], '7')))).toBe('"id" takes an id such as AM-7')
})

test('a precondition is an object with a command or a requirement, and says so where it is not', () => {
  const given = (precondition: JsonValue) =>
    reasonOf(asPlan(changeAt(plan, ['sessions', '0', 'preconditions', '1'], precondition)))
  for (const other of ['The tests pass.', 7, null, []]) {
    expect(given(other)).toBe('"sessions[0].preconditions[1]" takes an object')
  }
  const neither = '"sessions[0].preconditions[1]" needs a "command" or a "requirement"'
  expect(given({ text: 'The tests pass.' })).toBe(neither)
  expect(given({ text: 'The tests pass.', comand: ['npm', 'test'] })).toBe(neither)
  expect(given({ text: 'The tests pass.', command: null, requirement: null })).toBe(neither)
  expect(given({ text: 'The tests pass.', command: [] })).toContain('at least 1 entry')
  expect(given({ text: 'The tests pass.', command: ['npm', 'test'], requirement: null })).toBe('')
})

test('a line of the ledger with an event nobody knows is refused with the three there are', () => {
  for (const event of ['closed', null, undefined]) {
    const reason = reasonOf(asLedgerLine(changeAt(closed, ['event'], event)))
    expect(reason).toContain('"event"')
    expect(reason).toContain('open, change or close')
  }
  expect(reasonOf(asLedgerLine(null))).toBe('the value takes an object')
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

const roots = { data: '/data/orchestra', cache: '/cache/orchestra', passedOver: [] }
const makeScope = (): Scope => ({
  place: { conversation: 'this-conversation', workspace: '/shop', workspaceKey: '0123456789abcdef', roots },
  signal: new AbortController().signal,
  patience: { msLeft: 30_000 },
  whatBars: () => Promise.resolve(null),
})
const shop = workFolder(roots, 'shop')

test('a stored yes written by hand is read', async () => {
  const file = `${policiesFolder(roots)}/${policy.id}.json`
  const { $ } = makeEngine({ files: { [file]: JSON.stringify(policy) } })
  const read = await readEntries($, policiesFolder(roots), asPolicy)
  expect(read).toEqual({ items: [{ id: policy.id, value: policy }], unreadable: [] })
})

test('one thing of each kind is written down and read back', async () => {
  const { $ } = makeEngine()
  const scope = makeScope()
  for (const kind of writtenKinds) {
    const file = `${writtenFolder(roots)}/${kind}.json`
    expect(await writeJson($, scope, file, { ...written, kind })).toEqual({ kind: 'written' })
  }
  const { items, unreadable } = await readEntries($, writtenFolder(roots), asWrittenThing)
  expect(sorted(items.map((item) => item.value.kind))).toEqual(sorted(writtenKinds))
  expect(unreadable).toEqual([])
})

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

test('an entry of a kind that only a later release knows stands open beside the others', async () => {
  const { $ } = makeEngine()
  for (const [id, kind] of [
    ['L-1', 'finding'],
    ['L-2', 'of-a-later-release'],
  ] as const) {
    await appendLine($, makeScope(), ledgerFolder(shop), { ...plain(opened), id, kind })
  }
  const { items, unreadable } = await readLines($, ledgerFolder(shop), asLedgerLine)
  expect(openEntries(items).map((entry) => [entry.id, entry.kind])).toEqual([
    ['L-1', 'finding'],
    ['L-2', 'of-a-later-release'],
  ])
  expect(unreadable).toEqual([])
})

test('a deviation is read back as it was written', async () => {
  const { $ } = makeEngine()
  await appendLine($, makeScope(), amendmentsFile(shop), plain(amendment))
  const read = await readLines($, amendmentsFile(shop), asAmendment)
  expect(read).toEqual({ items: [amendment], unreadable: [] })
})
