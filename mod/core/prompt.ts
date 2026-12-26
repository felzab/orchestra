// The prompt an agent of orchestra's starts with, which the dispatch puts in place of the coordinator's. It holds each
// part whole, each in a document that names its file, in this order: the guide pages, the project's goal additions, the
// job's page and the order; and after them a last line that names the order's file.
//
// In the modes `auto` and `plan` the call goes on as it came, and the agent reads what its order names, so a part added
// here has to be named there too.
import { dispatchTexts } from '../text/dispatch.ts'
import type { PagesFor } from './pages.ts'
import { guidePages, jobPageOf } from './pages.ts'

/** The absolute paths of the files the prompt is made of, but for the order, whose path its writer gives. */
export interface PromptFiles {
  readonly pages: readonly string[]
  /** The project's own, which every agent of the project reads whole. */
  readonly goalAdditions: string
  /** As `jobPageOf` gives it. */
  readonly jobPage: string | null
}

/** Where the parts of an agent's prompt are read. `root` is the plugin's folder and `workspace` the project's. */
export function promptFiles(root: string, workspace: string, given: PagesFor): PromptFiles {
  return {
    pages: guidePages(root, given),
    goalAdditions: `${workspace}/.claude/orchestra/goals.md`,
    jobPage: jobPageOf(root, given.job),
  }
}

/** One file of the prompt: its absolute path, and its text as the file holds it. */
interface PromptPart {
  readonly path: string
  readonly text: string
}

/** The files the prompt is made of. */
export interface PromptParts {
  /** The guide pages, in the order `guidePages` gives them. */
  readonly pages: readonly PromptPart[]
  /** `null` where the project has no such file. */
  readonly goalAdditions: PromptPart | null
  /** `null` where the job has none, and where it could not be read, as with any page: the order names it. */
  readonly jobPage: PromptPart | null
  readonly order: PromptPart
}

/**
 * The whole prompt: each part in a document whose source names its path, the goal additions' as the project's own, so
 * that the agent can tell which pages it has; then a blank line and the line that names the order's file. A part's text
 * stands whole, with a line break added where it has no last one.
 */
export function promptOf({ pages, goalAdditions, jobPage, order }: PromptParts): string {
  const { documentsHead, documentsFoot, documentHead, documentFoot, goalAdditionsSource, orderLine } = dispatchTexts
  const sourced = [
    ...pages.map((page) => ({ ...page, source: page.path })),
    ...(goalAdditions === null ? [] : [{ ...goalAdditions, source: goalAdditionsSource(goalAdditions.path) }]),
    ...[jobPage, order].flatMap((part) => (part === null ? [] : [{ ...part, source: part.path }])),
  ]
  const documents = sourced.map(({ source, text }, index) => {
    const whole = text.endsWith('\n') ? text : `${text}\n`
    return `${documentHead(index + 1, source)}${whole}${documentFoot}`
  })
  return `${documentsHead}${documents.join('')}${documentsFoot}\n${orderLine(order.path)}`
}
