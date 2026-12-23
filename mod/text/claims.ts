// What is said of the path a writer holds.
export const claimTexts = {
  /** The refusal of another writer's change. `path` is relative to the repository's root. */
  held: (path: string, holder: string): string =>
    `The agent "${holder}" holds \`${path}\` until its work lands or is discarded: leave the file as it is, and message ` +
    'the coordinator where your work needs a change in it.',

  /** Why a claim was closed, as its line in the ledger keeps it. */
  landed: (name: string): string => `The work of ${name} is merged in Git.`,
  discarded: (name: string): string => `The work of ${name} was discarded.`,
  kept: (name: string): string => `You said to keep what ${name} left as it is, so it waits for no merge.`,
  ended: (name: string): string => `${name} ended, and its own folder and its branch in Git hold no change.`,
  /** For a claim that outlived its agent, met by the next writer. */
  left: (name: string): string => `${name} does not run, and no work of it waits to be merged in Git.`,
}

/** The names of the steps, as a fault gives them. */
export const claimSteps = {
  findWriter: 'find the writer whose change it is',
  claim: 'claim the path a writer changes',
  endClaims: "close an agent's claims on paths",
  takeClaims: "take over the earlier agent's claims on paths",
}
