// What `begin` says of works whose folder is gone.
import { asOneLine } from '../core/order.ts'
import type { Work } from '../core/records.ts'
import { statePage, workTexts } from './work.ts'

const recipe = `${statePage}#the-projects-folder-was-moved-or-renamed`

export const movedFolderTexts = {
  /** Before the lines of `moved`. How the person is asked about them stands on the page of the start. */
  offer:
    'The folder of these unfinished works is not on this computer any more, as after a move, a rename or a copy from ' +
    'another computer, the likeliest first. If this folder is the one of such a work, ' +
    '/orchestra:do begin work=<its name> brings it here and goes on with it:',
  moved: ({ name, workspace }: Work, at: string): string =>
    `- "${asOneLine(name)}", last worked on ${at.slice(0, 10)}, in the folder ${asOneLine(workspace)}`,

  /** `others` are the other works of the old folder. */
  brought: (work: string, others: readonly string[], from: string, to: string): string =>
    `"${work}" was in the folder ${asOneLine(from)}, which is gone, and now belongs to ${to}.` +
    (others.length === 0 ? '' : ` So do the other works from there: ${others.map((name) => `"${name}"`).join(', ')}.`),
  notRepaired: (words: string): string =>
    `Git did not find every agent's copy of the project in this folder again. It said:\n${workTexts.quote(words)}\n` +
    `${recipe} says how to tell Git where a copy lies.`,
  /** Behind the sentence on the file that stopped it. */
  cutShort: (work: string): string =>
    `So "${work}" does not belong to this folder yet. /orchestra:do begin work=${work} goes on with what is left to change.`,

  /** For the recipe by hand. */
  byHand: `Where none names it and the project's folder was moved or renamed, do first what ${recipe} says.`,
}

export const movedFolderSteps = {
  bring: 'write the new folder into what was kept of the old one',
}
