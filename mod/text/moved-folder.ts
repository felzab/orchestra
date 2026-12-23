// What `begin` says of works whose folder is gone.
import { asOneLine } from '../core/order.ts'
import type { Work } from '../core/records.ts'
import { statePage, workTexts } from './work.ts'

const recipe = `${statePage}#the-projects-folder-was-moved-or-renamed`

export const movedFolderTexts = {
  /** Before the lines of `moved`. How the person is asked about them stands on the page of the start. */
  offer:
    'The folders of these unfinished works were not found on this computer. They may have been moved or renamed, or lie ' +
    'on a drive that is not connected now: then connect it and change nothing here. The likeliest stands first. If this ' +
    'folder is the one of such a work, /orchestra:do begin work=<its name> brings the work here, with every other work of ' +
    'its old folder, and goes on with it:',
  moved: ({ name, workspace }: Work, at: string): string =>
    `- "${asOneLine(name)}", last worked on ${at.slice(0, 10)}, in the folder ${asOneLine(workspace)}`,

  /** `others` are the other works of the old folder, each of which has its own place in the new one. */
  brought: (work: string, others: readonly string[], from: string, to: string): string =>
    `"${work}" belonged to the folder ${asOneLine(from)} and now belongs to ${to}.` +
    (others.length === 0
      ? ''
      : ` The other works of the old place were brought along: ${others.map((name) => `"${name}"`).join(', ')}.`),
  notRepaired: (words: string): string =>
    `Git did not find every agent's copy of the project in this folder again. It said:\n${workTexts.quote(words)}\n` +
    `${recipe} says how to tell Git where a copy lies.`,
  /** Where the project holds copies that Git has to find again. */
  gitMissing:
    "Git is missing on this computer, and only Git can take back the agents' copies of the project in this folder. " +
    'Install it first.',
  /** A worktree that was moved with its project is refused until Git was told in the main checkout. */
  gitRefuses: (words: string): string =>
    `${workTexts.gitRefusal(words)}\n\nIf this folder is a Git worktree in a project that was moved, open the main folder of ` +
    'that project and type /orchestra:start there first.',
  /** Behind the sentence on what stopped it. */
  cutShort: (work: string): string =>
    `So "${work}" does not belong to this folder yet. /orchestra:do begin work=${work} goes on with what is left to change.`,

  /** For the recipe by hand. */
  byHand: `Where none names it and the project's folder was moved or renamed, do first what ${recipe} says.`,
}

export const movedFolderSteps = {
  bring: 'write the new folder into what was kept of the old one',
}
