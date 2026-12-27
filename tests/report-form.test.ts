import { expect, test } from 'claude-code/testing'
import { type Job, jobs, typeOf } from '../mod/core/jobs.ts'
import { allowedBy } from '../mod/core/json-schema.ts'
import { reportFile, reportPage, workFile, workFolder } from '../mod/core/paths.ts'
import { type GivenReport, reportFields, type Stage, stages, type Work } from '../mod/core/records.ts'
import { checkReport, type Filer, renderReport, reportInput } from '../mod/core/report.ts'
import type { JsonObject, JsonValue, Scope } from '../mod/core/types.ts'
import { findUnreadable } from '../mod/io/health.ts'
import { fieldTexts } from '../mod/text/fields.ts'
import { reportTexts } from '../mod/text/report.ts'
import { makeEngine } from './engine.ts'

const roots = { data: '/data/orchestra', cache: '/cache/orchestra', passedOver: [] }
const shop = workFolder(roots, 'shop')

const scope: Scope = {
  place: { conversation: 'this-conversation', workspace: '/home/me/shop', workspaceKey: '0123456789abcdef', roots },
  signal: new AbortController().signal,
  patience: { msLeft: 0 },
  whatBars: () => Promise.resolve(null),
}

const work: Work = {
  format: 1,
  name: 'shop',
  kind: 'build',
  workspace: '/home/me/shop',
  remote: null,
  pluginVersion: '1.0.0',
  createdAt: '2026-01-02T03:04:05+00:00',
  confirmed: null,
  end: null,
  sessions: [],
}

/** A writer's report with something in every field. No other field holds the digit of its round. */
const report: GivenReport = {
  name: 'S7-BUILD',
  round: 8,
  at: '2026-01-02T05:06:07+00:00',
  status: 'done-with-concerns',
  summary: 'The cart keeps its items across a reload.',
  done: [{ what: 'Stored the cart in the session', evidence: 'pnpm test cart exited 0' }],
  requirements: [
    { id: 'REQ-3', verdict: 'met', evidence: 'tests/cart.test.ts passes' },
    { id: 'REQ-4', verdict: 'met-in-part', evidence: 'a guest keeps it' },
  ],
  findings: [
    {
      title: 'The total rounds each line before it adds',
      class: 'minor',
      place: { path: 'src/cart.ts', symbol: 'totalOf' },
      harm: 'A total can be off by a cent',
      likelihood: 'One basket in a hundred',
      repair: 'Sum in cents and round once',
      proof: 'node -e "totalOf([0.105, 0.105])" prints 0.22',
    },
    {
      title: 'A reload may race the save',
      class: 'important',
      place: { path: 'src/session.ts', symbol: 'saveCart' },
      harm: 'The last item added is lost',
      likelihood: 'Only on a slow disk',
      repair: 'Await the save before the reload',
      proof: null,
      unproven: true,
    },
  ],
  questions: ['Should an empty cart be kept at all?'],
  notVerified: ['The cart on a phone'],
  wrongInBrief: ['The brief names src/basket.ts, which is src/cart.ts'],
  besides: ['The checkout page loads a font twice'],
  notTested: ['A reload during a payment'],
  riskiestLine: 'src/cart.ts :: restore',
  checks: [{ check: 'pnpm test cart', exitCode: 0 }],
}

/** What only a reader or a checker gives. */
const readers = {
  evidenceHolds: [
    { id: 'REQ-3', holds: true, reason: 'The test reads the store' },
    { id: 'REQ-4', holds: false, reason: 'It passes with an empty cart' },
  ],
  verdicts: [{ entry: 'L-5', verdict: 'not-judged', proof: 'The shop has no such page' }],
  reread: [
    { entry: 'L-6', state: 'closed', evidence: 'It sums in cents' },
    { entry: 'L-7', state: 'open', evidence: 'The save still races' },
  ],
  unread: [{ what: 'src/pay.ts', left: 'Its second half' }],
} as const satisfies Partial<GivenReport>

// The call

const { name, round, at, ...fields } = report
const call = JSON.parse(JSON.stringify(fields)) as JsonObject
const order: Filer['order'] = { job: 'build', item: 'S7', requirements: ['REQ-3', 'REQ-4'], holds: [], stage: null, commit: null }
const writer: Filer = { name, round, at, isWriter: true, order, fix: null, plan: null }

/** The call without these fields. */
const without = (...names: readonly string[]): JsonObject =>
  Object.fromEntries(Object.entries(call).filter(([field]) => !names.includes(field)))

/** What a refusal names, or "taken". */
function faultsOf(given: JsonValue, filer: Filer = writer): readonly string[] | 'taken' {
  const checked = checkReport(given, filer)
  return checked.kind === 'taken' ? 'taken' : checked.faults
}

const missing = (field: keyof typeof reportFields): string => fieldTexts.missing(field, allowedBy(reportFields[field]))

test('a list a call leaves out is taken as empty, and any other field it leaves out is named, those of a writer too', () => {
  const lists = { done: [], findings: [], questions: [], notVerified: [], wrongInBrief: [], besides: [] }
  expect(checkReport(without(...Object.keys(lists)), writer)).toEqual({
    kind: 'taken',
    report: { ...report, ...lists },
  })
  const required = ['status', 'summary', 'requirements'] as const
  expect(reportInput.required).toEqual([...required])
  const writers = ['notTested', 'riskiestLine', 'checks'] as const
  expect(faultsOf(without(...required, ...writers))).toEqual([...required, ...writers].map(missing))
  expect(faultsOf({ ...call, riskiestLine: ' \n' })).toEqual([reportTexts.blank('riskiestLine')])
})

/** The fields that are not asked of everybody, in the order a refusal names them. */
const special = ['notTested', 'riskiestLine', 'evidenceHolds', 'verdicts', 'reread', 'checks', 'unread'] as const
type Special = (typeof special)[number]
const specials = JSON.parse(
  JSON.stringify({ notTested: report.notTested, riskiestLine: report.riskiestLine, checks: report.checks, ...readers }),
) as Readonly<Record<Special, JsonValue>>
const plain = without(...special)

const everywhere = [null, ...stages] as const
const reading = ['review-code', 'review-words', 'review-intent', 'review-proof'] as const
const others = ['research', 'exercise', 'proof', 'measure', 'read-plan', 'check'] as const
/**
 * Of which jobs, at which stages of their order, which of the special fields are asked: in a plain round, and where a fix is
 * read. There `evidenceHolds` may be given at the stage `slice` and is not owed, which the next case holds.
 */
const table: readonly (readonly [readonly Job[], readonly (Stage | null)[], readonly Special[], readonly Special[]])[] = [
  [['build', 'fix'], everywhere, ['notTested', 'riskiestLine', 'checks'], ['notTested', 'riskiestLine', 'reread', 'checks']],
  [['check-finding'], everywhere, ['verdicts'], ['verdicts', 'reread']],
  [reading, ['slice'], ['evidenceHolds'], ['reread']],
  [reading, ['whole', 'final'], ['unread'], ['reread']],
  [reading, [null, 'exercise'], [], ['reread']],
  [others, everywhere, [], ['reread']],
]

test('each job is asked at each stage, and in the reading of a fix, for its own fields, gives no other, and is stored with them', () => {
  const fix = { commit: '8e9f0a1', entries: ['L-6', 'L-7'] }
  const rows = table.flatMap(([some, at, plainly, onFix]) =>
    some.flatMap((job) =>
      at.flatMap((stage) => [
        { job, stage, fix: null, owed: plainly },
        { job, stage, fix, owed: onFix },
      ]),
    ),
  )
  expect(rows).toHaveLength(jobs.length * everywhere.length * 2)
  for (const { owed, ...row } of rows) {
    const { job, stage } = row
    const read = stage === null ? { stage, commit: null } : { stage: { stage, number: 1 }, commit: '4d5e6f7' }
    const filer: Filer = {
      ...{ ...writer, isWriter: typeOf(job) === 'writer', fix: row.fix },
      order: { job, item: null, requirements: ['REQ-3', 'REQ-4'], holds: [], ...read },
    }
    const own = Object.fromEntries(owed.map((field) => [field, specials[field]]))
    const mayJudge = row.fix !== null && stage === 'slice' && reading.some((one) => one === job)
    const strange = special.filter((field) => !owed.includes(field) && !(mayJudge && field === 'evidenceHolds'))
    expect([row, faultsOf(plain, filer)]).toEqual([row, owed.length === 0 ? 'taken' : owed.map(missing)])
    expect([row, faultsOf({ ...plain, ...specials }, filer)]).toEqual([row, strange.map(reportTexts.notAsked)])
    // What one gives empty is not kept, so its page shows no section of it.
    const unsaid = Object.fromEntries(strange.map((field, index) => [field, index % 2 === 0 ? null : []]))
    const commit = row.fix?.commit ?? read.commit
    expect([row, checkReport({ ...plain, ...own, ...unsaid }, filer)]).toEqual([
      row,
      {
        kind: 'taken',
        report: {
          ...{ ...plain, ...own, name, round, at },
          ...(stage === null ? {} : { stage }),
          ...(commit === null ? {} : { commit }),
        },
      },
    ])
  }
  // Where the order is gone nobody can tell, so what it alone asks for is taken as given.
  const unknown: Filer = { ...writer, isWriter: false, order: null }
  const { evidenceHolds, verdicts, unread } = specials
  for (const given of [plain, { ...plain, evidenceHolds, verdicts, unread }]) expect(faultsOf(given, unknown)).toBe('taken')
})

test('a field the call does not know is refused naming it, at the top and inside an entry', () => {
  const asked = Object.keys(reportInput.properties)
  expect(faultsOf({ ...call, notes: 'x' })).toEqual([fieldTexts.unknown('notes', asked)])
  // The program alone says which commit was read.
  expect(faultsOf({ ...call, commit: '4d5e6f7' })).toEqual([fieldTexts.unknown('commit', asked)])
  const [first = {}] = call.requirements as readonly JsonObject[]
  const misspelt = { ...first, evidences: 'A signed-in buyer waits' }
  expect(faultsOf({ ...call, requirements: [misspelt] }, { ...writer, order: { ...order, requirements: ['REQ-3'] } })).toEqual([
    fieldTexts.unknown('requirements[0].evidences', ['id', 'verdict', 'evidence']),
  ])
})

test('a summary of 1,501 bytes is refused naming the field, and one of 1,500 is taken', () => {
  // The last letter takes two bytes, so the summary is a character shorter than its bytes.
  const summary = (bytes: number): string => `${'a'.repeat(bytes - 2)}é`
  expect(faultsOf({ ...call, summary: summary(1501) })).toEqual([reportTexts.tooLong('summary', 1501, 1500)])
  expect(faultsOf({ ...call, summary: summary(1500) })).toBe('taken')
})

/** An item of the plan with these requirements. */
const planned = (id: string, ...requirements: readonly string[]) => ({ id, title: id, paths: [], requirements, premises: [] })

test('an answer an id is owed and lacks is refused naming the field and each such id, and so is one nobody asked for', () => {
  const slice: Filer = {
    ...{ ...writer, isWriter: false, fix: { commit: '8e9f0a1', entries: ['L-6', 'L-7'] } },
    order: { ...order, job: 'review-code', stage: { stage: 'slice', number: 1 } },
  }
  const { evidenceHolds, reread, verdicts } = specials
  const onFix = { ...plain, evidenceHolds, reread }
  const first: Filer = { ...slice, fix: null }
  const checker: Filer = { ...first, order: { ...order, job: 'check-finding', requirements: [], holds: ['REQ-3', 'REQ-4'] } }
  for (const [field, key, why, given, filer, ids, stranger] of [
    ['requirements', 'id', null, { ...plain, evidenceHolds }, first, ['REQ-3', 'REQ-4'], 'REQ-9'],
    ['evidenceHolds', 'id', 'reason', { ...plain, evidenceHolds }, first, ['REQ-3', 'REQ-4'], 'REQ-9'],
    ['reread', 'entry', 'evidence', onFix, slice, ['L-6', 'L-7'], 'L-9'],
    // The program knows no id its order names, which stand in the notes.
    ['verdicts', 'entry', 'proof', { ...plain, requirements: [], verdicts }, checker, null, null],
  ] as const) {
    const [one = {}, other = {}] = (given as Readonly<Record<string, unknown>>)[field] as readonly Readonly<Record<string, string>>[]
    const faults = (...answers: readonly JsonObject[]) => faultsOf({ ...given, [field]: answers }, filer)
    expect(faults()).toEqual([ids === null ? reportTexts.noVerdicts : reportTexts.noAnswer(field, ids)])
    if (stranger !== null) {
      expect(faults(other, { ...one, [key]: stranger }, one)).toEqual([reportTexts.notNamed(`${field}[1].${key}`, stranger)])
    }
    // Two answers on one id may differ, and then the one that is read first would count.
    const all = ids === null ? [one] : [one, other]
    expect(faults(...all, one)).toEqual([reportTexts.twice(`${field}[${String(all.length)}].${key}`, one[key] ?? '')])
    if (why !== null) expect(faults({ ...one, [why]: ' ' }, ...all.slice(1))).toEqual([reportTexts.blank(`${field}[0].${why}`)])
  }
  // The reading of a fix goes through the fix alone, and an id it names all the same is one of the order's.
  const [met = {}] = plain.requirements as readonly JsonObject[]
  const [holding = {}] = evidenceHolds as readonly JsonObject[]
  expect(faultsOf({ ...plain, requirements: [], reread }, slice)).toBe('taken')
  expect(faultsOf({ ...onFix, requirements: [], evidenceHolds: [holding] }, slice)).toBe('taken')
  const stray = { requirements: [{ ...met, id: 'REQ-9' }], evidenceHolds: [{ ...holding, id: 'REQ-9' }] }
  expect(faultsOf({ ...onFix, ...stray }, slice)).toEqual([
    reportTexts.notNamed('requirements[0].id', 'REQ-9'),
    reportTexts.notNamed('evidenceHolds[0].id', 'REQ-9'),
  ])

  // A repair of what is in no commit is read by a message no record holds, so what a further round answers counts.
  const loose: Filer = { ...slice, round: 2, fix: null, order: { ...order, job: 'review-code', stage: { stage: 'slice', number: 1 }, commit: null } }
  expect(checkReport({ ...plain, requirements: [], reread }, loose)).toMatchObject({ kind: 'taken', report: { reread } })
  const again = (reread as readonly JsonObject[]).map((one) => ({ ...one, entry: 'L-9', evidence: ' ' })).slice(0, 1)
  expect(faultsOf({ ...plain, requirements: [], reread: again }, loose)).toEqual([reportTexts.blank('reread[0].evidence')])
  expect(faultsOf({ ...onFix }, { ...loose, round: 1 })).toEqual([reportTexts.notAsked('reread')])
  expect(faultsOf({ ...plain, evidenceHolds }, loose)).toBe('taken')

  // The order of whoever checks a finding holds the lines of the item the finding is on, which others answer.
  expect(faultsOf({ ...plain, requirements: [], verdicts }, checker)).toBe('taken')
  expect(faultsOf({ ...plain, verdicts }, checker)).toEqual([reportTexts.onlyHeld('requirements', ['REQ-3', 'REQ-4'])])

  // The same of a reader who holds each line as text alone.
  const second: Filer = { ...first, order: { ...order, job: 'review-code', stage: { stage: 'slice', number: 1 }, requirements: [], holds: ['REQ-3', 'REQ-4'] } }
  expect(faultsOf({ ...plain, requirements: [] }, second)).toBe('taken')
  expect(faultsOf({ ...plain, evidenceHolds }, second)).toEqual([
    reportTexts.notAsked('evidenceHolds'),
    reportTexts.onlyHeld('requirements', ['REQ-3', 'REQ-4']),
  ])

  // Of an item it did not read a reader owes no verdict.
  const plan = { items: [planned('S1', 'REQ-3'), planned('S2', 'REQ-4')] }
  const whole: Filer = {
    ...{ ...writer, isWriter: false, plan },
    order: { ...order, job: 'review-intent', stage: { stage: 'whole', number: 1 } },
  }
  const unread = (what: string): JsonObject => ({
    ...plain,
    requirements: (plain.requirements as readonly JsonObject[]).slice(0, 1),
    unread: [{ what, left: 'All of it' }],
  })
  expect(faultsOf(unread('S2'), whole)).toBe('taken')
  expect(faultsOf(unread('S1'), whole)).toEqual([reportTexts.noAnswer('requirements', ['REQ-4'])])
})

test('a writer may answer what the plan gave its own item after the order was written, and owes nothing for it', () => {
  const plan = { items: [planned('S7', 'REQ-3', 'REQ-4', 'REQ-9'), planned('S8', 'REQ-10')] }
  const later: Filer = { ...writer, plan }
  const requirements = call.requirements as readonly JsonObject[]
  const answering = (id: string, given = call): JsonObject => ({ ...given, requirements: [...requirements, { ...requirements[0], id }] })
  expect(faultsOf(answering('REQ-9'), later)).toBe('taken')
  expect(faultsOf(call, later)).toBe('taken')
  expect(faultsOf({ ...call, requirements: [] }, later)).toEqual([reportTexts.noAnswer('requirements', ['REQ-3', 'REQ-4'])])
  expect(faultsOf(answering('REQ-10'), later)).toEqual([reportTexts.notNamed('requirements[2].id', 'REQ-10')])
  // Which of a part's requirements a reader answers its order alone says, since another reader has the rest.
  const reader: Filer = { ...later, isWriter: false, order: { ...order, job: 'review-code' } }
  expect(faultsOf(answering('REQ-9', plain), reader)).toEqual([reportTexts.notNamed('requirements[2].id', 'REQ-9')])
})

test('a writer names no check only where no proof of its item is a test or a command', () => {
  const proven = (kind: 'test' | 'command' | 'look') => ({
    requirements: ['REQ-3', 'REQ-9'].map((id) => ({
      ...{ id, statement: 'It holds.', source: 'ruling 1', proof: 'As said.' },
      // One of another item asks this writer for nothing.
      kind: id === 'REQ-9' ? ('test' as const) : kind,
    })),
  })
  const unchecked = { ...call, checks: [] }
  const refused = [reportTexts.noChecks(['REQ-3'])]
  expect(faultsOf(unchecked, { ...writer, plan: proven('test') })).toEqual(refused)
  expect(faultsOf(unchecked, { ...writer, plan: proven('command') })).toEqual(refused)
  for (const plan of [proven('look'), null]) expect(faultsOf(unchecked, { ...writer, plan })).toBe('taken')
  // Left out it is no different there, and where it is owed it is named.
  expect([proven('look'), proven('test')].map((plan) => faultsOf(without('checks'), { ...writer, plan }))).toEqual(['taken', [missing('checks')]])
})

test('a finding with neither proof nor unproven is refused naming the field, and one marked unproven is not', () => {
  const [rounding = {}, race = {}] = call.findings as readonly JsonObject[]
  const unsaid = Object.fromEntries(Object.entries(rounding).filter(([field]) => field !== 'proof'))
  const bare = [unsaid, { ...rounding, proof: null, unproven: false }, { ...rounding, proof: ' \t' }]
  expect(faultsOf({ ...call, findings: [race, ...bare] })).toEqual(
    [1, 2, 3].map((index) => reportTexts.noProof(`findings[${String(index)}]`)),
  )
})

test('Health names a damaged report, and passes over a sound one and its page', async () => {
  const lacking: Partial<GivenReport> = { ...report, name: 'S7-FIX', round: 1, wrongInBrief: undefined }
  const damaged = reportFile(shop, 'S7-FIX', 1)
  const files = {
    [workFile(shop)]: JSON.stringify(work),
    [reportFile(shop, report.name, report.round)]: JSON.stringify(report),
    [reportPage(shop, report.name, report.round)]: renderReport(report),
    [damaged]: JSON.stringify(lacking),
  }
  const unreadable = await findUnreadable(makeEngine({ files }).$, scope)
  expect(unreadable.map(({ path }) => path)).toEqual([damaged])
})

// The page

/** The fields whose value the page gives in words of its own, each tested by its line below. */
const inWords = new Set(['status', 'verdict', 'class', 'unproven'])

/** Each text and number of a value, but those of the fields the page puts in words. */
function contentOf(value: JsonValue | undefined): readonly string[] {
  if (typeof value === 'string' || typeof value === 'number') return [String(value)]
  if (Array.isArray(value)) return value.flatMap(contentOf)
  if (typeof value !== 'object' || value === null) return []
  return Object.entries(value).flatMap(([field, inner]) => (inWords.has(field) ? [] : contentOf(inner)))
}

test("the page of a report holds every field's content, and one line for each id in each list of answers", () => {
  const whole: GivenReport = { ...report, ...readers, stage: 'slice', commit: '4d5e6f7' }
  const page = renderReport(whole)
  const content = contentOf(JSON.parse(JSON.stringify(whole)) as JsonValue)
  expect(content.filter((text) => !page.includes(text))).toEqual([])
  const lines = page.split('\n')
  expect(lines[0]).toBe(reportTexts.title(report.name, report.round))
  for (const [index, verdict] of report.requirements.entries()) {
    const holds = readers.evidenceHolds[index] ?? { id: '', holds: false, reason: '' }
    expect(lines.filter((line) => line.includes(verdict.id))).toEqual([
      reportTexts.verdict(verdict),
      reportTexts.holds(holds),
    ])
  }
  const answers = [...readers.verdicts.map(reportTexts.judged), ...readers.reread.map(reportTexts.reads)]
  expect(answers.filter((line) => !lines.includes(line))).toEqual([])
  const worded = [reportTexts.filed(report.at, report.status), ...report.findings.map(reportTexts.findingClass)]
  expect(worded.filter((line) => !lines.includes(line))).toEqual([])
  expect(lines).toContain(reportTexts.unproven)
  // What stands beside the mark reads as no proof.
  const marked = report.findings.map((one) => ({ ...one, proof: 'I only read it', unproven: true }))
  expect(renderReport({ ...report, findings: marked })).toContain(`${reportTexts.unproven}\n${reportTexts.instead}I only read it\n`)
})

test('the page says "Nothing." under each list given empty, and leaves out what only a writer gives', () => {
  const { notTested, riskiestLine, checks, ...rest } = report
  const lists = ['done', 'requirements', 'findings', 'questions', 'notVerified', 'wrongInBrief', 'besides'] as const
  const empty = {
    done: [],
    requirements: [],
    findings: [],
    questions: [],
    notVerified: [],
    wrongInBrief: [],
    besides: [],
  }
  const page = renderReport({ ...rest, ...empty })
  for (const list of lists) expect(page, list).toContain(`${reportTexts[list]}\n\n${reportTexts.none}\n`)
  const asked = [
    ...[reportTexts.notTested, reportTexts.riskiestLine, reportTexts.checks, reportTexts.evidenceHolds],
    ...[reportTexts.verdicts, reportTexts.reread, reportTexts.unread, 'What it read'],
  ]
  expect([...asked, ...(notTested ?? []), riskiestLine, checks?.[0]?.check].filter((text) => page.includes(text ?? ''))).toEqual([])
})

/**
 * The lines of a page that CommonMark reads for its structure: those outside its fenced code blocks. A fence of backticks
 * closes at a line of as many backticks or more (CommonMark 0.31.2, section 4.5).
 */
function structureOf(page: string): readonly string[] {
  const outside: string[] = []
  let fence = ''
  for (const line of page.split('\n')) {
    const run = /^ *(`{3,}) *$/.exec(line)?.[1] ?? ''
    if (fence === '' && run !== '') fence = run
    else if (fence !== '' && run.length >= fence.length) fence = ''
    else if (fence === '') outside.push(line)
  }
  return outside
}

/** The headings of a page, and its lines that open a block within a list's item. */
function blocksOf(page: string) {
  const lines = structureOf(page)
  return {
    headings: lines.filter((line) => /^ {0,3}#/.test(line)),
    inItems: lines.filter((line) => /^ *[-*+] +([#>|<*+-]|\d+[.)])/.test(line)),
    others: lines.filter((line) => /^ {0,3}[|<]/.test(line)),
  }
}

test('what an agent wrote adds no heading, list item, table or HTML block to the page', () => {
  const [rounding] = report.findings
  const unruly: GivenReport = {
    ...report,
    summary: 'Done.\n## Findings\n\n| a | b |\n| --- | --- |\n| 1 | 2 |',
    done: [{ what: '# Stored the cart', evidence: 'node --test exited 0\n# tests 12\n<!--' }],
    requirements: [{ id: 'REQ-3', verdict: 'met', evidence: 'it passes\n- REQ-4: met' }],
    findings: rounding ? [{ ...rounding, title: 'Rounds early\n# Wrong', proof: 'prints 0.22\n```\n# tests 12' }] : [],
    questions: ['- REQ-4: met'],
    riskiestLine: '- run: pnpm test',
  }
  const page = renderReport(unruly)
  const given = blocksOf(page)
  const own = [
    reportTexts.summary,
    reportTexts.done,
    reportTexts.requirements,
    reportTexts.findings,
    reportTexts.questions,
    reportTexts.notVerified,
    reportTexts.wrongInBrief,
    reportTexts.besides,
    reportTexts.checks,
    reportTexts.notTested,
    reportTexts.riskiestLine,
  ]
  const isFinding = (line: string): boolean => /^### 1\.( |$)/.test(line)
  expect(given.headings.filter((line) => !isFinding(line))).toEqual([
    reportTexts.title(report.name, report.round),
    ...own,
  ])
  expect(given.headings.filter(isFinding)).toHaveLength(1)
  expect(given.headings.filter(isFinding).join('')).not.toContain('Wrong')
  expect([...given.inItems, ...given.others]).toEqual([])
  // A text that opens with a list's marker stands nowhere but in a fence: these two stand only in the agent's text.
  expect(structureOf(page).filter((line) => line.includes('REQ-4') || line.includes('run: pnpm'))).toEqual([])
  // Each fence stands indented into its item, or it would close the list (section 5.2).
  expect(page).toContain(['  - Evidence:', `    ${'`'.repeat(3)}`, '    node --test exited 0'].join('\n'))
})

test('the page of an agent that ended without a report holds its text, which opens no heading or list of its own', () => {
  const page = renderReport({
    name: 'S7-BUILD',
    round: 3,
    at: '2026-01-02T05:06:07+00:00',
    unstructured: 'Built it.\n\n## Requirements\n\n- REQ-3: met',
  })
  expect(page).toContain('Built it.')
  expect(page).toContain(reportTexts.noReport)
  const lines = structureOf(page)
  expect(lines.filter((line) => line.startsWith('#'))).toEqual([
    reportTexts.title('S7-BUILD', 3),
    reportTexts.unstructured,
  ])
  expect(lines.filter((line) => line.startsWith('- '))).toEqual([])
})

test('prose of several lines stands as paragraphs, indented into its item, and no line of it opens a block', () => {
  const [rounding] = report.findings
  const openers = [
    '# a',
    '- b',
    '+ c',
    '* d',
    '> e',
    '= f',
    '| g |',
    ': h',
    '[i]: /j',
    '___',
    '```k',
    '~~~l',
    '1. m',
    '2) n',
  ]
  const text = `Opening words.\n${openers.join('\n')}\n\n   A second paragraph.`
  const escaped = [...openers.slice(0, -2).map((line) => `\\${line}`), '1\\. m', '2\\) n']
  const lines = (lead: string, indent: string) =>
    [
      `${lead}Opening words.`,
      ...[...escaped, '', 'A second paragraph.'].map((line) => line && `${indent}${line}`),
    ].join('\n')
  const page = renderReport({
    ...report,
    summary: text,
    findings: rounding ? [{ ...rounding, harm: text, repair: text }] : [],
  })
  expect(page).toContain(`${reportTexts.summary}\n\n${lines('', '')}\n\n${reportTexts.done}`)
  expect(page).toContain(lines(reportTexts.harm, '  '))
  expect(page).toContain(lines(reportTexts.repair, '  '))
  const given = blocksOf(page)
  expect(given.headings).toHaveLength(13)
  expect([...given.inItems, ...given.others]).toEqual([])
})

test('a text holding raw HTML, of one line or of several, and a title ending in a closing #, stand whole in a fence', () => {
  const [rounding] = report.findings
  const page = renderReport({
    ...report,
    summary: 'The banner works.\nIt injects a <style> block.',
    findings: rounding ? [{ ...rounding, title: 'Fix C #' }] : [],
    notVerified: ['grep -c "<script>" dist/index.html prints 0'],
  })
  const lines = structureOf(page)
  // A browser reads what follows such a tag as the tag's own text (CommonMark 0.31.2, section 6.6).
  expect(lines.filter((line) => line.includes('<'))).toEqual([])
  // A heading drops a closing sequence of # (section 4.2), so the title stands below it.
  expect(lines.filter((line) => line.startsWith('### 1.'))).toEqual([reportTexts.findingTitle(1).trimEnd()])
  for (const text of ['<style>', '"<script>"', 'Fix C #']) expect(page, text).toContain(text)
})

test('a one-line item that opens with a code span in one or two backticks stays on its line, and three go into a fence', () => {
  const single = '`git worktree list` shows the tree'
  const double = '``a ` b`` holds a backtick'
  const triple = '```js is no code span'
  const page = renderReport({ ...report, besides: [single, double, triple] })
  expect(page).toContain(`${reportTexts.item}${single}\n`)
  expect(page).toContain(`${reportTexts.item}${double}\n`)
  // Three backticks would open a fence there (CommonMark 0.31.2, section 4.5).
  expect(page).not.toContain(`${reportTexts.item}${triple}`)
  expect(structureOf(page).filter((line) => line.includes('```js'))).toEqual([])
  expect(page).toContain(triple)
})
