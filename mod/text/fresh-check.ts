// What is said where a fresh agent takes a further look, in place of one whose conversation would cost more to wake.

export const freshCheckTexts = {
  /** Why the message does not go out. The way past it follows. */
  rests: (checker: string): string =>
    `${checker} last worked more than five minutes ago and its conversation is long, so waking it costs more than a fresh agent ` +
    `does. The message was not sent to ${checker}`,
  /** Behind it, with the call. */
  start: (checker: string, next: string, call: string): string =>
    `Make this call as it stands, in place of any that an earlier answer gave. The order of ${next} will hold your message and ` +
    `names what ${checker} reported, so write nothing a second time:\n${call}`,
}
