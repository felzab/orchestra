// What a person reads of the settings: their list, a change of one, and what in a file of them does not count.
import type { Setting } from '../core/config.ts'
import type { JsonValue } from '../core/types.ts'

/** A value as it is typed. */
const shown = (value: JsonValue): string => {
  if (value === null) return 'none'
  return typeof value === 'string' ? value : JSON.stringify(value)
}
const sourced = ({ value, source }: Setting): string => `${shown(value)} (${source})`

export const configFileTexts = {
  // The list
  heading: 'Each setting with the value in force and, in brackets, where that value comes from:',
  line: (name: string, setting: Setting): string => `${name}: ${sourced(setting)}`,
  noAccount:
    'No account has been recognised on this computer yet, so there is no account to set a stop for: usageStopPercent stays at 70.',

  // A change
  changed: (name: string, old: Setting, now: Setting): string => `${name}: was ${sourced(old)}, is now ${sourced(now)}`,
  /** The value is saved, and one that comes before it counts all the same. */
  outranked: (name: string, saved: JsonValue, now: Setting): string =>
    `${name}: ${shown(saved)} is saved, but ${sourced(now)} comes first and stays in force`,
  nothingChanged: 'Nothing was changed.',
  unread: (path: string, reason: string): string => `${path} cannot be read: ${reason}. It was not changed.`,

  // What does not count
  place: (line: number, character: number): string => `line ${String(line)}, character ${String(character)}`,
  noObject: 'the file holds no JSON object',
  unreadable: (path: string, reason: string): string =>
    `${path} cannot be read: ${reason}. None of its settings counts, and orchestra does not write over it.`,
  unreadableRulings: (path: string, line: number | null, reason: string): string =>
    `${path}${line === null ? '' : `, line ${String(line)},`} cannot be read: ${reason}. A setting given there does not count.`,
  /** `misfit` names the entry and what it takes. */
  refused: (path: string, misfit: string): string =>
    `A value in ${path} does not count: ${misfit}. The other settings there hold.`,
  unknown: (path: string, name: string): string =>
    `"${name}" in ${path} is no setting this version of orchestra knows, so it changes nothing.`,
  misplaced: (path: string, name: string, owner: 'project' | 'person' | 'account'): string =>
    `"${name}" in ${path} changes nothing: ${
      {
        project: "it is the project's and belongs in .claude/orchestra/config.json",
        person: 'it is yours and belongs in my-settings.json',
        account: 'each account has its own, in its file in the folder accounts',
      }[owner]
    }.`,
}
