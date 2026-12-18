// The forms of the files that more than one module reads. The page docs/state.md describes every one.
import { notBuilt } from './built.ts'
import type { Form, JsonObject, JsonValue } from './types.ts'

/** Names the conversation that works in a folder. It bars nobody and never expires. */
export interface Held {
  readonly conversation: string
  /** Its title at that moment. */
  readonly title: string | null
  readonly work: string
}

export interface Work {
  readonly format: 1
  readonly name: string
  readonly kind: 'build' | 'research' | 'question' | 'review' | 'plan'
  readonly workspace: string
  readonly remote: string | null
  readonly capabilities: Readonly<Record<string, boolean | null>>
  readonly pluginVersion: string
  readonly createdAt: string
  /** When the person said yes to the playback. */
  readonly confirmed: string | null
  readonly copiedFrom: string | null
  readonly sentOn: SentOn | null
  readonly end: { readonly at: string; readonly how: 'done' | 'stopped' } | null
  readonly sessions: readonly Session[]
}

/** Orchestra itself sent the person to a new conversation, which therefore takes the folder without a question. */
export interface SentOn {
  readonly reason: 'copy' | 'git' | 'outerRepository' | 'account'
  readonly at: string
  /** The account left, for the reason `account`. */
  readonly from?: string
}

export interface Session {
  readonly number: number
  readonly name: string
  readonly branch: string | null
  readonly base: string | null
  readonly conversations: readonly Conversation[]
  readonly start: string
  readonly end: string | null
  readonly account: string | null
  readonly way: 'small' | 'full'
  readonly wayReason: string | null
  /** `null` for "not counted". */
  readonly changedLinesAtOpen: number | null
  readonly unchecked: boolean
}

export interface Conversation {
  readonly id: string
  /** The title orchestra last set there. */
  readonly title: string | null
  readonly since: string
}

/** One agent, of which the folder's rules read these three. */
export interface Helper {
  readonly name: string
  readonly state: 'dispatched' | 'running' | 'reported' | 'ended' | 'failed' | 'stopped'
  readonly report: string | null
}

export const logKinds = [
  'opened',
  'wentOn',
  'configured',
  'overridden',
  'unchecked',
  'checked',
  'refused',
  'byHand',
  'fault',
  'usage',
] as const
export type LogKind = (typeof logKinds)[number]

/** One line of the trace. A reader takes a kind it does not know as it stands. */
export interface LogLine extends JsonObject {
  readonly at: string
  readonly kind: string
  readonly session: string
  readonly conversation: string
}

export const asHeld: Form<Held> = (value: JsonValue) => notBuilt(value)
export const asWork: Form<Work> = (value: JsonValue) => notBuilt(value)
export const asHelper: Form<Helper> = (value: JsonValue) => notBuilt(value)
export const asLogLine: Form<LogLine> = (value: JsonValue) => notBuilt(value)
