/** The message by which a reader is asked to read the fix of what it found. */
import { questionTexts } from './review-orders.ts'

const listed = (lines: readonly string[]): string => lines.map((line) => `- ${line}`).join('\n')

export const fixMessageTexts = {
  /** The first line of the message. The program reads back the five behind it. */
  readFirst: (page: string): string =>
    `Read \`${page}\` before anything else: it says how to read this fix and what your report has to answer.`,
  heading: 'Reading of a fix',
  commit: 'Commit: ',
  tree: 'Tree: ',
  diff: 'Diff: ',
  findings: 'Findings: ',
  /** The page. */
  asks: [
    'The fix may have mended the findings your message names, and it may change more than they ask for: whether each is closed is yours to say. Read the diff it names, which holds what the fix changed and nothing else, and what that touches in the tree at that commit.',
    'Then call report. In `reread` say of each of these findings whether it is closed or still open, with the evidence. File as a finding only what is wrong in what the fix wrote.',
  ].join('\n'),
  /** The words of these findings, since the message holds their ids alone. */
  named: (findings: readonly string[]): string => ['The findings your message names:', listed(findings)].join('\n'),
  finding: (id: string, weight: string | null, text: string): string => `${id}${weight === null ? '' : `, ${weight}`}: ${text}`,
  /** Behind it, where a checklist holds for what the fix changed. `checklists` are paths. */
  heldTo: (checklists: readonly string[], isCode: boolean): string =>
    [
      `${isCode ? 'The fix changes code. ' : ''}Hold what it wrote, and what it may break elsewhere, against these too:`,
      listed([...checklists.map((path) => `\`${path}\``), ...(isCode ? [questionTexts.shown, questionTexts.misuse] : [])]),
      'What it breaks elsewhere is a finding of the fix as well.',
    ].join('\n'),
}
