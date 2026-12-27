// An agent's order, rendered from the plan. The coordinator types none of it but the notes, and the notes grant nothing:
// what the agent may write comes from its list of admitted places alone, so no sentence of the order can contradict it.
import { briefTexts } from '../text/brief.ts'
import type { Setting } from './config.ts'
import { findJob, typeOf, type Job } from './jobs.ts'
import { guidePages, jobPage } from './pages.ts'
import type { AdmittedPlace } from './places.ts'
import { isElsewhere } from './ready.ts'
import { readsLarge } from './readers.ts'
import { type Plan, type PlannedItem, type PlannedRequirement, type Stage, stages } from './records.ts'
import type { BriefPart, OrderFacts as AskedWith, JsonValue, ReadingFacts } from './types.ts'

/** What an order is rendered from. */
export interface Order {
  readonly name: string
  readonly job: Job
  readonly item: PlannedItem
  /** The session's branch and its commit, or `null` where the folder has no git. */
  readonly base: { readonly branch: string; readonly commit: string } | null
  /** The plugin's folder, as `$.plugin.root` gives it. */
  readonly root: string
  /** Whether the session is the work's plan session, the one named `<work>-plan`. */
  readonly isPlanSession: boolean
  /** The path of the project's own goals, or `null` where the project has no such file. */
  readonly goalAdditions: string | null
  /** As `admittedPlaces` gives them. */
  readonly places: readonly AdmittedPlace[]
  /** Those of the plan that somebody still has to build here; the order holds the item's. */
  readonly requirements: NonNullable<Plan['requirements']>
  /** The work's folder, whose own `design/` and `specs/` hold a plan session's documents. */
  readonly workFolder: string
  /** `tree.setup` as it is in force. */
  readonly treeSetup: Setting
  /**
   * The agent whose work this one takes up, which gives the header line `Succeeds:` and the block after the header, or
   * `null` where it follows none.
   */
  readonly earlier: Earlier | null
  /** The paths of the checklists that apply. */
  readonly checklists: readonly string[]
  readonly notes: string | null
  /** The ids of the findings a writer mends, which its header names. Left out, there are none. */
  readonly findings?: readonly string[]
  /** What a stage of the review adds. Missing in the order of an agent that is no reader of one. */
  readonly reading?: ReadingLines
}

/** What an order says of a reading, as `review` gives it or as the order of the agent before said it. */
type ReadingLines = Pick<ReadingFacts, 'stage' | 'number' | 'commit' | 'paths'> & {
  readonly reader: Pick<ReadingFacts['reader'], 'asks' | 'holds' | 'reads'>
  /** Whether it is the reading of the agent before, whose order alone asks its questions. */
  readonly isTakenUp?: true
}

/** The lines each part adds whose condition the order meets, in the order of the parts. */
export async function askParts(parts: readonly BriefPart[], facts: AskedWith): Promise<readonly string[]> {
  const stands = await Promise.all(parts.map(async (part) => part.applies(facts)))
  return Promise.all(parts.filter((_part, index) => stands[index]).map((part) => part.text(facts)))
}

/** The text of the order, each part in its place; a part with nothing to say is left out. `added` is from `askParts`. */
export async function renderOrder(
  order: Order,
  added: readonly string[] | Promise<readonly string[]>,
): Promise<string> {
  const { name, job, item, base, root, notes, reading, findings = [] } = order
  const header = [briefTexts.agent(name), briefTexts.job(job), briefTexts.item(item.id, oneLine(item.title))]
  if (order.earlier !== null) header.push(briefTexts.succeeds(oneLine(order.earlier.name)))
  if (base !== null) header.push(briefTexts.base(base.branch, base.commit))
  if (reading !== undefined) header.push(briefTexts.stage(`${reading.stage}-${String(reading.number)}`))
  if (reading?.commit != null) header.push(briefTexts.reads(reading.commit))
  if (findings.length > 0) header.push(briefTexts.mends(findings.join(', ')))
  // As the dispatch chooses the pages it puts before the order.
  const paths = reading === undefined || reading.paths.length === 0 ? item.paths : reading.paths
  const { isPlanSession, checklists } = order
  const pages = guidePages(root, { job, paths, isPlanSession, stage: reading?.stage, checklists })
  if (order.goalAdditions !== null) pages.push(order.goalAdditions)
  const isOfLarge = readsLarge({ job, reads: reading?.reader.reads })
  pages.push(jobPage(root, { job, isOfLarge }))
  // Whoever checks a finding answers for that alone: a line that it breaks would open the same fault a second time.
  const isCheck = job === 'check-finding'
  const asks = isCheck ? [] : (reading?.reader.asks ?? item.requirements)
  // A reader of a large work gets a short line of each, from `mod/ops/review-parts.ts`.
  const held = requirementLines(order, isCheck ? item.requirements : isOfLarge ? [] : (reading?.reader.holds ?? []))
  // Whoever tries the work out finds what its texts leave out, so nobody tells them beforehand how it behaves.
  const premises = job === 'exercise' ? [] : item.premises
  const always = [briefTexts.report]
  if (typeOf(job) !== 'reviewer') always.push(briefTexts.question)
  const blocks = [
    header.join('\n'),
    order.earlier === null
      ? ''
      : successorBlock(
          order.earlier,
          order.places.some(({ kind }) => kind === 'tree'),
          reading?.isTakenUp === true,
        ),
    section(briefTexts.pages, listOf(pages.map(quoted))),
    placesSection(order),
    section(briefTexts.requirements, requirementLines(order, asks)),
    section(briefTexts.heldLines, held === '' ? '' : `${held}\n\n${isCheck ? briefTexts.onlyHeldAtCheck : briefTexts.onlyHeld}`),
    section(
      briefTexts.premises,
      listOf(premises.map(({ claim, source }) => briefTexts.premise(oneLine(claim), oneLine(source)))),
    ),
    section(briefTexts.paths, listOf(item.paths.map((path) => quoted(oneLine(path))))),
    section(briefTexts.readPaths, listOf((reading?.paths ?? []).map((path) => quoted(oneLine(path))))),
    section(briefTexts.checklists, listOf(checklists.map((path) => quoted(oneLine(path))))),
    ...(await added),
    section(briefTexts.always, always.join('\n\n')),
    // Every line indented, the notes are one block of text, in which no line is a heading, a list or a header line, so
    // they cannot open a section that grants a place.
    notes === null ? '' : section(briefTexts.notes, indented(notes)),
  ]
  return `${blocks.filter((block) => block !== '').join('\n\n')}\n`
}

/**
 * What the sessions before this one built whose proof is a command, a test's among them, so that it can be run once more on
 * the final result. `begun` are the names of the sessions that have begun.
 */
export const earlierProofs = (
  requirements: readonly PlannedRequirement[],
  begun: readonly string[],
  session: string,
): readonly PlannedRequirement[] =>
  requirements.filter(
    (one) =>
      (one.kind === 'command' || one.kind === 'test') &&
      one.session !== undefined &&
      one.session !== session &&
      begun.includes(one.session) &&
      !isElsewhere(one, begun),
  )

/** The lines of the plan that bear these ids. */
const requirementLines = ({ requirements }: Order, ids: readonly string[]): string =>
  listOf(
    requirements
      .filter(({ id }) => ids.includes(id))
      .map(({ id, statement, source, kind, proof }) =>
        briefTexts.requirement(
          id,
          oneLine(statement),
          oneLine(source),
          // As a line of a specification has it.
          oneLine(`${kind}: ${proof}`),
        ),
      ),
  )

function placesSection({ job, item, places, workFolder, treeSetup }: Order): string {
  if (places.length === 0) return section(briefTexts.places, briefTexts.writeNothing)
  const lines = [briefTexts.writeHere, listOf(places.map(placeLine))]
  // A plan session's documents are drafts: the coordinator puts each in place once it has been judged.
  const isDraft =
    (job === 'build' || job === 'fix') &&
    item.paths.length > 0 &&
    item.paths.every((path) => ['design', 'specs'].some((folder) => path.startsWith(`${workFolder}/${folder}/`)))
  if (isDraft) lines.push(briefTexts.drafts)
  if (treeSetup.value !== null && places.some(({ kind }) => kind === 'tree')) lines.push(briefTexts.setUp)
  return section(briefTexts.places, lines.join('\n\n'))
}

function placeLine(place: AdmittedPlace): string {
  // The order is written before the dispatch makes the tree, so it names the tree by where the agent starts.
  if (place.kind === 'tree') return briefTexts.tree
  return place.kind === 'scratch' ? briefTexts.scratch(place.path) : briefTexts.scratchpad(place.path)
}

/** The agent whose work a successor takes up, as its record and the files it left give it. */
export interface Earlier {
  /** As its record gives it. */
  readonly name: string
  /** Each path is one that stands, or `null` where none does. */
  readonly order: string | null
  /** The stored report of each round that stands, in the order of the rounds. */
  readonly reports: readonly { readonly round: number; readonly path: string }[]
  readonly messages: string | null
  /** The questions of its last stored report, as it wrote them, and that report's round; its messages may answer them. */
  readonly reported: { readonly round: number; readonly questions: readonly string[] } | null
  /** Its questions that stand open in the ledger, as it wrote them. */
  readonly open: readonly string[]
  /** Its tree and that tree's branch, where its record names both and the tree stands. */
  readonly tree: { readonly path: string; readonly branch: string } | null
  /**
   * Each agent whose work it took up in turn, by the line `Succeeds:` of each order, whose tree stands, with that tree's
   * path and branch and the agent that took its work up, the oldest first.
   */
  readonly forerunners: readonly {
    readonly name: string
    readonly path: string
    readonly branch: string
    readonly successor: string
  }[]
  /** Whether the reading of a fix alone is taken up, of which nothing was begun. */
  readonly isOfFix?: true
}

/**
 * The lines of an order's first block, up to the first empty line, which `renderOrder` writes and nothing typed can
 * reach: the notes are indented in a later block.
 */
const headerOf = (order: string): readonly string[] => (order.split(/\r?\n\r?\n/u)[0] ?? '').split(/\r?\n/u)

/** What stands behind that block. */
export const bodyOf = (order: string): string => order.split(/\r?\n\r?\n/u).slice(1).join('\n\n')

/** The name that the header line `Succeeds:` of an order gives, or `null` where its first block holds none. */
export function succeedsIn(order: string): string | null {
  const opening = briefTexts.succeeds('')
  const line = headerOf(order).find((one) => one.startsWith(opening))
  const name = line?.slice(opening.length).trim() ?? ''
  return name === '' ? null : name
}

/**
 * The agents whose work came to `name` in turn, itself first, followed back by the line `Succeeds:` of each order. It
 * stops at a name met before and at an order that does not stand.
 */
export function lineOf(
  orders: readonly { readonly name: string; readonly succeeds: string | null }[],
  name: string,
): readonly string[] {
  const line = new Set<string>()
  for (let next: string | null = name; next !== null && !line.has(next);) {
    const current: string = next
    line.add(current)
    next = orders.find((one) => one.name === current)?.succeeds ?? null
  }
  return [...line]
}

/** What an order says of its agent, as its first block and its list of paths give it. */
export interface OrderFacts {
  readonly job: Job
  readonly item: string | null
  /** As `succeedsIn` gives it. */
  readonly succeeds: string | null
  /** The paths the order lists under its heading, the item's and the call's own. */
  readonly paths: readonly string[]
  /** The ids of the requirements the order lists under theirs. */
  readonly requirements: readonly string[]
  /** The ids of those it holds as text alone. */
  readonly holds: readonly string[]
  /** The commit the session stood at as the order was written, `null` without Git. */
  readonly base: string | null
  /** The ids of the ledger's findings the order was given to mend. */
  readonly findings: readonly string[]
  /** The paths of its checklists. */
  readonly checklists: readonly string[]
  /** The stage of the review and the commit that is read. `null` in an order `brief` wrote. */
  readonly stage: { readonly stage: Stage; readonly number: number } | null
  readonly commit: string | null
  /** The paths under the heading of what is read. */
  readonly reads: readonly string[]
  /** Whether it names the page of whoever reads a large work. */
  readonly isOfLarge: boolean
}

/**
 * What the order of the agent `name` says, or `null` where its header names no job, or where its first line names
 * another agent: a file system that ignores case opens `S1-BUILD`'s order for `s1-build`, a name whose record stands
 * nowhere.
 */
export function readFacts(order: string, name: string): OrderFacts | null {
  const [first, ...lines] = headerOf(order)
  if (first !== briefTexts.agent(name)) return null
  const behind = (opening: string): string | null =>
    lines.find((one) => one.startsWith(opening))?.slice(opening.length) ?? null
  const job = findJob(behind(briefTexts.job('')) ?? '')
  if (job.kind !== 'job') return null
  // The item's line opens with what stands before its id, and the id ends where the title's part begins.
  const [opening = '', between = ''] = briefTexts.item('\0', '').split('\0')
  const item = behind(opening)?.split(between)[0] ?? null
  const [, named, number] = /^([a-z]+)-([1-9]\d*)$/.exec(behind(briefTexts.stage('')) ?? '') ?? []
  const stage = stages.find((one) => one === named)
  // The order of whoever checks a work without a plan holds the person's words as they are, and none may open a list.
  const listed = job.job === 'check' ? '' : order
  return {
    job: job.job,
    item,
    succeeds: succeedsIn(order),
    paths: listedIn(listed, briefTexts.paths, /^- `(.*)`$/),
    requirements: listedIn(listed, briefTexts.requirements, /^- (REQ-\d+) · /),
    // A short line has no point behind the id.
    holds: listedIn(listed, briefTexts.heldLines, /^- (REQ-\d+) /),
    base: lines.map((line) => /^Base: .* at (\S+)$/.exec(line)?.[1]).find((commit) => commit !== undefined) ?? null,
    findings: behind(briefTexts.mends(''))?.split(', ') ?? [],
    checklists: listedIn(listed, briefTexts.checklists, /^- `(.*)`$/),
    stage: stage === undefined ? null : { stage, number: Number(number) },
    commit: behind(briefTexts.reads('')),
    reads: listedIn(listed, briefTexts.readPaths, /^- `(.*)`$/),
    isOfLarge: listedIn(listed, briefTexts.pages, /^- `(.*)`$/).some((page) => page.endsWith(jobPage('', { job: job.job, isOfLarge: true }))),
  }
}

/** A block whose fence is longer than each run of backticks in it, as `fenceOf` makes one: an agent's text as it stands. */
const fenced = /^(`{3,})\n[^]*?\n\1$/gm

/**
 * What the pattern finds in each line under a heading of the order. Nothing typed can open such a heading: `renderOrder`
 * indents the lines of the notes, and a text that stands as it is stands in a fence, which is passed over.
 */
function listedIn(order: string, title: string, pattern: RegExp): readonly string[] {
  const heading = `## ${title}\n\n`
  const own = order.replace(fenced, '')
  const start = own.indexOf(`\n${heading}`)
  if (start === -1) return []
  const body = own.slice(start + heading.length + 1).split('\n\n')[0] ?? ''
  return body
    .split('\n')
    .map((line) => pattern.exec(line)?.[1])
    .filter((found) => found !== undefined)
}

/**
 * The block a successor's order adds after its header. Where the successor gets a tree, the merge of each branch the
 * earlier agent and its forerunners left comes first, the newest first: the earlier agent's own branch, which holds what
 * it merged of its forerunners already, with any conflict there resolved, and then each forerunner's, for what it did
 * not merge, so that no work of theirs is lost. Each question stands on one line in quotes, as data, so that no line of
 * it can open a heading or a header line.
 */
function successorBlock(earlier: Earlier, hasTree: boolean, isSameReading: boolean): string {
  const { name, order, reports, messages, reported, open, tree, forerunners } = earlier
  const branches = [...(tree === null ? [] : [tree.branch]), ...forerunners.map(({ branch }) => branch).reverse()]
  const merges = hasTree
    ? branches.map((branch, index) => (index === 0 ? briefTexts.mergeFirst : briefTexts.mergeThen)(oneLine(branch)))
    : []
  const left = [
    ...(order === null ? [] : [briefTexts.earlierOrder(oneLine(order))]),
    ...reports.map(({ round, path }) => briefTexts.earlierReport(round, oneLine(path))),
    ...(messages === null ? [] : [briefTexts.earlierMessages(oneLine(messages))]),
    ...(tree === null
      ? []
      : [briefTexts.earlierTree(oneLine(tree.path)), briefTexts.earlierBranch(oneLine(tree.branch))]),
    ...forerunners.flatMap(({ name: forerunner, path, branch, successor }) => [
      briefTexts.forerunnerTree(oneLine(forerunner), oneLine(successor), oneLine(path)),
      briefTexts.forerunnerBranch(oneLine(forerunner), oneLine(successor), oneLine(branch)),
    ]),
  ]
  const asked = (heading: string, questions: readonly string[]): string[] =>
    questions.length === 0 ? [] : [heading, listOf(questions.map(onOneLine))]
  const paragraphs = [
    section(briefTexts.succession, merges.join('\n\n')),
    [(earlier.isOfFix === true ? briefTexts.readFor : briefTexts.takeUp)(oneLine(name)), ...(left.length === 0 ? [] : [listOf(left)])].join('\n'),
    isSameReading ? briefTexts.sameReading : '',
    asked(briefTexts.reportedQuestions(reported?.round ?? 0), reported?.questions ?? []).join('\n'),
    asked(briefTexts.earlierQuestions, open).join('\n'),
  ]
  // The heading stands also where nothing is merged.
  const [first, ...rest] = paragraphs
  return [first === '' ? `## ${briefTexts.succession}` : first, ...rest.filter((one) => one !== '')].join('\n\n')
}

/**
 * What ends a line, as the body of a class of a regular expression: CR and LF, NEL (U+0085), the line and paragraph
 * separators (U+2028, U+2029), and form feed and vertical tab. Each forces a break in Unicode's line breaking (UAX #14),
 * and the Unicode Standard's section 5.8, "Newline Guidelines", counts all but vertical tab. A text on one line holds
 * none, and the notes are indented after each.
 */
export const lineBreaks = '\\r\\n\\f\\v\\u0085\\u2028\\u2029'
const breaksInRun = new RegExp(`\\s*[${lineBreaks}]+\\s*`, 'g')
const lineBreak = new RegExp(`\\r\\n|[${lineBreaks}]`)
const eachBreak = new RegExp(`[${lineBreaks}]`, 'g')

/**
 * A value written as JSON on one line, so that a text of somebody else's cannot word a line of ours: JSON writes CR, LF,
 * form feed and vertical tab as escapes, and each break it keeps as it is is written as one too.
 */
export const onOneLine = (value: JsonValue): string =>
  JSON.stringify(value).replace(eachBreak, (one) => `\\u${one.charCodeAt(0).toString(16).padStart(4, '0')}`)

/** A text as it stands where it holds no line break, and else as `onOneLine` writes it. */
export const asOneLine = (text: string): string => (text.search(eachBreak) === -1 ? text : onOneLine(text))

/** A typed text on one line: a line break in it would start a line of its own, such as a heading or a second `Base:`. */
const oneLine = (text: string): string => text.replace(breaksInRun, ' ')

/** Each line of the text indented, each line break written as LF. */
const indented = (text: string): string =>
  text
    .split(lineBreak)
    .map((line) => `    ${line}`)
    .join('\n')
const quoted = (path: string): string => `\`${path}\``
const listOf = (lines: readonly string[]): string => lines.map((line) => `- ${line}`).join('\n')
const section = (heading: string, body: string): string => (body === '' ? '' : `## ${heading}\n\n${body}`)
