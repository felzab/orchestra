/** What `undo` says of the plan and the log, each behind the sentence on the commit. */
export const undoPartTexts = {
  open: (item: string, title: string): string => `${item} is open again in the plan: "${title}".`,
  landed: (item: string, commit: string): string => `${item} counts as landed in the plan, by ${commit}.`,
  logged: 'The log of the work holds the undo.',
}
