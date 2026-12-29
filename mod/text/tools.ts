// What Claude reads where a call of one of orchestra's tools does not run.

const listed = (parts: readonly string[], joint: string): string =>
  parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} ${joint} ${parts.slice(-1).join('')}`

const ranged = (kind: string, least?: number, most?: number): string => {
  if (least !== undefined && most !== undefined) return `${kind} from ${String(least)} to ${String(most)}`
  if (least !== undefined) return `${kind} of at least ${String(least)}`
  return most === undefined ? kind : `${kind} of at most ${String(most)}`
}

/** Why the fields of a call are refused. Each is a clause without a full stop, so that it can stand in a longer sentence. */
export const fieldTexts = {
  // What a field takes
  takes: (field: string, allowed: string) => `${field === '' ? 'the value' : `"${field}"`} takes ${allowed}`,
  /** `allowed` is `null` where the schema that asks for the field does not say what it takes. */
  missing: (field: string, allowed: string | null) =>
    `"${field}" is missing${allowed === null ? '' : `; it takes ${allowed}`}`,
  /** The name may come out of a project's file, and one with a line break in it could word a line of ours. */
  unknown: (field: string, known: readonly string[]) =>
    known.length === 0
      ? `there is no field ${JSON.stringify(field)}, and none is taken here`
      : `there is no field ${JSON.stringify(field)}; ` +
        (known.length === 1 ? `the only one is ${JSON.stringify(known[0])}` : `the fields are ${listed(known, 'and')}`),
  anything: 'any value',
  either: (allowed: readonly string[]) => listed(allowed, 'or'),
  text: (least: number) => {
    if (least === 0) return 'a text'
    return least === 1 ? 'a text that is not empty' : `a text of at least ${String(least)} characters`
  },
  /** The description stands in the pattern's place, since few people read a regular expression. */
  textOfForm: (pattern: string, description?: string) =>
    description === undefined
      ? `a text of the form ${pattern}`
      : `${description.charAt(0).toLowerCase()}${description.slice(1)}`.replace(/\.$/, ''),
  wholeNumber: (least?: number, most?: number) => ranged('a whole number', least, most),
  number: (least?: number, most?: number) => ranged('a number', least, most),
  yesOrNo: 'true or false',
  nothing: 'null',
  object: 'an object',
  list: (least: number, entry: string | null) => {
    const list = least === 0 ? 'a list' : `a list of at least ${String(least)} ${least === 1 ? 'entry' : 'entries'}`
    return entry === null ? list : `${list}, each ${entry}`
  },
}

const byHand =
  'Whatever orchestra does by itself Claude can also do by hand, and it says at the end what was not recorded. What was ' +
  'refused stays refused, and what is for the person alone stays theirs.'

export const toolTexts = {
  malformed: (tool: string, reason: string): string => `"${tool}" did not run, and nothing was changed: ${reason}.`,
  /** `told` is the sentence on the fault. */
  broke: (tool: string, told: string): string =>
    `"${tool}" did not finish. ${told}\nMake the same call once more. If it breaks again, the work goes on without it. ${byHand}`,
}
