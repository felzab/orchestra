// How one module adds to what another runs without changing its file: each list below is run by one module and filled by
// those that own the data. A module fills a list when it loads, so `mod/index.ts` has to import it.
import type { EngineInterface } from 'claude-code'
import type { Call, Operation, Place, Refusal } from './types.ts'

export interface Part<Run> {
  readonly name: string
  /** Where it stands in the order, the lowest first. */
  readonly place: number
  readonly run: Run
}

export interface Parts<Run> {
  readonly add: (part: Part<Run>) => void
  readonly inOrder: () => readonly Part<Run>[]
}

function makeParts<Run>(): Parts<Run> {
  const parts = new Map<string, Part<Run>>()
  return {
    add: (part) => {
      if (parts.has(part.name)) throw new Error(`the part ${part.name} stands twice`)
      parts.set(part.name, part)
    },
    inOrder: () => [...parts.values()].sort((a, b) => a.place - b.place),
  }
}

/** Gives the lines of one section, or none where it has nothing to say. */
export type Section = ($: EngineInterface, place: Place) => Promise<readonly string[]>

/** The sections `status` prints. */
export const statusSections = makeParts<Section>()

/** The parts of the view `begin` answers with. */
export const startParts = makeParts<Section>()

/** Asked before a handler runs, once the fields, the caller and the folder are settled. The first refusal counts. */
export const holds = makeParts<(operation: Operation, call: Call) => Promise<Refusal | null>>()

/** Asked before each write under the data root and before each new try of one. A `false` stops the write. */
export const writeGuards = makeParts<($: EngineInterface, path: string) => Promise<boolean>>()

/** Run at `session.start`, at the start of each turn, and at `session.end`, where all of them together have 1.5 seconds. */
export const atSessionStart = makeParts<($: EngineInterface, place: Place) => Promise<void>>()
export const atTurnStart = makeParts<($: EngineInterface, place: Place) => Promise<void>>()
export const atSessionEnd = makeParts<($: EngineInterface, place: Place, reason: string) => Promise<void>>()
