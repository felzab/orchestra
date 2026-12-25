import { dueTexts } from './due.ts'
import { secretStrings } from './secrets.ts'
import { listed } from './stop.ts'

const named = (numbers: readonly number[]): string => listed(numbers.map((number) => `ruling ${String(number)}`))

/**
 * The numbers, and what they are for: a dialog's answer holds for its question alone until `rule` widens it. It sets no
 * value, and by its number `rule` gives it none.
 */
const recordedAs = (numbers: readonly number[]): string =>
  (numbers.length === 1
    ? `as ${named(numbers)}, for its question alone. Where it holds for longer, call rule with that number and the reach.`
    : `in their order, as ${named(numbers)}, each for its question alone. Where one holds for longer, call rule with its number and the reach.`) +
  ' Where one gives a setting a value for this session or this work, call rule with "words", "reach" and "sets" instead.'

/** What the model reads beside the result of a dialog, or in the answer of `open`. */
export const dialogTexts = {
  /**
   * In the place of a dialog, once for each report and each item, of which it says what `dueTexts.ready` does. `unread` is
   * the sentence on the reading of the requirements, where one is due.
   */
  notYet: (reports: readonly { readonly name: string; readonly round: number }[], ready: readonly string[], unread: readonly string[] = []): string =>
    [
      'The dialog did not open, since nothing goes out while it waits for the person. First do this:',
      ...reports.map(({ name, round }) => dueTexts.unjudged(name, round)),
      ...unread,
      ...(ready.length === 0
        ? []
        : [
            `${listed(ready)} can begin: send out an agent for each, or leave it where you build it yourself, since one reader can hold the whole work, or where it waits for something.`,
          ]),
      'Then make the same call again. Where one of these needs their answer first, make it at once: the dialog then opens.',
    ].join(' '),
  recorded: (numbers: readonly number[]): string =>
    `Orchestra recorded ${numbers.length === 1 ? 'this answer' : 'these answers,'} ${recordedAs(numbers)}`,
  unrecorded:
    "Orchestra could not record what the person answered here, so it does not stand in the work's record: record each answer with the operation rule, in the person's own words, and close with settle, by the number rule gives, each open question it answers.",
  /**
   * The ledger then still shows an answered question as open, or lacks one that was left open. `numbers` are those of the
   * rulings this dialog gave.
   */
  questions: (numbers: readonly number[]): string =>
    "Orchestra could not bring the work's open questions up to date with this dialog. " +
    (numbers.length === 0
      ? ''
      : `Where a question that was answered here still stands open, close it with the operation settle, by the number of its ruling: ${named(numbers)}, in the order of the answers. `) +
    'Put each one the person left open to them again later.',
  /** Its entry is closed by any answer, so nothing else says any more what is to be done, or that a fault they leave stands. */
  finding: (id: string, ruling: number): string =>
    `${id} was a finding, which this answer closed. Where the answer asks for something to be built, enter its requirement with \`plan\` and the source "ruling ${String(ruling)}"; where it changes or drops a requirement that stands, call \`amend\` with that ruling; otherwise name "ruling ${String(ruling)}" with \`plan\` in "context". ` +
    'Where it changes how the work is done, change the plan or the orders still to come now. Where a fault is to stay as it is, ' +
    'open it anew with `settle`, as the finding it was and held by the person, and then name its new number in "leave" with that ruling.',
  /** The model alone reads what stands beside a result, so it is asked to pass the sentence on. */
  notKept: `Tell the person this of their answer in the dialog: ${secretStrings.notKept}`,

  // Of what was answered before `open`
  keptRecorded: (numbers: readonly number[]): string =>
    `Orchestra recorded what the person answered before the work was open, ${recordedAs(numbers)}`,
  keptUnwritten:
    "What the person answered before the work was open does not stand in the work's record yet. Make the same call of open again, which writes it down.",
  /** Where the session goes on with a work that stood already, nobody can tell whether the answers were meant for it. */
  keptApart: (questions: readonly string[]): string =>
    `What the person answered to these questions after they typed start stands in no record, since this work was there before: ${questions.map((question) => JSON.stringify(question)).join(', ')}. Record with the operation rule, in the person's own words, what of it belongs to this work.`,
}

/** The names of the steps, as the record of a fault gives them. */
export const dialogSteps = {
  take: 'take what came of the dialog',
  record: 'record what the person answered in the dialog',
  questions: 'bring the open questions up to date with the dialog',
}
