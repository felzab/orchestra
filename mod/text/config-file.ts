// What a person reads of the settings: their list, a change of one, and what in a file of them does not count.
import type { Setting, SettingsFile } from '../core/config.ts'
import { lineBreaks } from '../core/order.ts'
import type { JsonValue } from '../core/types.ts'

/** Each line break. */
const lineBreak = new RegExp(`[${lineBreaks}]`, 'g')

/**
 * A value as it is typed. A text of several lines stays on one, since a project could word a line of ours in it: it is
 * shown as JSON, which writes CR and LF as escapes, and the breaks JSON keeps as they are are written so too.
 */
const shown = (value: JsonValue): string => {
  if (value === null) return 'none'
  if (typeof value === 'string' && value.search(lineBreak) === -1) return value
  return JSON.stringify(value).replace(lineBreak, (one) => `\\u${one.charCodeAt(0).toString(16).padStart(4, '0')}`)
}
const sourced = ({ value, source }: Setting): string => `${shown(value)} (${source})`

/** Where each setting is described. */
export const configPage = 'https://github.com/felzab/orchestra/blob/main/docs/configuration.md'

export const configFileTexts = {
  // The list
  heading: 'Each setting with the value in force and, in brackets, where that value comes from:',
  line: (name: string, setting: Setting): string => `${name}: ${sourced(setting)}`,

  // A change
  notByScript:
    "A script may not change a value of the person's, since Claude can start one. " +
    'https://github.com/felzab/orchestra/blob/main/docs/configuration.md#changing-a-value-of-yours says how the file is ' +
    'written by hand',
  /** What the person is shown of a change the coordinator made. */
  byClaude: (line: string): string => `Claude changed a setting of orchestra's. ${line}`,
  changed: (name: string, old: Setting, now: Setting): string => `${name}: was ${sourced(old)}, is now ${sourced(now)}`,
  /** The file held something under this name that orchestra could not take. */
  mended: (name: string, now: Setting): string => `${name}: held a value that did not count, is now ${sourced(now)}`,
  /** Stands behind `changed` where a value that comes before the file's counts all the same. */
  outranked: (inForce: Setting): string => `, but ${sourced(inForce)} comes first and stays in force`,
  /** For a file that cannot be read: a project's value has taken the folder before anybody looks at it. */
  noSettingChanged: 'No setting was changed.',
  unrecorded: (folder: string): string =>
    'No setting of the project was changed. Orchestra writes each such change down first, and could not write it in ' +
    `${folder}: another program holds the file, or this account may not change it. Run the command again.`,
  unread: (path: string, reason: string): string => `${path} cannot be read: ${reason}. It was not changed.`,

  // What does not count
  /** `line` is `null` where there is one line alone, or where its number is said beside this. */
  place: (line: number | null, character: number): string =>
    `${line === null ? '' : `line ${String(line)}, `}character ${String(character)}`,
  noObject: 'the file holds no JSON object',
  unreadable: (path: string, reason: string): string =>
    `${path} cannot be read: ${reason}. None of its settings counts, and orchestra does not write over it.`,
  unreadableRulings: (path: string, line: number | null, reason: string): string =>
    `${path}${line === null ? '' : `, line ${String(line)},`} cannot be read: ${reason}. A setting given there does not count.`,
  /** `misfit` names the entry and what it takes. */
  refused: (path: string, misfit: string): string =>
    `A value in ${path} does not count: ${misfit}. This stops no other setting from counting.`,
  unknown: (path: string, name: string): string =>
    `${JSON.stringify(name)} in ${path} is no setting this version of orchestra knows, so it changes nothing.`,
  /** `file` is the one it stands in, where only the other counts. */
  misplaced: (path: string, name: string, file: SettingsFile): string =>
    `"${name}" in ${path} changes nothing: it is ${file === 'person' ? "the project's" : "yours and not the project's"}. ` +
    `To set it, type /orchestra:do config set='{"${name}": <value>}'.`,
}
