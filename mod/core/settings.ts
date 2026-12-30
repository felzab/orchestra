// What can be set, whose each value is, and what counts where nobody set one.
//
// The schema is written here, since a mod cannot import JSON. schema/config.schema.json is its copy for an editor.
import type { Schema } from './types.ts'

/** Whose an entry is, and with that the one file it counts in. */
export type Owner = 'person' | 'project'

export interface PersonSettings {
  readonly usageStopPercent: number
  readonly continueAfterReset: boolean
  readonly faultReports: 'show-first' | 'never'
  readonly publishPages: 'always' | 'ask' | 'never'
  readonly thoroughness: 'auto' | 'simple' | 'thorough'
  readonly agentModel: 'opus' | 'sonnet' | 'haiku' | 'fable'
}

export interface Settings extends PersonSettings {
  /** The project's own check, one command, or `null` for none. */
  readonly gate: string | null
}

export type SettingName = keyof Settings

interface Entry extends Schema {
  readonly description: string
  readonly 'x-owner': Owner
}

/** In the order in which docs/configuration.md and the set-up show them. */
const entries: Readonly<Record<SettingName, Entry>> = {
  usageStopPercent: {
    type: 'integer',
    minimum: 1,
    maximum: 100,
    default: 80,
    description:
      'The share of the weekly limit, in percent, at which no new agent starts; 100 runs to the limit, and where nothing is chosen it is 95 on the plan Ultra.',
    'x-owner': 'person',
  },
  continueAfterReset: {
    type: 'boolean',
    default: false,
    description:
      'Whether work that was held at the weekly stop goes on by itself after the weekly reset, up to seven days later, where the computer is on and Claude Code still runs in the conversation, which the desktop app can end in a quiet one; with `false` it waits for you.',
    'x-owner': 'person',
  },
  faultReports: {
    type: 'string',
    enum: ['show-first', 'never'],
    default: 'show-first',
    description:
      "What happens to a report of a fault in orchestra's own code: with `show-first` you are told in one line what broke, with the command that shows you the finished report, at most one in a conversation, and it becomes public on GitHub, under your name, only if you send it; with `never` you are told of the fault alone, and the report stays on this computer.",
    'x-owner': 'person',
  },
  publishPages: {
    type: 'string',
    enum: ['always', 'ask', 'never'],
    default: 'never',
    description:
      'Whether a page that puts a decision to you may be published to your own Claude account, where a phone can open it: `ask` asks each time, and with `never` the page stays a file.',
    'x-owner': 'person',
  },
  thoroughness: {
    type: 'string',
    enum: ['auto', 'simple', 'thorough'],
    default: 'auto',
    description:
      'How thoroughly work is checked where you say nothing else: with `auto` Claude chooses for each piece of work, and the others name the level.',
    'x-owner': 'person',
  },
  agentModel: {
    type: 'string',
    enum: ['opus', 'sonnet', 'haiku', 'fable'],
    default: 'opus',
    description:
      'The model of the agents that check, at high effort: another than `opus` is for an account that may not use it, and the variable `ANTHROPIC_DEFAULT_OPUS_MODEL` says which release `opus` means in the whole of Claude Code.',
    'x-owner': 'person',
  },
  gate: {
    type: 'string',
    minLength: 1,
    description: "The project's own check, one command that is run on what the work has made; where it is not set, none is run.",
    'x-owner': 'project',
  },
}

export const settingNames = Object.keys(entries) as readonly SettingName[]
export const isSettingName = (name: string): name is SettingName => Object.hasOwn(entries, name)
export const ownerOf = (name: SettingName): Owner => entries[name]['x-owner']

export const configSchema = {
  // The newest draft VS Code supports in full: https://code.visualstudio.com/docs/languages/json
  $schema: 'http://json-schema.org/draft-07/schema#',
  title: 'The configuration of orchestra',
  description:
    "The one schema of the project's file, .claude/orchestra/config.json, and of the person's, my-settings.json. `x-owner` says whose an entry is.",
  type: 'object',
  properties: entries,
  // The line by which an editor finds this schema. It is no entry.
  patternProperties: { '^\\$schema$': { type: 'string' } },
  additionalProperties: false,
} as const

/** What counts where nobody set a value. `tier` is the person's plan, as `readTier` gives it. */
export function defaultsOn(tier: string | null): Settings {
  const defaults = Object.fromEntries(settingNames.map((name) => [name, entries[name].default ?? null])) as unknown as Settings
  // Claude Code's own name for the plan Ultra.
  return tier === 'max_20x' ? { ...defaults, usageStopPercent: 95 } : defaults
}
