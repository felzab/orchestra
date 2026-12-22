import { secretStrings } from './secrets.ts'

/** What the model reads beside the result of a dialog, or in the answer of `open`, where something was not written. */
export const dialogTexts = {
  unrecorded:
    "Orchestra could not record what the person answered here, so it does not stand in the work's record: record each answer with the operation rule, in the person's own words.",
  /** The ledger then still shows an answered question as open, or lacks one that was left open. */
  questions:
    "Orchestra could not bring the work's open questions up to date with this dialog: close each one that was answered here with the operation settle, and put each one the person left open to them again later.",
  /** The model alone reads what stands beside a result, so it is asked to pass the sentence on. */
  notKept: `Tell the person this of their answer in the dialog: ${secretStrings.notKept}`,
  keptUnwritten:
    "What the person answered before the work was open does not stand in the work's record yet. Make the same call of open again, which writes it down.",
}

/** The names of the steps, as the record of a fault gives them. */
export const dialogSteps = {
  record: 'record what the person answered in the dialog',
  questions: 'bring the open questions up to date with the dialog',
}
