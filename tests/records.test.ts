import { expect, test } from 'claude-code/testing'
import type { FaultReport } from '../mod/core/fault.ts'
import { cacheFiles, dataFiles } from '../mod/core/files.ts'
import { workFile, workFolder } from '../mod/core/paths.ts'
import {
  asAmendment,
  asAsked,
  asHeld,
  asStarted,
  asHelper,
  asIssue,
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
  SessionStage,
  Started,
  UnstructuredReport,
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
  words: 'Never send a mail.',
  question: 'May I send the mail?',
  argument: 'It cannot be taken back.',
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
/** What an entry of the ledger can hold beside what it always has, but for `askedAt`, `leaves`, `class`, `item`, `mendedAs` and `ruling`. */
const besideEntry = {
  trigger: 'reported:CART',
  agent: 'CART',
  options: ['Yes', 'No'],
  recommended: 'Yes',
  about: ['L-3'],
  calls: ['fix L-3'],
  note: 'It costs nothing.',
  classBy: 'S1-CHECK 1',
  harm: 'A bill is too low.',
  likelihood: 'Every cart with taxes.',
  proof: 'grep -n tax src/cart.ts',
  stage: 'slice',
  requirement: 'REQ-4',
  repair: 1,
  from: 'S1-BUILD 1 F3',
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
  leaves: 'No',
  item: 'S1',
  mendedAs: 'One line in the readme.',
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
const stage: Required<SessionStage> = {
  stage: 'whole',
  number: 1,
  item: 'S9',
  commit: '0123abc',
  base: '0a1b2c3',
  tree: 'worktree',
  readers: ['S9-READ', 'S9-READ-2'],
  further: [{ name: 'S9-READ-2', of: 'S9-READ' }],
  fixes: 1,
  endedAt: at,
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
      stages: [stage],
    },
  ],
  away: { since: at, told: ['waits'] },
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
      builds: 'The cart.',
      buys: 'People can order.',
      costs: 'Two agents.',
    },
  ],
  requirements: [
    {
      id: 'REQ-4',
      statement: 'The cart shows its total.',
      source: 'sentence 2',
      proof: 'by test, one cart of two',
      kind: 'test',
      needs: ['REQ-3'],
      session: 'shop-1',
      carried: { holder: 'shop-2', ruling: 3 },
      dropped: { ruling: 4 },
      notBuilt: 'AM-1',
      evidence: [{ at, kind: 'test', what: 'npm test', result: '0', commit: '0123abc', landing: '0123abc' }],
    },
  ],
  items: [
    {
      id: 'S1',
      title: 'The total of the cart',
      paths: ['src/cart.ts'],
      requirements: ['REQ-4'],
      premises: [{ claim: 'Prices are in cents.', source: 'src/price.ts' }],
      landed: '0123abc',
      after: ['S2'],
      dropped: 'It is in S2 now.',
      stage: 'whole',
      tier: 'high',
      face: true,
      flows: ['ordering'],
    },
  ],
  context: [1, 'ruling 2'],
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
  rounds: 1,
  state: 'running',
  dispatchedAt: at,
  lastEventAt: at,
  report: 'reports/CART.1.md',
  created: ['/shop/.claude/worktrees/agent-a1'],
  succeeds: 'S4-BUILD',
  isSentBack: false,
  isCompacted: false,
  stepsBegan: at,
  landCommits: ['0123abc'],
  keptAt: at,
  use: 0.42,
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
  requirements: [{ id: 'REQ-4', verdict: 'met-in-part', evidence: 'npm test' }],
  findings: [
    {
      title: 'The total ignores taxes',
      class: 'minor',
      place: { path: 'src/cart.ts', symbol: 'total' },
      harm: 'A bill is too low.',
      likelihood: 'Every cart with taxes.',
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
  stage: 'slice',
  commit: '0123abc',
  evidenceHolds: [{ id: 'REQ-4', holds: true, reason: 'The test was red without the line.' }],
  verdicts: [{ entry: 'L-3', verdict: 'corrected', class: 'minor', proof: 'src/cart.ts adds the taxes.' }],
  reread: [{ entry: 'L-3', state: 'closed', evidence: 'npm test, exit 0' }],
  checks: [{ check: 'npm test', exitCode: 0 }],
  unread: [{ what: 'src/price.ts', left: 'All of it.' }],
}
const unstructured: Required<UnstructuredReport> = {
  name: 'CART',
  round: 2,
  at,
  unstructured: 'I am done.',
  stage: 'slice',
  commit: '0123abc',
}
/** Without the six fields whose `null` stands in a change, as tests/ledger.test.ts shows. */
const changed: Omit<Required<LedgerChange>, 'askedAt' | 'leaves' | 'class' | 'item' | 'mendedAs' | 'ruling'> = {
  id: 'L-1',
  at,
  event: 'change',
  kind: 'action',
  text: 'Land the cart.',
  holder: 'coordinator',
  ...besideEntry,
}
const opened: Required<LedgerOpen> = { ...changed, event: 'open', askedAt: at, leaves: 'No', class: 'minor', item: 'S1', mendedAs: 'One line in the readme.', ruling: 3 }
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
    notRun: ['pnpm e2e'],
  },
  notLanded: { agent: 'CART' },
  ownEdit: { path: '/shop/src/cart.ts' },
  heldPrompt: { tool: 'Bash', about: 'npm publish', agent: 'CART' },
  away: { isOn: true },
  judged: { agent: 'CART', round: 1, verdict: 'sent-back', reason: 'The total is wrong.' },
  noted: { number: 2, note: 'mishap', text: 'A test was red for an hour.', job: 'build', replaces: 1 },
  ending: { step: 'note', words: 'Go on.' },
  counted: { minutes: 90, agents: 31, parts: 7 },
  toldEnd: { end: at, parts: 7, as: ['week'] },
  weekFull: { stop: 98, hasExtra: false },
  savings: { why: 'grown', agents: 31 },
  waste: { sign: 'dear', job: 'build', parts: 31 },
} satisfies {
  readonly [
    K in
      | 'treeMade'
      | 'landed'
      | 'notLanded'
      | 'undone'
      | 'discarded'
      | 'gateRan'
      | 'ownEdit'
      | 'heldPrompt'
      | 'away'
      | 'judged'
      | 'noted'
      | 'ending'
      | 'counted'
      | 'toldEnd'
      | 'weekFull'
      | 'savings'
      | 'waste'
  ]: LogFields<K>
}
/** The fields of these lines that read as `null` where a file leaves them empty, and those that read as missing. */
const emptyInKind = [
  'commit of treeMade',
  'agent of landed',
  'item of landed',
  'commands.0.exitCode of gateRan',
  'agent of heldPrompt',
  'reason of judged',
  'job of waste',
]
const missingInKind = ['notRun of gateRan', 'job of noted', 'replaces of noted']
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
const amendment: Required<Amendment> = {
  id: 'AM-1',
  at,
  changes: [
    {
      requirement: 'REQ-4',
      planned: { statement: 'A page.', proof: 'by test' },
      built: { statement: 'A dialog.', proof: 'by test' },
      added: false,
      notBuilt: false,
      dropped: false,
    },
  ],
  reason: 'It is read at once.',
  evidence: 'The run of the second of January.',
  decidedBy: 'coordinator',
  ruling: 3,
  specificationLines: ['REQ-4'],
  costOfReversal: 'One file.',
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
    nullable: ['question', 'argument'],
    optional: ['workspace', 'digest'],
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
    optional: [...Object.keys(besideEntry), 'askedAt', 'leaves', 'class', 'item', 'mendedAs', 'ruling'],
  },
  { file: 'held/<workspace>.json', form: asHeld, value: held, nullable: ['title'] },
  { file: 'started/<agentId>.json', form: asStarted, value: started },
  { file: 'issues/<signature>.json', form: asIssue, value: issue, optional: ['isShown', 'newer'] },
  {
    file: '<work>/work.json',
    form: asWork,
    value: work,
    nullable: [
      ...['commit', 'base', 'tree'].map((name) => `sessions.0.stages.0.${name}`),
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
      ...['isSwitching', 'isBranchOurs', 'beganAt', 'carried', 'sweptAt', 'mayUseCredits', 'stages'].map(
        (name) => `sessions.0.${name}`,
      ),
      ...['further', 'fixes', 'endedAt'].map((name) => `sessions.0.stages.0.${name}`),
      'away',
      'away.told',
    ],
  },
  {
    file: '<work>/plan.json',
    form: asPlan,
    value: plan,
    nullable: [
      'sessions.0.specification',
      'requirements.0.carried.ruling',
      'requirements.0.evidence.0.commit',
      'requirements.0.evidence.0.landing',
    ],
    optional: [
      ...['requirements', 'items', 'context'],
      ...['builds', 'buys', 'costs'].map((name) => `sessions.0.${name}`),
      ...['needs', 'session', 'carried', 'dropped', 'notBuilt', 'evidence'].map(
        (name) => `requirements.0.${name}`,
      ),
      ...['landed', 'after', 'dropped', 'stage', 'tier', 'face', 'flows'].map((name) => `items.0.${name}`),
    ],
  },
  {
    file: '<work>/reports/<NAME>.<round>.json',
    form: asReport,
    value: given,
    nullable: ['findings.0.proof'],
    optional: [
      ...['notTested', 'riskiestLine', 'findings.0.unproven', 'verdicts.0.class', 'stage', 'commit'],
      ...['evidenceHolds', 'verdicts', 'reread', 'checks', 'unread'],
    ],
  },
  { file: '<work>/reports/<NAME>.<round>.json', form: asReport, value: unstructured, optional: ['stage', 'commit'] },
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
  { file: ledger, form: asLedgerLine, value: opened, optional: [...Object.keys(besideEntry), 'askedAt', 'leaves', 'class', 'item', 'mendedAs', 'ruling'] },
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
  {
    file: '<work>/amendments.jsonl',
    form: asAmendment,
    value: amendment,
    nullable: ['ruling', 'changes.0.planned', 'changes.0.built'],
    optional: ['added', 'notBuilt', 'dropped'].map((name) => `changes.0.${name}`),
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
      [asAmendment, amendment, 'id', ['AM-12'], ['AM-0', '12']],
      [asPlan, plan, 'items.0.id', ['S12'], ['S0', 'S-1', '12']],
      [asPlan, plan, 'requirements.0.id', ['REQ-12'], ['REQ-0', 'REQ12', '12']],
      [asPlan, plan, 'items.0.requirements.0', ['REQ-12'], ['REQ-0', 'REQ12', '12']],
      [asPlan, plan, 'context.0', [3, 'ruling 3'], [0, 'ruling 0', '3']],
      [asPlan, plan, 'requirements.0.kind', ['test', 'command', 'driven', 'evaluation', 'reading', 'look'], ['other']],
      [asLedgerLine, opened, 'class', ['important', 'minor', 'optional'], ['other']],
    ]
  for (const [form, value, path, fitting, other] of fields) {
    const taken = [...fitting, ...other].filter((one) => takes(form, value, path, one))
    expect({ path, taken }).toEqual({ path, taken: fitting })
  }
})

test('a line of a kind that is read again is told from the others', () => {
  const landed = { ...logged, kind: 'landed', ...kindFields.landed }
  const commits: readonly string[] = [logged, landed]
    .filter((line) => isOfKind(line, 'landed'))
    .map(({ commit }) => commit)
  expect(commits).toEqual(['4d5e6f7'])
})

test('a work or a plan of a later format is named as newer with its version, and any other misfit as broken', () => {
  const newer = { kind: 'misfit', cause: 'newer' }
  const sentence = 'This work was written by orchestra 1.4.0. Update orchestra to go on with it.'
  expect(asWork({ format: 2, pluginVersion: '1.4.0' })).toEqual({ ...newer, reason: sentence })
  expect(asPlan({ format: 2, sessions: 'elsewhere' })).toEqual({
    ...newer,
    reason: 'This work was written by a later orchestra. Update orchestra to go on with it.',
  })
  for (const value of [{ ...plain(work), format: 0 }, { ...plain(work), format: '2' }, null, []]) {
    expect(asWork(value)).toMatchObject({ kind: 'misfit', cause: 'broken' })
  }
})

test('a wrong time or id is refused in words that show a right one', () => {
  const time = '"createdAt" takes a time such as 2026-01-02T03:04:05+01:00'
  expect(reasonOf(asWork(changeAt(work, ['createdAt'], 'yesterday')))).toBe(time)
  expect(reasonOf(asLedgerLine(changeAt(opened, ['id'], '7')))).toBe('"id" takes an id such as L-7')
  expect(reasonOf(asAmendment(changeAt(amendment, ['id'], '7')))).toBe('"id" takes an id such as AM-7')
})

test('a precondition has a command or a requirement, and says so where it has neither', () => {
  const given = (precondition: JsonValue) =>
    reasonOf(asPlan(changeAt(plan, ['sessions', '0', 'preconditions', '1'], precondition)))
  const neither = '"sessions[0].preconditions[1]" needs a "command" or a "requirement"'
  expect(given({ text: 'The tests pass.', comand: ['npm', 'test'] })).toBe(neither)
  expect(given({ text: 'The tests pass.', command: null, requirement: null })).toBe(neither)
  expect(given({ text: 'The tests pass.', command: [] })).toContain('at least 1 entry')
  expect(given({ text: 'The tests pass.', command: ['npm', 'test'], requirement: null })).toBe('')
})

test('a line of the ledger with an event nobody knows is refused with the three there are', () => {
  for (const event of ['closed', undefined]) {
    expect(reasonOf(asLedgerLine(changeAt(closed, ['event'], event)))).toContain('open, change or close')
  }
})

test('what does not fit is named for the event of its line alone, and for the form of its report', () => {
  expect(reasonOf(asLedgerLine(changeAt(closed, ['how'], undefined)))).toBe('"how" is missing; it takes a text')
  expect(reasonOf(asReport(changeAt(unstructured, ['unstructured'], 7)))).toBe('"unstructured" takes a text')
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
