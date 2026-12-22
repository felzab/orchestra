// What the coordinator or the person reads where `plan` is called.

/** A text of the caller's, on one line in quotes, so that a line break in it cannot word a line of orchestra's own. */
const quoted = (words: string): string => JSON.stringify(words)

export const planTexts = {
  // A call that is refused
  /** A clause in lower case without a full stop, as a schema's misfit is. */
  partOfRequirement: (field: string): string =>
    `"${field}" is missing: a requirement is given whole, with its statement, source and proof, or by its id alone`,
  unknownRequirement: (field: string, id: string): string =>
    `"${field}" names ${id} by its id alone, and the plan does not hold it: give it whole, with its statement, source ` +
    'and proof',
  /** `earlier` is the field of the same call that gave the requirement first, or `null` where the plan holds it. */
  otherwiseGiven: (field: string, id: string, part: string, earlier: string | null, before: string, now: string) =>
    `${earlier === null ? 'The plan holds' : `"${earlier}" gives`} ${id} with the ${part} ${quoted(before)}, and ` +
    `"${field}" gives it with the ${part} ${quoted(now)}: give it by its id alone, or the new one under an id of its own`,
  outsideProject: (field: string, path: string): string =>
    `"${field}" names ${quoted(path)}, which is no path inside the project's folder: a path is relative to that folder, ` +
    'opens with a plain name and never climbs out by ".." nor holds a part of dots and spaces alone, or is absolute ' +
    "inside the work's own design/ or specs/ folder.",
  elsewhere: (field: string, path: string, design: string, specs: string): string =>
    `"${field}" names ${quoted(path)}, which is absolute and lies neither in ${design} nor in ${specs}: a path is relative ` +
    "to the project's folder, or absolute inside one of these two.",

  // What it answers
  added: (items: readonly { readonly id: string; readonly title: string }[]): string =>
    `Added to the plan: ${items.map(({ id, title }) => `${id} ${quoted(title)}`).join(', ')}.`,
  noItem: 'The plan was written, and no item was added to it.',
  /** Behind the sentence that something looked like a secret: the fields it was taken out of. */
  maskedIn: (fields: readonly string[]): string =>
    `It was taken out of ${fields.map((field) => `"${field}"`).join(', ')}.`,
}

/** The names of the steps, as the answer gives them where one breaks. */
export const planSteps = {
  placePaths: "look where the items' paths lie",
  maskTexts: 'take secrets out of the items',
  writePlan: 'write the plan',
}
