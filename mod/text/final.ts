/** What is said at the end of a work of several sessions. */
const nobody = 'Nobody reads the whole of this work once more, so no order was written:'

export const finalTexts = {
  // Why there is no last reading, for the coordinator
  oneSession: `${nobody} it was built in one session.`,
  noneThorough: `${nobody} none of its sessions went at the level "thorough".`,
  notLast: 'Another session of this work is still planned, and the whole is read at the end of the last one. No order was written.',
  lowered: `${nobody} the person set the level of its last session lower.`,
  proofsFirst: (count: number): string =>
    `${count === 1 ? 'One requirement of an earlier session has a command as its proof' : `${String(count)} requirements of earlier sessions have a command as their proof`}, ` +
    'and no accepted report says what running it on the final result gave. No order was written. Give the plan an item with ' +
    'the field "stage" as "final", with a title and neither paths nor requirements, and call `brief` for it with the job ' +
    '`proof`, which writes these proofs into the order itself. Once that report is judged, make this call again.',

  /** Why the session stays open. */
  unread:
    'The whole work was not read once more by agents that built none of it. Call `review` with the stage `final`, which ' +
    'names what has to come before.',

  // In the order of its readers, who hold all of the work and not one session
  amendments: 'The amendments of the work:',
  noAmendment: 'No amendment was made in this work.',
}

/** Each step, as the log and the stored report of a fault name it. */
export const askAboutFinal = 'see whether the whole work was read once more'
