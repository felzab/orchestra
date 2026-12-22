/** What stands beside a landing that went through, where something of an agent's copy stays. */
export const afterLandingTexts = {
  /** `told` is the sentence on the agent's record. */
  unread: (name: string, told: string): string =>
    `${told} So the copy of the project and the Git branch of ${name}, whose work landed with this, stay.`,
}
