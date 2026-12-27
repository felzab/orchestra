/** What `undo` says of the plan and the log, each behind the sentence on the commit. */
export const undoPartTexts = {
  open: (item: string, title: string): string => `${item} is open again in the plan: "${title}".`,
  /** Where another landing of the item still stands, by this commit. */
  stands: (item: string, title: string, commit: string): string =>
    `Another part of ${item} still stands, by the Git commit ${commit}, so the plan goes on counting ${item} as done: "${title}".`,
  /** The same where an undo was taken back. */
  isBack: (item: string, title: string, commit: string): string =>
    `The plan counts ${item} as done again, by the Git commit ${commit}: "${title}".`,
  logged: 'The log of the work holds the undo.',
}
