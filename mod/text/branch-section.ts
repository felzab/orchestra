/** What `status` says of the branches of ended sessions. */
export const branchSectionTexts = {
  heading: 'Branches of ended sessions. Orchestra deletes each once all its work is merged:',
  branch: (branch: string, session: string, hasChanges: boolean): string =>
    `- ${branch}, of the session ${session}` +
    (hasChanges ? '; it stays while it is checked out with changes that are in no commit' : ''),
}
