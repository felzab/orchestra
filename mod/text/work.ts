/** What a person or Claude reads where a work is opened or gone on with. */
export const workTexts = {
  // What `open` answers
  needsFields:
    'a new work needs "kind" and "request" beside "work", and a planned session needs "session" and neither of the two',
  opened: (session: string, work: string, folder: string): string =>
    `Session "${session}" of the work "${work}" is open. Its files stand in ${folder}.`,
  openAlready: (session: string, work: string): string =>
    `Session "${session}" of the work "${work}" is open already, so no second one was made.`,

  noWork: (work: string): string => `There is no work named "${work}".`,
  elsewhere: (work: string, folder: string): string => `The work "${work}" goes on in the folder ${folder}.`,
  workEnded: (work: string): string => `The work "${work}" has ended.`,
  otherOpen: (session: string): string => `Session "${session}" of this work has not ended yet.`,
  sessionOver: (session: string): string => `Session "${session}" is over, so it is not opened again.`,
  notPlanned: (session: string, planned: readonly string[]): string =>
    `The plan holds no session "${session}". ` +
    (planned.length === 0 ? 'No session is planned.' : `Planned: ${planned.join(', ')}.`),

  // Where something does not go through
  onNetwork:
    'Orchestra cannot work in a network folder. Copy the project to a folder on this computer and start there.',
  unreadable: (path: string, line: number | null, reason: string): string =>
    `${path}${line === null ? '' : `, line ${String(line)},`} cannot be read: ${reason}.`,
  stopped:
    'Orchestra stopped before it was done, since another conversation took this folder or Claude Code ended the call.',
}

/** The names of the steps, as the answer gives them where one breaks. */
export const workSteps = {
  findNames: 'look for the names that are taken',
  readVersion: "read orchestra's own version",
  maskRequest: 'take secrets out of the request',
  takeFolder: 'name this conversation for the folder',
  writeRequest: 'write the request',
  writeWork: 'write the record of the work',
  writePlan: "change the session's state in the plan",
  writeLog: 'write the line of the log',
}
