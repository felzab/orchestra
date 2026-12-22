import { expect, test } from 'claude-code/testing'
import { allowedBy } from '../mod/core/json-schema.ts'
import { reportFile, reportPage, workFile, workFolder } from '../mod/core/paths.ts'
import { type GivenReport, reportFields, type UnstructuredReport, type Work } from '../mod/core/records.ts'
import { checkReport, type Filer, renderReport } from '../mod/core/report.ts'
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
  capabilities: { git: null, remote: null, publish: null, browser: null, gh: null },
  pluginVersion: '1.0.0',
  createdAt: '2026-01-02T03:04:05+00:00',
  confirmed: null,
  sentOn: null,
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
    { id: 'REQ-3', verdict: 'met', evidence: 'tests/cart.test.ts passes', reason: null },
    { id: 'REQ-4', verdict: 'met-in-part', evidence: 'a guest keeps it', reason: 'A signed-in buyer waits on REQ-9' },
  ],
  findings: [
    {
      title: 'The total rounds each line before it adds',
      class: 'minor',
      silent: true,
      origin: 'earlier',
      place: { path: 'src/cart.ts', symbol: 'totalOf' },
      harm: 'A total can be off by a cent',
      likelihood: 'One basket in a hundred',
      checklist: 'money is summed in cents',
      repair: 'Sum in cents and round once',
      proof: 'node -e "totalOf([0.105, 0.105])" prints 0.22',
    },
    {
      title: 'A reload may race the save',
      class: 'important',
      silent: false,
      origin: 'this-change',
      place: { path: 'src/session.ts', symbol: 'saveCart' },
      harm: 'The last item added is lost',
      likelihood: 'Only on a slow disk',
      checklist: null,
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
}

// The call

const { name, round, at, ...fields } = report
const call = JSON.parse(JSON.stringify(fields)) as JsonObject
const writer: Filer = { name, round, at, isWriter: true, ids: ['REQ-3', 'REQ-4'] }

/** The call without these fields. */
const without = (...names: readonly string[]): JsonObject =>
  Object.fromEntries(Object.entries(call).filter(([field]) => !names.includes(field)))

/** What a refusal names, or "taken". */
function faultsOf(given: JsonValue, filer: Filer = writer): readonly string[] | 'taken' {
  const checked = checkReport(given, filer)
  return checked.kind === 'taken' ? 'taken' : checked.faults
}

const missing = (field: keyof typeof reportFields): string => fieldTexts.missing(field, allowedBy(reportFields[field]))

test('a call is taken as the report, with who filed it', () => {
  expect(checkReport(call, writer)).toEqual({ kind: 'taken', report })
})

test('a call that leaves out a field is refused with each such field named, and a writer has to give its own', () => {
  expect(faultsOf(without('wrongInBrief'))).toEqual([missing('wrongInBrief')])
  expect(faultsOf(without('wrongInBrief', 'besides'))).toEqual([missing('wrongInBrief'), missing('besides')])
  expect(faultsOf(without('riskiestLine'))).toEqual([missing('riskiestLine')])
  expect(faultsOf({ ...call, riskiestLine: ' \n' })).toEqual([reportTexts.blank('riskiestLine')])
  expect(faultsOf(without('riskiestLine', 'notTested'), { ...writer, isWriter: false })).toBe('taken')
})

test("an agent that is no writer may give a writer's own fields as null or empty, and nothing else", () => {
  const other: Filer = { ...writer, isWriter: false }
  const taken = checkReport({ ...call, riskiestLine: null, notTested: null }, other)
  const plain = Object.fromEntries(
    Object.entries(report).filter(([field]) => !['notTested', 'riskiestLine'].includes(field)),
  )
  expect(taken).toEqual({ kind: 'taken', report: plain })
  // As a list with nothing in it is given, and nothing of it is kept, so its page shows no section of a writer's.
  const empty = checkReport({ ...call, riskiestLine: null, notTested: [] }, other)
  expect(empty).toEqual({ kind: 'taken', report: plain })
  expect(faultsOf(call, other)).toEqual([reportTexts.writersOwn('notTested'), reportTexts.writersOwn('riskiestLine')])
})

test('a field the call does not know is refused naming it, at the top and inside an entry', () => {
  expect(faultsOf({ ...call, notes: 'x' })).toEqual([fieldTexts.unknown('notes', Object.keys(reportFields))])
  const [first = {}] = call.requirements as readonly JsonObject[]
  const misspelt = { ...first, reasons: 'A signed-in buyer waits' }
  expect(faultsOf({ ...call, requirements: [misspelt] }, { ...writer, ids: ['REQ-3'] })).toEqual([
    fieldTexts.unknown('requirements[0].reasons', ['id', 'verdict', 'evidence', 'reason']),
  ])
})

test('a summary of 1,501 bytes is refused naming the field, and one of 1,500 is taken', () => {
  // The last letter takes two bytes, so the summary is a character shorter than its bytes.
  const summary = (bytes: number): string => `${'a'.repeat(bytes - 2)}é`
  expect(faultsOf({ ...call, summary: summary(1501) })).toEqual([reportTexts.tooLong('summary', 1501, 1500)])
  expect(faultsOf({ ...call, summary: summary(1500) })).toBe('taken')
})

test('a call with every list empty is taken', () => {
  const lists = ['done', 'requirements', 'findings', 'questions', 'notVerified', 'wrongInBrief', 'besides', 'notTested']
  const empty = { ...call, ...Object.fromEntries(lists.map((list) => [list, []])) }
  expect(faultsOf(empty, { ...writer, ids: [] })).toBe('taken')
})

test('a call that leaves out an id of the order is refused naming each such id, and so is one of an id it lacks', () => {
  const [met = {}, inPart = {}] = call.requirements as readonly JsonObject[]
  expect(faultsOf({ ...call, requirements: [inPart] })).toEqual([reportTexts.noVerdict(['REQ-3'])])
  expect(faultsOf({ ...call, requirements: [] })).toEqual([reportTexts.noVerdict(['REQ-3', 'REQ-4'])])
  const stranger = { ...met, id: 'REQ-9' }
  expect(faultsOf({ ...call, requirements: [inPart, stranger, met] })).toEqual([
    reportTexts.notOnOrder('requirements[1].id', 'REQ-9'),
  ])
  expect(faultsOf({ ...call, requirements: [inPart, met] })).toBe('taken')
})

test('a verdict other than met without a reason is refused naming its place', () => {
  const [met = {}, inPart = {}] = call.requirements as readonly JsonObject[]
  expect(faultsOf({ ...call, requirements: [met, { ...inPart, reason: null }] })).toEqual([
    reportTexts.noReason('requirements[1]'),
  ])
  expect(
    faultsOf({
      ...call,
      requirements: [
        { ...met, verdict: 'not-met' },
        { ...inPart, reason: ' ' },
      ],
    }),
  ).toEqual([reportTexts.noReason('requirements[0]'), reportTexts.noReason('requirements[1]')])
})

test('a finding with neither proof nor unproven is refused naming the field, and one marked unproven is taken', () => {
  const [rounding = {}, race = {}] = call.findings as readonly JsonObject[]
  const bare = { ...rounding, proof: null }
  expect(faultsOf({ ...call, findings: [race, bare] })).toEqual([reportTexts.noProof('findings[1]')])
  const unsaid = Object.fromEntries(Object.entries(bare).filter(([field]) => field !== 'proof'))
  expect(faultsOf({ ...call, findings: [unsaid] })).toEqual([reportTexts.noProof('findings[0]')])
  expect(faultsOf({ ...call, findings: [{ ...bare, unproven: false }] })).toEqual([reportTexts.noProof('findings[0]')])
  expect(faultsOf({ ...call, findings: [{ ...bare, proof: ' \t' }] })).toEqual([reportTexts.noProof('findings[0]')])
  expect(faultsOf({ ...call, findings: [race] })).toBe('taken')
})

/** What Health names of a work in this folder whose reports stand as given. */
async function namedWith(reports: Readonly<Record<string, string>>): Promise<readonly string[]> {
  const files = { [workFile(shop)]: JSON.stringify(work), ...reports }
  const unreadable = await findUnreadable(makeEngine({ files }).$, scope)
  return unreadable.map(({ path }) => path)
}

test('Health names a damaged report, and passes over a sound one and the page beside it', async () => {
  const sound = reportFile(shop, report.name, report.round)
  const page = reportPage(shop, report.name, report.round)
  expect(await namedWith({ [sound]: JSON.stringify(report), [page]: renderReport(report) })).toEqual([])
  const lacking: Partial<GivenReport> = { ...report, name: 'S7-FIX', round: 1, wrongInBrief: undefined }
  const damaged = reportFile(shop, 'S7-FIX', 1)
  expect(await namedWith({ [sound]: JSON.stringify(report), [damaged]: JSON.stringify(lacking) })).toEqual([damaged])
})

test("Health names a report whose file's name is not its agent's and its round's", async () => {
  for (const misnamed of [reportFile(shop, report.name, 1), reportFile(shop, 'S7-FIX', report.round)]) {
    expect(await namedWith({ [misnamed]: JSON.stringify(report) }), misnamed).toEqual([misnamed])
  }
  // The person is sent to the name the report belongs under, and not into the file.
  const files = { [workFile(shop)]: JSON.stringify(work), [reportFile(shop, 'S7-FIX', 1)]: JSON.stringify(report) }
  const [found] = await findUnreadable(makeEngine({ files }).$, scope)
  expect(found?.reason).toBe(reportTexts.misnamed('S7-BUILD.8.json'))
})

// The page

/** The fields whose value the page gives in words of its own, each tested by its line below. */
const inWords = new Set(['status', 'verdict', 'class', 'silent', 'origin', 'unproven'])

/** Each text and number of a value, but those of the fields the page puts in words. */
function contentOf(value: JsonValue | undefined): readonly string[] {
  if (typeof value === 'string' || typeof value === 'number') return [String(value)]
  if (Array.isArray(value)) return value.flatMap(contentOf)
  if (typeof value !== 'object' || value === null) return []
  return Object.entries(value).flatMap(([field, inner]) => (inWords.has(field) ? [] : contentOf(inner)))
}

test("the page of a report holds every field's content, and one line for each requirement id", () => {
  const page = renderReport(report)
  const content = contentOf(JSON.parse(JSON.stringify(report)) as JsonValue)
  expect(content.filter((text) => !page.includes(text))).toEqual([])
  const lines = page.split('\n')
  expect(lines[0]).toBe(reportTexts.title(report.name, report.round))
  for (const verdict of report.requirements) {
    expect(lines.filter((line) => line.includes(verdict.id))).toEqual([reportTexts.verdict(verdict)])
  }
  const worded = [reportTexts.filed(report.at, report.status), ...report.findings.map(reportTexts.findingKind)]
  expect(worded.filter((line) => !lines.includes(line))).toEqual([])
  expect(lines).toContain(reportTexts.unproven)
})

test('the page says "Nothing." under each list given empty, and leaves out what only a writer gives', () => {
  const { notTested, riskiestLine, ...plain } = report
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
  const page = renderReport({ ...plain, ...empty })
  for (const list of lists) expect(page, list).toContain(`${reportTexts[list]}\n\n${reportTexts.none}\n`)
  const writers = [reportTexts.notTested, reportTexts.riskiestLine, ...(notTested ?? []), riskiestLine]
  expect(writers.filter((text) => text === undefined || page.includes(text))).toEqual([])
})

test('the page of an agent that ended without a report holds its text and one line for each requirement id', () => {
  const ended: UnstructuredReport = {
    name: 'S7-BUILD',
    round: 3,
    at: '2026-01-02T05:06:07+00:00',
    unstructured: 'I stored the cart.\n\nThe tests pass.',
    notNamed: ['REQ-3', 'REQ-4'],
  }
  const page = renderReport(ended)
  expect(page).toContain(ended.unstructured)
  expect(page).toContain(reportTexts.noReport)
  const lines = page.split('\n')
  for (const id of ended.notNamed) expect(lines.filter((line) => line.includes(id))).toEqual([reportTexts.notNamed(id)])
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
    requirements: [{ id: 'REQ-3', verdict: 'met', evidence: 'it passes\n- REQ-4: met', reason: null }],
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
  const ended: UnstructuredReport = {
    name: 'S7-BUILD',
    round: 3,
    at: '2026-01-02T05:06:07+00:00',
    unstructured: 'Built it.\n\n## Requirements\n\n- REQ-3: met',
    notNamed: ['REQ-3'],
  }
  const lines = structureOf(renderReport(ended))
  expect(lines.filter((line) => line.startsWith('#'))).toEqual([
    reportTexts.title(ended.name, ended.round),
    reportTexts.unstructured,
    reportTexts.requirements,
  ])
  const items = lines.filter((line) => /^ {0,3}[-*+] /.test(line))
  expect(items.filter((line) => line.includes('REQ-3'))).toEqual([reportTexts.notNamed('REQ-3')])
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
  expect(given.headings).toHaveLength(12)
  expect([...given.inItems, ...given.others]).toEqual([])
})

test('a one-line text holding raw HTML, and a title ending in a closing #, stand whole in a fence', () => {
  const [rounding] = report.findings
  const page = renderReport({
    ...report,
    summary: 'The banner injects a <style> block',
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

test('a text of several lines holding raw HTML stands whole in a fence, not as paragraphs', () => {
  const page = renderReport({ ...report, summary: 'The banner works.\nIt injects a <style> block at the top.' })
  expect(structureOf(page).filter((line) => line.includes('<'))).toEqual([])
  expect(page).toContain('It injects a <style> block at the top.')
})
