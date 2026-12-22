/** What `status` says of the branches of ended sessions. */
export const branchSectionTexts = {
  heading:
    'Git branches of ended sessions on this computer. Orchestra deletes each one once it sees that its work is merged:',
  branch: (branch: string, session: string, hasChanges: boolean): string =>
    `- ${branch}, of the session ${session}` +
    (hasChanges ? '; it stays while the folder stands on it and holds changes that are in no Git commit yet' : ''),
}
