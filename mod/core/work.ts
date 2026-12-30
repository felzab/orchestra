// The record of a work, `works/<name>/work.json`: all that the program itself has to know of it. What people said stands in
// `answers.jsonl` beside it, a line each, and what a check answered in `reports/`.
import { storeTexts } from '../text/store.ts'
import type { PersonSettings } from './settings.ts'

/** One agent that was sent to check, with each time it was asked. */
export interface Check {
  readonly agentId: string
  /** `all` of it, one `harm` alone, or how it is `made`, which counts as no look at the work. */
  readonly errand: 'all' | 'harm' | 'made'
  /** The commit since which its order has it check what stood there before the work began too, or `null`. */
  readonly olderFrom: string | null
  /** The agent whose place this one took, whose next look is this one's first, or `null`. */
  readonly inPlaceOf: string | null
  /** Of a review what stood behind the order, the share that this one was to read, and `null` where something is built. */
  readonly share: string | null
  /** The conversation that sent it out. In another one nobody has seen a message reach it. */
  readonly startedIn: string
  readonly looks: readonly Look[]
}

export interface Look {
  readonly askedAt: string
  /** The commit the program put the agent's copy on, or `null` without Git. */
  readonly commit: string | null
  /** When the agent had ended with an answer, or `null` as long as it has not. */
  readonly answeredAt: string | null
  /** How its last turn ended, or `null` before that. One that failed or was stopped has looked at nothing. */
  readonly status: 'completed' | 'failed' | 'stopped' | null
  /** How many tokens its conversation held at its answer, or `null` before that and where Claude Code named none. */
  readonly tokens: number | null
  /** The files that its answer names as not opened, an empty text where it does not say it, or `null` where nothing is left. */
  readonly notOpened: string | null
}

export type Level = 'simple' | 'thorough' | 'unchecked'

export interface Work {
  readonly format: 2
  readonly name: string
  readonly folder: string
  /** `question` is a review or an answer, which changes nothing: it needs no Git, no `gate` and no check at its end. */
  readonly kind: 'build' | 'question'
  /** The conversations that have worked on it, each once. The last one holds it, unless it gave way: `holderOf`. */
  readonly conversations: readonly string[]
  /** The work that another conversation opened in the folder since. Nobody holds this one then until it is opened again. */
  readonly gaveWayTo: string | null
  readonly title: string | null
  readonly level: Level
  /** Whether the last wish was the next stage of a work, as long as nobody has looked at it: no small wish, however it goes on. */
  readonly isStage: boolean
  /**
   * When the last wish came: the first one, one on the way, a later one or the next stage. Checks before it say nothing of it. A
   * wish on the way adds to a review, so there it stays as it was.
   */
  readonly wishAt: string
  /** When the conversation that holds it last did something, to the minute. */
  readonly workedAt: string
  /** The commit behind which nobody has looked at all of it, or `null` without Git. */
  readonly from: string | null
  /** The branch the folder stood on as the work began, or `null` without Git and on none. */
  readonly stoodOn: string | null
  /** The branch on which it was last seen to be built, or `null` as long as that is the one of its name. */
  readonly branch: string | null
  readonly checks: readonly Check[]
  /** The commit at which the project's own check last passed. */
  readonly gateAt: string | null
  /** How long it took then. */
  readonly gateSeconds: number | null
  /** What the person set for this work alone, its stages among it, which comes before their settings. */
  readonly settings: Partial<Pick<PersonSettings, 'usageStopPercent' | 'continueAfterReset'>>
  /** Whether they said yes to paid use above the weekly limit, or `null` before they were asked. */
  readonly mayUseCredits: boolean | null
  readonly awaySince: string | null
  /** What a person who is away was told already. */
  readonly told: readonly string[]
  /** Since when nothing new starts, by `/orchestra:stop`. */
  readonly stoppedAt: string | null
  /** The share of the week, in percent, as it began. */
  readonly weekAt: number | null
  readonly endedAt: string | null
  /** What the next stage builds, in a sentence. */
  readonly nextStage: string | null
  /** What the person still has to do once it has ended, in a sentence. The next `begin` in the folder says it once. */
  readonly leftToDo: string | null
}

/** The checks with this change in the last look of each whose last look is meant. */
export const changeLastLooks = (
  checks: readonly Check[],
  isMeant: (agentId: string, last: Look) => boolean,
  change: Partial<Look>,
): readonly Check[] =>
  checks.map((check) => {
    const last = check.looks.at(-1)
    if (last === undefined || !isMeant(check.agentId, last)) return check
    return { ...check, looks: [...check.looks.slice(0, -1), { ...last, ...change }] }
  })

/** The conversation that holds a work, or `undefined` once that one gave way to another work. */
export const holderOf = ({ conversations, gaveWayTo }: Work): string | undefined =>
  gaveWayTo == null ? conversations.at(-1) : undefined

/** The works of a folder, the one that was worked on last first. */
export const worksIn = (works: readonly Work[], folder: string): readonly Work[] =>
  works.filter((work) => work.folder === folder).toSorted((one, other) => other.workedAt.localeCompare(one.workedAt))

// The files of a work. `folder` is what `workFolder` in mod/io/store.ts gives.

export const answersFile = (folder: string): string => `${folder}/answers.jsonl`
/** What an agent answered at its look of this number, counted from 1. */
export const reportFile = (folder: string, agentId: string, look: number): string =>
  `${folder}/reports/${agentId}.${String(look)}.md`
/** The last message to an agent that was too dear to wake, for whoever goes out in its place. */
export const messageFile = (folder: string, agentId: string): string => `${folder}/reports/${agentId}.message.md`
export const pageFile = (folder: string): string => `${folder}/pages/page.json`
/** The permission prompts that were refused while the person was away, a line each. */
export const refusedFile = (folder: string): string => `${folder}/refused.jsonl`
/** What the project's own check printed last. */
export const gateFile = (folder: string): string => `${folder}/gate.txt`

/** Why a text is no record of a work, or the record. Orchestra alone writes it, so the fields it steers by are looked at. */
export function workIn(text: string): Work | string {
  let value: Partial<Work> | null
  try {
    value = JSON.parse(text) as Partial<Work> | null
  } catch (error) {
    return String(error)
  }
  if (value === null || typeof value !== 'object') return storeTexts.noObject
  if (value.format !== 2) return storeTexts.otherFormat
  const texts = [value.name, value.folder, value.wishAt, value.workedAt]
  const lists = [value.conversations, value.checks]
  if (texts.some((one) => typeof one !== 'string') || !lists.every(Array.isArray)) return storeTexts.damaged
  return value as Work
}
