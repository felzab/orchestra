// What a person or a model reads where the fields of a call are refused. Each is a clause without a full stop, so that it
// can stand in a longer sentence.

const listed = (parts: readonly string[], joint: string): string =>
  parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} ${joint} ${parts.slice(-1).join('')}`

const ranged = (kind: string, least?: number, most?: number): string => {
  if (least !== undefined && most !== undefined) return `${kind} from ${String(least)} to ${String(most)}`
  if (least !== undefined) return `${kind} of at least ${String(least)}`
  return most === undefined ? kind : `${kind} of at most ${String(most)}`
}

/** A place in what was typed behind a command, counted from 1. */
interface Spot {
  readonly character: number
  readonly command: string
}

/** `found` is the text that stands at the place. */
const placed = (what: string, at: Spot, found: string): string => {
  const shown = found.length > 30 ? `${found.slice(0, 30)}...` : found
  return `${what} (character ${String(at.character)} after /${at.command}${shown === '' ? ', at the end' : `: ${shown}`})`
}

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

  // Where what was typed cannot be read
  /** Stands in the place of a secret, where what was typed is shown. */
  secret: '[a secret]',
  noField: (at: Spot, found: string) =>
    placed('a field is typed as name=value, and a value with spaces stands in double quotes', at, found),
  twice: (field: string, at: Spot, found: string) => placed(`"${field}" is given twice`, at, found),
  unclosed: (field: string, at: Spot, found: string) =>
    placed(`the quote that opens the value of "${field}" is never closed`, at, found),
  notInSingleQuotes: (field: string, at: Spot, found: string) =>
    placed(`only a JSON list or object stands in single quotes, so "${field}" needs double quotes`, at, found),
  notApart: (field: string, at: Spot, found: string) =>
    placed(`a space is missing after the value of "${field}"`, at, found),
  badJson: (field: string | null, at: Spot, found: string) =>
    placed(field === null ? 'this is no valid JSON' : `the value of "${field}" is no valid JSON`, at, found),
  afterJson: (at: Spot, found: string) => placed('nothing may follow the JSON object', at, found),
}
