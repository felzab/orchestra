/** What stands beside a landing that went through, where something of an agent's copy stays. */
export const afterLandingTexts = {
  /** Behind the reason why a copy or a branch was left as it was. */
  giveUp: (name: string): string =>
    `Look at what is left there. If nobody needs it, call "discard" for ${name}: the work that landed stays in the ` +
    'project, and what did not land is kept on a Git branch for some days.',
  /** `told` is the sentence on the agent's record. */
  unread: (name: string, told: string): string =>
    `${told} So the copy of the project and the Git branch of ${name}, whose work landed with this, stay.`,
}
