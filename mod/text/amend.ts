// What the coordinator reads where `amend` is called.
const quoted = (words: string): string => JSON.stringify(words)
const listed = (names: readonly string[]): string => names.join(', ')

/** `field` is a field of the call, as `changes[0]`. Those of a refused call are clauses without a full stop. */
export const amendTexts = {
  // A call that is refused
  noSession: (work: string): string =>
    `No session of the work "${work}" is open, and each tells the person what was amended in it. So nothing was changed. ` +
    'Open the next session with `open`, then make the same call again.',
  missing: (field: string): string => `"${field}" is missing: an amendment says why, what shows it and what going back costs`,
  notInPlan: (field: string, id: string): string =>
    `"${field}" names ${id}, which the plan does not hold: \`plan\` adds a requirement and gives its id`,
  twice: (field: string, id: string): string => `"${field}" names ${id} a second time: give all that changes of it once`,
  droppedAlready: (id: string, ruling: number): string =>
    `${id} was given up by ruling ${String(ruling)}, so nothing of it changes: \`plan\` adds what is wanted now as a new one`,
  oneAlone: (field: string): string =>
    `"${field}" has to give one thing: a new "statement", a new "proof" or both, or "added", "notBuilt" or "dropped" at true`,
  proofAndKind: (field: string): string => `"${field}" gives one of "proof" and "kind" alone: a new proof names its kind`,
  same: (field: string, id: string): string => `"${field}" changes nothing, since the plan says the same of ${id} already`,
  dropNeedsRuling: (id: string): string =>
    `${id} is given up on the person's word alone: ask them, and give the number of that ruling in "ruling"`,
  needsRuling: (id: string, source: string): string =>
    `${id} is what the person asked for (${quoted(source)}): ask them first, and give the number of that ruling in "ruling", which a new proof alone does not need where its kind is the same or a stronger one, in the order test or command, driven or evaluation, reading or look, and the old one is not their own look`,
  /** Of a line that Claude derived. */
  ownLook: (id: string): string =>
    `The person was to judge ${id} by their own look: ask them first, and give the number of that ruling in "ruling"`,
  notStanding: (id: string, ruling: number): string =>
    `ruling ${String(ruling)} is not recorded, was taken back or was replaced, so it permits no change of ${id}`,
  notLater: (id: string, source: string, ruling: number): string =>
    `ruling ${String(ruling)} is no later than what ${id} comes from (${quoted(source)}), so it cannot permit the change: ` +
    'ask the person, and give the number of the new ruling',

  // What it answers
  recorded: (id: string, requirements: readonly string[]): string => `${id} records what changed: ${listed(requirements)}.`,
  /** The same call was made before and nothing of it is left to do. */
  already: (id: string, requirements: readonly string[]): string =>
    `Nothing was changed, since ${id} holds this already: ${listed(requirements)}.`,
  ruled: (ruling: number, question: string | null, answer: string): string =>
    `It rests on ruling ${String(ruling)}: ${question === null ? '' : `${quoted(question)} `}${quoted(answer)}. If ` +
    'these words do not allow it, ask the person now.',
  /** Of a requirement that was given new words and no new proof. */
  proofStays: (id: string, proof: string): string =>
    `The proof of ${id} stays as it was: ${quoted(proof)}. If it does not show the new words, amend it too.`,
  lines: (paths: readonly string[]): string =>
    `The specification was changed in place, and the amendment keeps the old words: ${listed(paths)}.`,
  /** `line` is the whole line as the plan has it now. */
  notFound: (path: string, id: string, line: string): string =>
    `${path} holds no line of ${id} in the words of the plan, so nothing was changed there. Write it there yourself:\n${line}`,
  /** `needing` are requirements, each with those it needs. */
  needed: (needing: readonly { readonly id: string; readonly needs: readonly string[] }[]): string =>
    'Look whether each of these still holds, since it needs what changed: ' +
    `${listed(needing.map(({ id, needs }) => `${id} (needs ${listed(needs)})`))}.`,
  cited: (citing: readonly { readonly path: string; readonly ids: readonly string[] }[]): string =>
    'These later specifications cite what changed. Amend at once what no longer fits there: ' +
    `${listed(citing.map(({ path, ids }) => `${path} (${listed(ids)})`))}.`,
  ordered: (agents: readonly string[]): string =>
    `The orders of these agents hold the old words: ${listed(agents)}. Tell each by SendMessage what changed, or stop it.`,
  /** Behind the sentence on a write that did not go through, once the entry stands. */
  cutShort: (id: string): string =>
    `${id} is recorded, but not all that follows from it was written. Make the same call again: it does the rest.`,
}

/** The names of the steps, as the answer gives them where one breaks. */
export const amendSteps = {
  maskTexts: 'take secrets out of what was given',
  readFiles: 'read the plan, the amendments and the rulings',
  readSpecifications: 'read the specifications',
  writeEntry: 'write the amendment',
  writePlan: 'write the plan',
  writeSpecifications: 'write the specifications',
  findOrders: 'look for orders that hold the old words',
}
