/** The message by which a reader is asked to read the fix of what it found. */
import { questionTexts } from './review-orders.ts'

/** Said on the page, since the program reads the line `Tree:` of the message back as a path alone. */
const lookInto =
  'Where you have a tree of your own, Claude Code lets you run Git in that one alone: look into the tree your message names with `ls`, with `diff` or by reading its files.'

const listed = (lines: readonly string[]): string => lines.map((line) => `- ${line}`).join('\n')

export const fixMessageTexts = {
  /** The first line of the message. The program reads back the lines behind it. */
  readFirst: (page: string): string =>
    `Read \`${page}\` before anything else: it says how to read this fix and what your report has to answer.`,
  heading: 'Reading of a fix',
  commit: 'Commit: ',
  tree: 'Tree: ',
  diff: 'Diff: ',
  findings: 'Findings: ',
  /** Only where the item was given one, or one got other words, since it was read. */
  requirements: 'Requirements: ',
  /** The page. */
  asks: [
    'The fix may have mended the findings your message names, and it may change more than they ask for: whether each is closed is yours to say. Read the diff it names, which holds what the fix changed and nothing else, and what that touches in the tree at that commit.',
    lookInto,
    'Then call report. In `reread` say of each of these findings whether it is closed or still open, with the evidence. File as a finding only what is wrong in what the fix wrote or what it breaks elsewhere.',
  ].join('\n'),
  /** In its place where the message names requirements alone. */
  asksGiven: (isSeen: boolean): string =>
    [
      isSeen
        ? 'You have read all of this, and none of it has changed since. The diff your message names shows it once more, and the tree holds the project at that commit. What is new stands below.'
        : 'What you have read was changed since, for no finding of yours. Read the diff your message names, which holds what was changed and nothing else, and what that touches in the tree at that commit.',
      lookInto,
      `Then call report, with an empty list as \`reread\`. File as a finding only what ${isSeen ? 'does not meet what stands below' : 'is wrong in what was changed or what it breaks elsewhere'}.`,
    ].join('\n'),
  /** Behind it, for whoever tried the work out, of whom nothing else asks that. A new agent in that one's place has it in its order. */
  useAgain:
    'You tried the work out, so use it here too: go through each flow that the fix touches once more, from its first step to its last, as your order says and with the project as it stands at that commit. Under `done` name each of these runs with its commands, also where every step ended well. What you cannot run here goes in `notVerified`.',
  /**
   * Of files that only a program opens Git says no more than that they differ. `commit` holds the file as it was before the
   * fix.
   */
  unseen: (files: readonly { readonly path: string; readonly commit: string }[]): string =>
    [
      'Of these files the diff shows only that they changed. The command beside each gives the file as it was before the fix: with a shell, compare the two.',
      listed(files.map(({ path, commit }) => `\`${path}\`: \`git show "${commit}:${path}"\``)),
    ].join('\n'),
  /** The words of these findings, since the message holds their ids alone. */
  named: (findings: readonly string[]): string => ['The findings your message names:', listed(findings)].join('\n'),
  finding: (id: string, weight: string | null, text: string): string => `${id}${weight === null ? '' : `, ${weight}`}: ${text}`,
  /** Behind it, those of them that the reader did not find, each with `shownBy`. */
  handed: (findings: readonly string[]): string =>
    ['Others found these, which your message names. You alone are asked about them, so look at the place of each, try its proof where you can, and answer for it like one of your own:', listed(findings)].join('\n'),
  /** Behind the words of one of these. The ledger holds no harm of some, and no proof of what was only read. */
  shownBy: (harm: string, proof: string): string => `${harm === '' ? '' : ` Harm: ${harm}`}${proof === '' ? '' : ` Proof: ${proof}`}`,
  /** Below the words of one that is mended in another way than whoever found it asked for. The coordinator's sentence stands in it. */
  mendedAs: (sentence: string): string =>
    `\n  Whoever has it mended decided: ${sentence}\n  So it is closed where that was done and the harm is gone, though not in the way the finding asked for.`,
  /** Behind it, the requirements the message names, each as the line that an order has of it. */
  given: (requirements: readonly string[]): string =>
    [
      'The item was given these requirements, or these words of them, after it was read, and nobody has held it against them yet. Hold all of the item against each, as the tree has it at that commit, and not the diff alone. Give each its verdict in `requirements`, and say in `evidenceHolds` whether its evidence would fail if what meets it were taken away:',
      listed(requirements),
    ].join('\n'),
  /** Behind it, where a checklist holds for what the fix changed. `checklists` are paths. */
  heldTo: (checklists: readonly string[], isCode: boolean): string =>
    [
      `${isCode ? 'The fix changes code. ' : ''}Hold what it wrote, and what it may break elsewhere, against these too:`,
      listed([...checklists.map((path) => `\`${path}\``), ...(isCode ? [questionTexts.shown, questionTexts.misuse] : [])]),
      ...(checklists.some((path) => path.endsWith('/visual.md')) ? [fixMessageTexts.forLook] : []),
    ].join('\n'),
  /** The program cannot tell from the paths whether what the fix changed shows. */
  forLook: 'Work those on the look and on `accessibility` only where the fix changes what a person sees.',
  /** For the coordinator, before the messages: who found something in the fix and gets none. */
  spared: (readers: readonly string[]): string =>
    `Send ${readers.join(', ')} nothing about this fix: whoever reads it answers for what ${readers.length === 1 ? 'that one' : 'they'} found too.`,
  /** Behind it, where somebody who read at another stage is to read the fix. */
  elsewhere: (fix: string, readers: readonly { readonly name: string; readonly stage: string }[]): string =>
    [...new Set(readers.map(({ stage }) => stage))]
      .map((stage) => {
        const names = readers.filter((one) => one.stage === stage).map(({ name }) => name)
        return `This fix goes to ${names.join(', ')} by a call of its own: \`review\` with "fix" as ${fix} and the stage \`${stage}\`.`
      })
      .join(' '),
  /** For the coordinator, before the message, where the reader has no shell. */
  noShell: (reader: string, files: readonly string[]): string =>
    `${reader} has no program for ${files.join(', ')}, which this fix changed. Where what it found is about one of them, open that ` +
    'yourself with a program at the commit of the fix, and only where the fault is gone close the finding with `settle` as ' +
    '`fixed`, with that commit.',
}
