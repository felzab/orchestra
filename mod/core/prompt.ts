// The prompt an agent of orchestra's starts with, which the dispatch puts in place of the coordinator's. It holds each
// part whole, in this order: the guide pages, the project's goal additions, the job's page, the order, and a last line
// that names the order's file.
import { dispatchTexts } from '../text/dispatch.ts'
import type { PagesFor } from './pages.ts'
import { guidePages } from './pages.ts'

/** The absolute paths of the files the prompt is made of, but for the order, whose path its writer gives. */
export interface PromptFiles {
  readonly pages: readonly string[]
  /** The project's own, which every agent of the project reads whole. */
  readonly goalAdditions: string
  /** It may not be in the tree yet: such a job is briefed without one. */
  readonly jobPage: string
}

/** Where the parts of an agent's prompt are read. `root` is the plugin's folder and `workspace` the project's. */
export function promptFiles(root: string, workspace: string, given: PagesFor): PromptFiles {
  return {
    pages: guidePages(root, given),
    goalAdditions: `${workspace}/.claude/orchestra/goals.md`,
    jobPage: `${root}/jobs/${given.job}.md`,
  }
}

/** The texts the prompt is made of, each as its file holds it. */
export interface PromptParts {
  /** The guide pages, in the order `guidePages` gives them. */
  readonly pages: readonly string[]
  /** `null` where the project has no such file. */
  readonly goalAdditions: string | null
  /** `null` where the job's page is not in the tree. */
  readonly jobPage: string | null
  readonly order: string
  /** The absolute path of the order's file. */
  readonly orderPath: string
}

/** The whole prompt. A blank line stands between two parts, and each part is otherwise as it was given. */
export function promptOf({ pages, goalAdditions, jobPage, order, orderPath }: PromptParts): string {
  const parts = [...pages, goalAdditions, jobPage, order].filter((part) => part !== null)
  const lines = parts.map((part) => (part.endsWith('\n') ? part : `${part}\n`))
  return [...lines, dispatchTexts.orderLine(orderPath)].join('\n')
}
