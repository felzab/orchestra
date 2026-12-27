// Which pages of `guide/` an agent gets, decided by its job. The prompt puts them in this order, each whole, before the
// project's goal additions, the job's page and the order.
import type { Job } from './jobs.ts'
import { typeOf } from './jobs.ts'
import type { Stage } from './records.ts'

/** Whether a path is text for readers, which gets the writing page and not the coding one. */
export const isReaderText = (path: string): boolean => /\.(md|mdx|txt|rst|adoc|docx?|docm|odt|pdf|pptx?|pptm|odp)$/i.test(path)

/**
 * Which of the coding and the writing page whoever reads one item holds it against: each only with the checklists that go
 * with it, and where the item holds something of its kind.
 */
export const heldPages = (
  { code, words }: { readonly code: boolean; readonly words: boolean },
  paths: readonly string[],
): { readonly code: boolean; readonly writing: boolean } => ({
  code: code && (paths.length === 0 || !paths.every(isReaderText)),
  writing: words && paths.some(isReaderText),
})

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
  /** Whether it reads a large work, as `readsLarge` says. */
  readonly isOfLarge?: boolean
}

/** The page that says how such an agent does its job: that of the job, or for a reader of a large work one of its own. */
export const jobPage = (root: string, { job, isOfLarge = false }: Pick<PagesFor, 'job' | 'isOfLarge'>): string =>
  `${root}/jobs/${isOfLarge ? 'review-large' : job}.md`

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
  const isGiven = (name: string): boolean => checklists.some((path) => path.endsWith(`/${name}.md`))
  const isTextRead = stage !== 'whole' || isGiven('words')
  const readsBoth = job === 'review-code' && holdsBoth && isTextRead
  // One who tries out can stand in for a reader who could not open the files. Its lists tell it from any other.
  const standsIn = { code: isGiven('contract'), words: isGiven('words') }
  const held = job === 'review-proof' ? heldPages(standsIn, paths) : { code: false, writing: false }
  // Who reads the words of the whole looks at those in code too.
  const readsWords = job === 'review-words' || (job === 'review-proof' && stage === 'whole' && standsIn.words)
  const pages: [string, boolean][] = [
    ['goals', job === 'review-intent' || job === 'read-plan' || (builds && isPlanSession)],
    ['method', true],
    ['traps', typeOf(job) !== 'reviewer'],
    ['code', isCode || held.code || job === 'review-code'],
    ['writing', isWords || readsBoth || held.writing || readsWords],
  ]
  return pages.filter(([, isHeld]) => isHeld).map(([page]) => `${root}/guide/${page}.md`)
}
