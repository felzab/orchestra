// An agent's order, rendered from the plan. The coordinator types none of it but the notes, and the notes grant nothing:
// what the agent may write comes from its list of admitted places alone, so no sentence of the order can contradict it.
import { briefTexts } from '../text/brief.ts'
import type { Setting } from './config.ts'
import type { Job } from './jobs.ts'
import { typeOf } from './jobs.ts'
import { guidePages } from './pages.ts'
import type { AdmittedPlace } from './places.ts'
import type { Plan, PlannedItem, Session } from './records.ts'
import type { BriefPart, JsonValue } from './types.ts'

/** What an order is rendered from. */
export interface Order {
  readonly name: string
  readonly job: Job
  readonly round: number
  readonly item: PlannedItem
  readonly session: Session
  /** The session's branch and its commit, or `null` where the folder has no git. */
  readonly base: { readonly branch: string; readonly commit: string } | null
  /** The plugin's folder, as `$.plugin.root` gives it. */
  readonly root: string
  /** Whether the session is the work's plan session, the one named `<work>-plan`. */
  readonly isPlanSession: boolean
  /** Whether the job's page stands in the plugin's `jobs/`. */
  readonly hasJobPage: boolean
  /** As `admittedPlaces` gives them. */
  readonly places: readonly AdmittedPlace[]
  /** Every requirement of the plan; the order holds the item's. */
  readonly requirements: NonNullable<Plan['requirements']>
  /** The work's folder, whose own `design/` and `specs/` hold a plan session's documents. */
  readonly workFolder: string
  /** `tree.setup` as it is in force. */
  readonly treeSetup: Setting
  /** What a successor's order says of the agent whose work it takes up, as `successorLines` gives it; empty for any other. */
  readonly successor: readonly string[]
  /** The name of the agent whose work this one takes up, for the header line `Succeeds:`; left out where it follows none. */
  readonly succeeds?: string
  /** The paths of the checklists that apply. */
  readonly checklists: readonly string[]
  readonly notes: string | null
}

/** The text of the order, each part in its place; a part with nothing to say is left out. */
export async function renderOrder(order: Order, parts: readonly BriefPart[]): Promise<string> {
  const { name, job, round, item, session, base, root, notes } = order
  const facts = { item, job, session }
  const added = await Promise.all(parts.filter((part) => part.applies(facts)).map((part) => part.text(facts)))
  const header = [
    briefTexts.agent(name),
    briefTexts.job(job),
    briefTexts.item(item.id, oneLine(item.title)),
    briefTexts.round(round),
  ]
  if (order.succeeds !== undefined) header.push(briefTexts.succeeds(oneLine(order.succeeds)))
  if (base !== null) header.push(briefTexts.base(base.branch, base.commit))
  const pages = guidePages(root, { job, paths: item.paths, isPlanSession: order.isPlanSession })
  if (order.hasJobPage) pages.push(`${root}/jobs/${job}.md`)
  const always = [briefTexts.report, briefTexts.pageRule]
  if (typeOf(job) !== 'reviewer') always.push(briefTexts.question)
  const blocks = [
    header.join('\n'),
    order.successor.join('\n'),
    section(briefTexts.pages, listOf(pages.map(quoted))),
    placesSection(order),
    section(
      briefTexts.requirements,
      listOf(
        order.requirements
          .filter(({ id }) => item.requirements.includes(id))
          .map(({ id, statement, source, proof }) =>
            briefTexts.requirement(id, oneLine(statement), oneLine(source), oneLine(proof)),
          ),
      ),
    ),
    section(
      briefTexts.premises,
      listOf(item.premises.map(({ claim, source }) => briefTexts.premise(oneLine(claim), oneLine(source)))),
    ),
    section(briefTexts.paths, listOf(item.paths.map((path) => quoted(oneLine(path))))),
    section(briefTexts.checklists, listOf(order.checklists.map((path) => quoted(oneLine(path))))),
    ...added,
    section(briefTexts.always, always.join('\n\n')),
    // Every line indented, the notes are one block of text, in which no line is a heading, a list or a header line, so
    // they cannot open a section that grants a place.
    notes === null ? '' : section(briefTexts.notes, indented(notes)),
  ]
  return `${blocks.filter((block) => block !== '').join('\n\n')}\n`
}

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
  readonly name: string
  /** Each path is one that stands, or `null` where none does. */
  readonly order: string | null
  /** The stored report of each round that stands, in the order of the rounds. */
  readonly reports: readonly { readonly round: number; readonly path: string }[]
  readonly messages: string | null
  /** As the agent wrote them: those of its last stored report, then those still open in the ledger. */
  readonly questions: readonly string[]
  /** As its record names them, each `null` where it does not. */
  readonly tree: string | null
  readonly branch: string | null
}

/**
 * The block a successor's order adds after its header. Where the successor gets a tree and the earlier agent had a
 * branch, the merge of that branch comes first, so that no work of the earlier agent is lost. Each question stands on one
 * line in quotes, as data, so that no line of it can open a heading or a header line.
 */
export function successorLines(earlier: Earlier, hasTree: boolean): string[] {
  const { name, order, reports, messages, questions, tree, branch } = earlier
  const merge = hasTree && branch !== null ? [briefTexts.mergeFirst(oneLine(branch)), ''] : []
  const left = [
    ...(order === null ? [] : [briefTexts.earlierOrder(oneLine(order))]),
    ...reports.map(({ round, path }) => briefTexts.earlierReport(round, oneLine(path))),
    ...(messages === null ? [] : [briefTexts.earlierMessages(oneLine(messages))]),
    ...(tree === null ? [] : [briefTexts.earlierTree(oneLine(tree))]),
    ...(branch === null ? [] : [briefTexts.earlierBranch(oneLine(branch))]),
  ]
  const asked = questions.length === 0 ? [] : ['', briefTexts.earlierQuestions, listOf(questions.map(onOneLine))]
  return [
    `## ${briefTexts.succession}`,
    '',
    ...merge,
    briefTexts.takeUp(oneLine(name)),
    ...(left.length === 0 ? [] : [listOf(left)]),
    ...asked,
  ]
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
