// What is said where a new writer takes a repair, or a fresh agent a further look, in place of one whose conversation would
// cost more to wake.

export const restedWriterTexts = {
  /** Why the message does not go out. The way past it follows. */
  rests: (writer: string): string =>
    `${writer} last worked more than five minutes ago and its conversation is long, so waking it for this repair costs more than ` +
    `a new writer does. The message was not sent to ${writer}`,
  /** The same where another writer has gone out with its work. */
  takenUp: (writer: string, heir: string): string =>
    `${heir} has taken up the work of ${writer}, so the message was not sent to ${writer}: two writers would mend one part at ` +
    `once. Send it to ${heir} by that name`,
  /** The same where the copy it worked in is gone, as after an undo. */
  nothingLeft: (writer: string, item: string): string =>
    `The copy of the project that ${writer} worked in is gone, so the message was not sent: have ${item} built anew by calling ` +
    'brief with the job build',
  /** Behind `rests`, in front of the order and the call that starts the new one. */
  startNew: (writer: string): string =>
    `Start the new writer by the call below. Its order holds your message already and leads to all that ${writer} left, so write ` +
    'nothing a second time. What else comes up on this work goes to the new writer by its name.',
  /** The same where the order stood before this message. */
  startWaiting: (writer: string): string =>
    `The order of a new writer in place of ${writer} stands since an earlier message, and nobody has gone out with it yet. Start ` +
    'that one by the call below. Its order holds the earlier message: once it runs, send it whatever this one says besides.',
  /** Above the message, in the notes of the new writer's order. */
  writtenTo: (writer: string): string =>
    `This message was written to ${writer}, which no longer runs. The repair is yours, and "your" in it means what ${writer} left.`,
  /** Why the order is taken back where the message goes out all the same. */
  passed: (writer: string): string => `The repair goes to ${writer} after all.`,
}

/** The same of whoever checks a work without a plan. */
export const restedCheckTexts = {
  /** Why the message does not go out. The way past it follows. */
  rests: (checker: string): string =>
    `${checker} last worked more than five minutes ago and its conversation is long, so waking it costs more than a fresh agent ` +
    `does. The message was not sent to ${checker}`,
  /** Behind it, with the call. */
  start: (checker: string, next: string, call: string): string =>
    `Make this call as it stands, in place of any that an earlier answer gave. The order of ${next} will hold your message and ` +
    `names what ${checker} reported, so write nothing a second time:\n${call}`,
}
