// What the order of a reader holds beside its requirement lines and its checklists: where it reads, what its writer says, what
// it is asked, and for the one who holds the intent what was asked, planned and decided.
import type { EngineInterface } from 'claude-code'
import { isOffice, isReaderText, isTest } from '../core/file-kinds.ts'
import { lineOf, readFacts } from '../core/order.ts'
import { heldPages } from '../core/pages.ts'
import { agentsFolder, amendmentsFile, byHandFile, logFolder, planFile, reportPage, requestFile, rulingsFile, workFile } from '../core/paths.ts'
import { tableOf } from '../core/requirement-table.ts'
import {
  type Amendment,
  asAmendment,
  asHelper,
  asLogLine,
  asPlan,
  asRuling,
  asWork,
  isOfKind,
  type Plan,
} from '../core/records.ts'
import { isElsewhere } from '../core/ready.ts'
import { needsShell, readsLarge } from '../core/readers.ts'
import { fenceOf } from '../core/report.ts'
import { typeOf, type Job } from '../core/jobs.ts'
import { onOneLine } from '../core/one-line.ts'
import { standingRulings } from '../core/sources.ts'
import type { BriefPart, OrderFacts, ReadingFacts, Unreadable } from '../core/types.ts'
import { FileShut, readStand } from '../io/readings.ts'
import { reach, readEntries, readJson, readLines, readText } from '../io/store.ts'
import { briefTexts } from '../text/brief.ts'
import { finalTexts } from '../text/final.ts'
import { meetingTexts, pieceTexts, questionTexts, readerTexts as texts } from '../text/review-orders.ts'
import { tableTexts } from '../text/requirement-table.ts'
import { checkOrderTexts } from '../text/simple.ts'
import { lastReport } from './review-span.ts'

/** What a part throws where a file it needs cannot be read, which ends the call that names the file and is no fault. */
export class PartShut extends Error {
  readonly file: Unreadable
  constructor(file: Unreadable) {
    super(file.reason)
    this.file = file
  }
}

type Facts = OrderFacts & { readonly reading: ReadingFacts }
type Carried = ReadingFacts['reader']['carries'][number]

/** What the order of a reader of a stage holds besides. An order that `review` did not write meets no condition here. */
export function readerParts($: EngineInterface): readonly BriefPart[] {
  const part = (name: string, isIn: (facts: Facts) => boolean, text: (facts: Facts) => Promise<string>): BriefPart => ({
    name,
    applies: ({ reading, ...facts }) => reading !== undefined && isIn({ ...facts, reading }),
    text: ({ reading, ...facts }) => (reading === undefined ? Promise.resolve('') : text({ ...facts, reading })),
  })
  const carries = (one: Carried) => ({ reading }: Facts): boolean => reading.reader.carries.includes(one)
  return [
    part('what is read', () => true, (facts) => describeSpan($, facts)),
    part('short lines', ({ reading: { reader } }) => readsLarge(reader) && reader.holds.length > 0, (facts) => describeShort($, facts)),
    part('its writer', ({ reading }) => reading.stage === 'slice', (facts) => describeWriter($, facts)),
    part('intent', carries('intent'), (facts) => describeIntent($, facts)),
    part(
      'published',
      (facts) => (['words', 'messages', 'disclosure'] as const).some((one) => carries(one)(facts)),
      (facts) => Promise.resolve(describePublished($.plugin.root, facts)),
    ),
    part('where the pieces meet', ({ reading }) => reading.reader.cut !== undefined, (facts) => Promise.resolve(describeMeeting(facts))),
    part('questions', ({ reading }) => reading.reader.questions.length > 0, (facts) => Promise.resolve(describeQuestions($.plugin.root, facts))),
  ]
}

const block = (heading: string, lines: readonly string[]): string => `## ${heading}\n\n${lines.join('\n\n')}`
const listOf = (lines: readonly string[]): string => lines.map((line) => `- ${line}`).join('\n')
/** A text of somebody's as it stands, in which nothing opens a heading or a list of the order. */
const fenced = (text: string): string => `${fenceOf(text)}\n${text.trimEnd()}\n${fenceOf(text)}`

/** The order would lack what such a file holds without a word. */
function unshut<T>({ items, unreadable: [shut] }: { readonly items: readonly T[]; readonly unreadable: readonly Unreadable[] }) {
  if (shut !== undefined) throw new PartShut(shut)
  return items
}

/** The path where the file stands, or `null`. */
async function whereItStands($: EngineInterface, path: string): Promise<string | null> {
  const found = await reach($, path, $.fs.exists(path))
  if (found.kind === 'unreadable') throw new PartShut(found.file)
  return found.kind === 'found' && found.value ? path : null
}

async function readPlan($: EngineInterface, folder: string): Promise<Plan> {
  const plan = await readJson($, planFile(folder), asPlan)
  if (plan.kind === 'unreadable') throw new PartShut(plan.file)
  return plan.kind === 'found' ? plan.value : { format: 1, sessions: [] }
}

async function describeSpan($: EngineInterface, { job, item, folder, scope, reading }: Facts): Promise<string> {
  const { stage, commit, tree, paths, reader, folder: own, isPassed = false } = reading
  const { flows, items, files, checklists, carries } = reader
  const { workspace } = scope.place
  const plan = await readPlan($, folder)
  // Only a review is cut into parts.
  const isReview = plan.items?.some((one) => one.stage === 'slice') === true
  // By whose checklists it holds, since another job can stand in for `review-code` and `review-words`.
  const reads = { code: reader.perspectives.includes('code'), words: reader.perspectives.includes('words') }
  const held = Object.entries(heldPages(reads, paths)).flatMap(([page, isHeld]) => (isHeld ? [`${$.plugin.root}/guide/${page}.md`] : []))
  const rules = carries.includes('projectRules') ? await whereItStands($, `${workspace}/REVIEW.md`) : null
  const readings = stage === 'whole' && commit !== null ? await findReadings($, folder, items) : { pages: [], unread: [] }
  const opened = typeOf(job as Job) === 'reviewer' ? await findOpened($, folder, paths) : []
  const readsLines = reads.code || reads.words
  // What the readers of the items held against the rest stands in the order of the whole for these files alone.
  const isBeside = files.length > 0 && reads.code
  const forFiles = isBeside ? ['logic', 'words'].filter((one) => checklists?.includes(one)) : []
  const known = new Map((plan.items ?? []).map((one) => [one.id, one]))
  const lines = items.map((id) => {
    const { title = '', flows: of = [], paths: theirs = [] } = known.get(id) ?? {}
    const named = `${id} ${onOneLine(title)}`
    // Whoever tries it out may be given one flow of several.
    const own = job === 'exercise' ? of.filter((flow) => flows.includes(flow)) : of
    return stage === 'slice' ? named : texts.item(named, own.map(onOneLine), theirs.map(oneWord))
  })
  const where =
    commit === null
      ? texts.copies(tree ?? own)
      : typeOf(job as Job) === 'runner' || tree === null
        ? isPassed && tree !== null
          ? `${texts.ownTree} ${texts.gatePassed}`
          : texts.ownTree
        : texts.tree(tree)
  return block(texts.before, [
    listOf([
      where,
      // Whoever uses the result as a newcomer has no source, and a text or what is in no commit is the result itself.
      ...(job === 'exercise' ? (commit === null || paths.every(isReaderText) ? [] : [texts.unopened]) : commit === null ? [] : [texts.change(`${own}/change.diff`)]),
      // Of a part of a review nobody else says what it is for.
      ...(stage === 'slice' && item.stage !== undefined ? [texts.authors(`${own}/messages.txt`)] : []),
      ...(stage === 'slice' && held.length > 0 && checklists?.length !== 0 ? [texts.pages(held)] : []),
      ...(rules === null ? [] : [texts.projectRules(rules)]),
      ...(flows.length === 0 ? [] : [texts.flows(flows.map(onOneLine))]),
      ...(items.length === 0 ? [] : [texts.items(lines)]),
      ...(files.length === 0 ? [] : [(isReview ? texts.beside : texts.files)(files.map(oneWord))]),
      ...(forFiles.length === 0 ? [] : [texts.forFiles(forFiles)]),
      // Whoever reads a piece goes through all of it once more.
      ...(readings.pages.length === 0 || reader.piece !== undefined ? [] : [texts.readings(readings.pages)]),
      ...(opened.length === 0 ? [] : [texts.opened(opened.map(({ path, pages }) => ({ path: oneWord(path), pages })))]),
      ...(((readsLines && reader.piece === undefined) || reader.cut?.areRead === true) && readings.unread.length > 0 ? [texts.unreadItems(readings.unread)] : []),
    ]),
  ])
}

/** A line of the table for each requirement that a reader of a large work holds, under the heading by which `readFacts` finds them. */
async function describeShort($: EngineInterface, { folder, reading: { reader } }: Facts): Promise<string> {
  const { rows } = await readTable($, folder)
  const lines = rows.filter(({ requirement: { id } }) => reader.holds.includes(id)).map(tableTexts.row)
  return lines.length === 0 ? '' : block(briefTexts.heldLines, [lines.join('\n'), `${texts.shortLines(planFile(folder))} ${briefTexts.onlyHeld}`])
}

/** The table of the requirements, with what it is worked out from. */
async function readTable($: EngineInterface, folder: string) {
  const [plan, work, filedAmendments, filedRulings] = await Promise.all([
    readPlan($, folder),
    readJson($, workFile(folder), asWork),
    readLines($, amendmentsFile(folder), asAmendment),
    readLines($, rulingsFile(folder), asRuling),
  ])
  if (work.kind === 'unreadable') throw new PartShut(work.file)
  const [amendments, rulings] = [unshut(filedAmendments), unshut(filedRulings)]
  const rows = work.kind === 'found' ? tableOf({ plan, work: work.value, amendments, rulings }) : []
  return { rows, amendments, rulings, begun: work.kind === 'found' ? work.value.sessions.map(({ name }) => name) : [] }
}

/** A path cannot hold a line break in the order. */
const oneWord = (path: string): string => path.replace(/\s*[\r\n]+\s*/g, ' ')

/** What the program holds of the readings of the work, where a file that cannot be read ends the call. */
function readingsOf($: EngineInterface, folder: string) {
  return readStand($, folder).catch((error: unknown) => {
    throw error instanceof FileShut ? new PartShut(error.file) : error
  })
}

/**
 * The pages of the last accepted reports of those who read these items by themselves, and the items that nobody has read
 * so: a report that was sent back shows nothing of its item.
 */
async function findReadings($: EngineInterface, folder: string, items: readonly string[]) {
  const { readings } = await readingsOf($, folder)
  const read = items.map((id) => {
    const own = readings.filter(({ stage }) => stage.stage === 'slice' && stage.item === id)
    const names = new Set(own.filter(({ isReread }) => !isReread).map(({ name }) => name))
    return { id, last: [...names].map((name) => ({ name, round: own.findLast((one) => one.name === name)?.round ?? 1 })) }
  })
  return {
    pages: read.flatMap(({ last }) => last.map(({ name, round }) => reportPage(folder, name, round))),
    unread: read.filter(({ last }) => last.length === 0).map(({ id }) => id),
  }
}

/**
 * Each of these files that only a program opens, a PDF where somebody has read it since `Read` may open a short one, with the accepted reports of those who were given it to read and had a
 * shell, in the order the work was read.
 */
export async function findOpened(
  $: EngineInterface,
  folder: string,
  paths: readonly string[],
): Promise<readonly { readonly path: string; readonly pages: readonly string[] }[]> {
  const files = paths.filter(needsShell)
  if (files.length === 0) return []
  const { orders, readings } = await readingsOf($, folder)
  // Whoever took a reading up has an order that names what it takes up and no files.
  const readBy = (name: string): readonly string[] =>
    lineOf(orders, name).flatMap((one) => {
      const facts = readFacts(orders.find((order) => order.name === one)?.text ?? '', one)
      return facts?.job === 'review-proof' ? facts.reads : []
    })
  const pages = readings.map(({ name, round }) => ({ page: reportPage(folder, name, round), reads: readBy(name) }))
  return files
    .map((path) => ({ path, pages: pages.filter(({ reads }) => reads.includes(path)).map(({ page }) => page) }))
    .filter(({ path, pages }) => isOffice(path) || pages.length > 0)
}

async function describeWriter($: EngineInterface, { folder, item, reading }: Facts): Promise<string> {
  const agents = unshut(await readEntries($, agentsFolder(folder), asHelper)).map(({ value }) => value)
  const id = /\/agent-([^/]+)$/.exec(reading.tree ?? '')?.[1]
  // Its tree is gone once it has landed.
  const log = item.landed === undefined ? [] : unshut(await readLines($, logFolder(folder), asLogLine))
  const by = log.find((line) => isOfKind(line, 'landed') && line.commit === item.landed)?.agent
  const own = agents.filter((one) => one.item === item.id)
  // The work that is read now, and only where that has landed the one who brought it.
  const writer = (id === undefined ? undefined : own.find((one) => one.agentId === id)) ?? own.find((one) => one.name === by)
  const report = writer === undefined ? null : await lastReport($, folder, writer)
  if (report === null || 'unstructured' in report) return ''
  const { riskiestLine, notTested = [] } = report
  const said = [
    ...(riskiestLine === undefined ? [] : [texts.riskiest(onOneLine(riskiestLine))]),
    ...notTested.map((one) => texts.notTested(onOneLine(one))),
  ]
  return said.length === 0 ? '' : block(texts.writer, [listOf(said)])
}

function describeMeeting({ reading: { reader } }: Facts): string {
  const { pieces, joints } = reader.cut ?? { pieces: [], joints: [] }
  const placed = (id: string): string => meetingTexts.placed(id, pieces.findIndex(({ items }) => items.includes(id)) + 1)
  const lines = joints.map(({ kind, name, items }) => {
    const on = items.map(placed)
    return kind === 'file' ? meetingTexts.file(oneWord(name), on) : kind === 'flow' ? meetingTexts.flow(onOneLine(name), on) : meetingTexts.wait(placed(name), on)
  })
  return block(meetingTexts.heading, [
    `${meetingTexts.pieces}\n${listOf(pieces.map(({ items, files }, index) => meetingTexts.piece(index + 1, items, files.map(oneWord))))}`,
    lines.length === 0 ? meetingTexts.noJoint : `${meetingTexts.joints}\n${listOf(lines)}`,
  ])
}

function describeQuestions(root: string, { reading: { reader, paths } }: Facts): string {
  const { questions, asks, piece, cut, harm } = reader
  const [only] = questions
  if (piece !== undefined) return block(texts.questions, [pieceTexts.piece(piece)])
  if (cut !== undefined) return block(texts.questions, [pieceTexts.joints(cut.pieces.length, cut.areRead)])
  if (only === 'record' || only === 'path' || only === 'request') return block(texts.questions, [pieceTexts[only]])
  if (only === 'all') return block(texts.questions, [checkOrderTexts.all])
  if (harm !== undefined) return block(texts.questions, [checkOrderTexts.oneHarm(harm, paths.some(isTest))])
  const ofEach = asks.length === 0 ? [] : (['statements', 'evidence'] as const).filter((one) => questions.includes(one))
  const others = (['spareTest', 'shown', 'misuse', 'ways', 'intent'] as const).filter((one) => questions.includes(one))
  return block(texts.questions, [
    ...(questions.includes('use') ? [texts.wholeFirst, `${texts.useFirst} ${texts.useAs(`${root}/jobs/exercise.md`)}`] : []),
    ...(ofEach.length === 0 ? [] : [`${texts.forEach}\n${listOf(ofEach.map((one) => questionTexts[one]))}`]),
    ...(others.length === 0 ? [] : [`${texts.besides}\n${listOf(others.map((one) => questionTexts[one]))}`]),
    ...(questions.includes('unmentioned') ? [questionTexts.unmentioned] : []),
  ])
}

function describePublished(root: string, { reading: { reader, folder } }: Facts): string {
  const { carries } = reader
  return block(texts.published, [
    listOf([
      ...(carries.includes('words') ? [texts.words] : []),
      ...(carries.includes('messages') ? [texts.messages(`${folder}/messages.txt`, `${root}/checklists/words.md`)] : []),
      ...(carries.includes('disclosure') ? [texts.disclosure] : []),
    ]),
  ])
}

async function describeIntent($: EngineInterface, { job, session, folder, reading }: Facts): Promise<string> {
  const [{ rows: all, amendments, rulings, begun }, request, byHand] = await Promise.all([
    readTable($, folder),
    readText($, requestFile(folder)),
    whereItStands($, byHandFile(folder)),
  ])
  if (request.kind === 'unreadable') throw new PartShut(request.file)
  // In a large work whoever follows the person's words is asked for nearly all of them, and each stands once.
  const { asks, reads } = reading.reader
  const isOnce = reads !== undefined
  const rows = isOnce ? all.filter(({ requirement }) => !asks.includes(requirement.id) || isElsewhere(requirement, begun)) : all
  // The last reading holds the whole work against all that was decided in it, in whichever session.
  const isFinal = reading.stage === 'final'
  const own = amendments.filter(({ at }) => isFinal || Date.parse(at) >= Date.parse(session.start))
  const standing = standingRulings(rulings).filter(
    ({ ruling }) => isFinal || ruling.reach === 'work' || ruling.session === session.name,
  )
  // The Intent reader has the goals among its pages.
  const goals = job === 'review-intent' ? [] : [texts.goals(`${$.plugin.root}/guide/goals.md`)]
  const files = [...goals, ...(byHand === null ? [] : [texts.byHand(byHand)])]
  return block(texts.intent, [
    ...(files.length === 0 ? [] : [listOf(files)]),
    ...(request.kind === 'found' ? [texts.request, fenced(request.value)] : []),
    ...(rows.length === 0 ? [] : [`${(isOnce ? texts.otherTable : texts.table)(planFile(folder))}\n${rows.map(tableTexts.row).join('\n')}`]),
    own.length === 0
      ? (isFinal ? finalTexts : texts).noAmendment
      : `${(isFinal ? finalTexts : texts).amendments}\n${listOf(own.map(describeAmendment))}`,
    ...(standing.length === 0
      ? []
      : [
          `${texts.rulings}\n${listOf(
            standing.map(({ ruling: { number, question, answer, note } }) =>
              texts.ruling(number, question === null ? null : onOneLine(question), onOneLine(answer), note === null ? null : onOneLine(note)),
            ),
          )}`,
        ]),
  ])
}

function describeAmendment({ id, changes, reason }: Amendment): string {
  const wordsOf = (one: Amendment['changes'][number]['planned']): string | null =>
    one === null ? null : `${onOneLine(one.statement)}, proof ${onOneLine(one.proof)}`
  const changed = changes.map(({ requirement, planned, built }) => texts.amended(requirement, wordsOf(planned), wordsOf(built)))
  return texts.amendment(id, changed.join('; '), onOneLine(reason))
}
