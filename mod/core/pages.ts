// Which pages of `guide/` an agent gets, decided by its job. The prompt puts them in this order, each whole, before the
// project's goal additions, the job's page and the order.
import type { Job } from './jobs.ts'
import { typeOf } from './jobs.ts'
import type { Stage } from './records.ts'

/** Whether a path is text for readers, which gets the writing page and not the coding one. */
export const isReaderText = (path: string): boolean => /\.(md|mdx|txt|rst|adoc|docx|odt|pdf|pptx|odp)$/i.test(path)

/** What the pages are chosen by. */
export interface PagesFor {
  readonly job: Job
  /** The item's paths, as the plan holds them, or in an order of the review those that are read. */
  readonly paths: readonly string[]
  /** Whether the session is the work's plan session, the one named `<work>-plan`. */
  readonly isPlanSession: boolean
  /** The stage of the review an order is for. Missing in one that `review` did not write. */
  readonly stage?: Stage
  /** The paths of the checklists the order names. */
  readonly checklists?: readonly string[]
}

/**
 * The absolute paths of the guide pages an agent gets, in the order the prompt gives them. `root` is the plugin's
 * folder, as `$.plugin.root` gives it. `dependency-fault.md` stands in no list: the notes of such a repair name it.
 */
export function guidePages(root: string, { job, paths, isPlanSession, stage, checklists = [] }: PagesFor): string[] {
  const builds = job === 'build' || job === 'fix'
  const forReaders = paths.filter(isReaderText)
  // An item with no path gets both pages, as one with both kinds does.
  const isCode = builds && (paths.length === 0 || forReaders.length < paths.length)
  const isWords = builds && (paths.length === 0 || forReaders.length > 0)
  // The one reader of an item of both kinds judges its text too. Over the whole nobody has to do that again, but for a text
  // outside every item, for which the order then names the list on words.
  const holdsBoth = forReaders.length > 0 && forReaders.length < paths.length
  const isTextRead = stage !== 'whole' || checklists.some((path) => path.endsWith('/words.md'))
  const readsBoth = job === 'review-code' && holdsBoth && isTextRead
  const pages: [string, boolean][] = [
    ['goals', job === 'review-intent' || job === 'read-plan' || (builds && isPlanSession)],
    ['method', true],
    ['traps', typeOf(job) !== 'reviewer'],
    ['code', isCode || job === 'review-code'],
    ['writing', isWords || readsBoth || job === 'review-words'],
  ]
  return pages.filter(([, isGiven]) => isGiven).map(([page]) => `${root}/guide/${page}.md`)
}
