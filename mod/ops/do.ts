// Runs one call of an operation, a typed one and a tool's alike, and gives its answer.
//
// The order is: the fields, who calls, the folder, the holds, the handler. Nothing is read or changed for a call whose
// fields are wrong.
import type { EngineInterface, NextBudget } from 'claude-code'
import { StepFailed } from '../core/fault.ts'
import { readTyped, type TypedPage } from '../core/fields.ts'
import { allowedBy, findMisfit, typesOf } from '../core/json-schema.ts'
import { resultFile, workFile, workFolder } from '../core/paths.ts'
import { asWork } from '../core/records.ts'
import type { LogKind } from '../core/records.ts'
import { findSecrets, takeOut } from '../core/secrets.ts'
import type { Answer, Call, Caller, JsonObject, Operation, Outcome, Refusal, Scope, Written } from '../core/types.ts'
import { makeScope, seekHeldWork } from '../events/session.ts'
import { countsAsTyped, findUnentered, look, settleFolder, takeFolder } from '../io/holder.ts'
import { logLine } from '../io/log.ts'
import { readJson, writeText } from '../io/store.ts'
import { endUnwritten, step } from '../io/work.ts'
import { commandStrings } from '../text/commands.ts'
import { faultTexts } from '../text/faults.ts'
import { fieldTexts } from '../text/fields.ts'
import { changesOf, exitCodes, findOperation, makeRegistry, mayCall, type Registry } from './registry.ts'
import { tellFault } from './sections.ts'
import { tellRefusedSettings } from './status.ts'

/** One call as its event brings it. */
export interface Incoming {
  readonly operation: string
  readonly input: JsonObject
  readonly caller: Caller
  readonly agentId: string | null
  /** The kind of the event's origin, or `null` for a tool call, which carries none. */
  readonly origin: string | null
}

/** What every step of a handler needs: the signal of its event, the time it has, and the way to tell `guard` its scope. */
export interface Run {
  readonly signal: AbortSignal
  readonly budget: Pick<NextBudget, 'remainingMs'>
  readonly know: (scope: Scope) => void
}

/** What somebody typed behind `/orchestra:do`, or behind a page of its own. */
export async function answerTyped(
  $: EngineInterface,
  registry: Registry,
  args: string,
  origin: string,
  run: Run,
  page?: TypedPage,
): Promise<Answer> {
  const typed = readTyped(args, (name) => findOperation(registry, name)?.input ?? null, page)
  switch (typed.kind) {
    case 'list':
      return { text: listOperations(registry.operations), exitCode: exitCodes.ran }
    case 'fields': {
      const operation = findOperation(registry, typed.operation)
      return operation === null ? unknown(typed.operation) : { text: describe(operation), exitCode: exitCodes.ran }
    }
    case 'unknown':
      return unknown(typed.operation)
    case 'malformed':
      return malformed(typed.operation, typed.reason, 'person')
    case 'call':
      return answerCall(
        $,
        registry,
        { operation: typed.operation, input: typed.input, caller: 'person', agentId: null, origin },
        run,
      )
  }
}

export async function answerCall(
  $: EngineInterface,
  registry: Registry,
  incoming: Incoming,
  run: Run,
): Promise<Answer> {
  const { input, caller, agentId, origin } = incoming
  const { signal, know } = run
  const operation = findOperation(registry, incoming.operation)
  if (operation === null) return unknown(incoming.operation)
  let scope: Scope | null = null
  /** What stands in front of every answer, also of one the call does not come to the end for. */
  const notes: string[] = []
  /** The sentences on what the dispatch itself could not save beside the operation. */
  const unsaved: string[] = []
  const finish = (answer: Answer): Answer => withUnsaved(unsaved, withNotes(notes, answer))
  try {
    const misfit = findMisfit(operation.input, input) ?? operation.findMisfit?.(input) ?? null
    if (misfit !== null) return malformed(operation.name, misfit, caller)
    if (!mayCall(operation, caller, origin)) return await refused($, operation, forWhom(operation, caller), caller)

    scope = await makeScope($, run)
    know(scope)
    await seekHeldWork($, scope)
    // What a page lets the coordinator do in the person's name, it lets no agent do.
    const isTyped = caller !== 'agent' && (await countsAsTyped($, origin, operation.name))
    const call: Call = { ...scope, input, caller, agentId, origin, isTyped, notes }
    const ended = await settle($, operation, call, unsaved)
    if (ended !== null) return finish(ended)

    const refusals: Refusal[] = []
    for (const { name, ask } of registry.holds) {
      try {
        const refusal = await ask(operation, call)
        if (refusal !== null) refusals.push(refusal)
      } catch (error) {
        if (signal.aborted) throw error
        notes.push(commandStrings.checkSkipped(name, await tellFault($, scope, error, call, operation.name)))
      }
    }
    const [refusal] = [...refusals.filter(({ isPassable }) => !isPassable), ...refusals]
    if (refusal !== undefined && !(refusal.isPassable && (await passes($, operation, call, refusals, unsaved)))) {
      return finish(await refuse($, operation, call, refusal, unsaved))
    }
    const answer = await answerOf($, operation, call, await operation.handler(call), unsaved)
    notes.push(...(await tellRefusedSettings($, call, operation.name, answer)))
    return withUnsaved(unsaved, await keepShort($, call, operation, withNotes(notes, answer)))
  } catch (error) {
    // Where Claude Code has given up on the call, what it waits for rejects for that alone.
    if (signal.aborted) return { text: faultTexts.stopped, exitCode: exitCodes.failed }
    const told = await tellFault($, scope, error, incoming, operation.name)
    const broken = error instanceof StepFailed ? error.step : null
    return finish({
      text: commandStrings.broke(operation.name, told, broken, operation.byHand),
      exitCode: exitCodes.failed,
    })
  }
}

/**
 * For a `.catch`: the sentence on a fault that came up past the dispatch, above all for a call that ran out of its time,
 * with the steps that do its work by hand. It is `null` where orchestra has no such operation.
 */
export function breakOff($: EngineInterface, operation: string | null, told: string): string | null {
  const found = operation === null ? null : findOperation(makeRegistry($), operation)
  return found && commandStrings.broke(found.name, told, null, found.byHand)
}

const unknown = (operation: string): Answer => ({
  text: commandStrings.unknownOperation(operation),
  exitCode: exitCodes.malformed,
})

/** The reason may hold the name of a field as it was given, and somebody may have put a secret there. */
const malformed = (operation: string, reason: string, caller: Caller): Answer => ({
  text: commandStrings.malformed(operation, takeOut(reason, findSecrets(reason), fieldTexts.secret), caller),
  exitCode: exitCodes.malformed,
})

/**
 * The answer to a call that stays refused. It uses up what `override` gave, which is for the next refusal alone: a later
 * one would pass with a reason that was given for this. `override` passes none of an agent's, so those leave it.
 */
async function refused($: EngineInterface, { name }: Operation, refusal: Refusal, caller: Caller): Promise<Answer> {
  if (caller !== 'agent') await $.state.set({ plugin: 'orchestra', key: 'passOnce' }, null)
  return { text: commandStrings.refused(name, refusal, caller), exitCode: exitCodes.refused }
}

const withNotes = (notes: readonly string[], { text, exitCode }: Answer): Answer => ({
  text: [...notes, text].join('\n\n'),
  exitCode,
})

/**
 * The answer with each file named behind it that a change of the dispatch's own still waits for. An operation may have
 * named the same one for a line of its own.
 */
function withUnsaved(unsaved: readonly string[], { text, exitCode }: Answer): Answer {
  if (unsaved.length === 0) return { text, exitCode }
  const unsaid = [...new Set(unsaved)].filter((sentence) => !text.includes(sentence))
  return { text: [text, ...unsaid].join('\n\n'), exitCode: exitCodes.failed }
}

/** A refusal of the work's own rules is worth a line of its log, where this conversation holds the folder. */
async function refuse(
  $: EngineInterface,
  operation: Operation,
  call: Call,
  refusal: Refusal,
  unsaved: string[],
): Promise<Answer> {
  await writeLine($, operation, call, 'refused', { reason: refusal.reason }, unsaved)
  return refused($, operation, refusal, call.caller)
}

async function answerOf(
  $: EngineInterface,
  operation: Operation,
  call: Call,
  outcome: Outcome,
  unsaved: string[],
): Promise<Answer> {
  switch (outcome.kind) {
    case 'ran':
    case 'failed':
      return { text: outcome.text, exitCode: exitCodes[outcome.kind] }
    case 'refused':
      return refuse($, operation, call, outcome.refusal, unsaved)
  }
}

function forWhom({ name, callers }: Operation, caller: Caller): Refusal {
  if (callers.includes('coordinator')) {
    return { reason: commandStrings.isForCoordinator, instead: null, isPassable: false }
  }
  if (!callers.includes('person')) return { reason: commandStrings.isForAgents, instead: null, isPassable: false }
  // A script has typed just that already.
  const instead = caller === 'person' ? null : `/orchestra:do ${name}`
  return { reason: commandStrings.isForPerson, instead, isPassable: false }
}

// The folder

/** Takes the folder where the call needs it, and gives the answer that ends the call here, or `null`. */
async function settle($: EngineInterface, operation: Operation, call: Call, unsaved: string[]): Promise<Answer | null> {
  const changes = changesOf(operation, call.input)
  const isOfWork = changes === 'the work'
  // `open` knows which work it is about and settles the folder itself. A value of the person's is no part of the work:
  // whoever typed the call may change it beside any conversation, and it never takes the folder.
  const asks = isOfWork ? operation.name !== 'open' : changes === "the person's values" && !call.isTyped
  if (!asks) return null

  const settled = await step('take the folder', () => settleFolder($, call, { kind: 'here' }))
  if (settled.kind === 'declined') return refused($, operation, settled.refusal, call.caller)
  if (settled.kind === 'no') return { text: settled.answer, exitCode: exitCodes.failed }
  // Nothing is taken for a value, so the note that the other conversation steps back would be wrong.
  const { work, note } = settled
  if (!isOfWork || work === null) return null
  const isHolder = async (): Promise<boolean> => (await look($, call)).kind === 'holds'
  const wasHolder = await isHolder()
  try {
    const taken = await step('take the folder', () => takeFolder($, call, work, note))
    if (taken.kind !== 'written') {
      return { text: notTaken(operation.name, taken, call.signal), exitCode: exitCodes.failed }
    }
  } finally {
    // The file that names this conversation is written first, so it may do so though the rest did not go through.
    if (!wasHolder && (await isHolder())) await writeLine($, operation, call, 'wentOn', {}, unsaved)
  }
  const unentered = endUnwritten(await findUnentered($, call, work))
  if (unentered !== null) unsaved.push(unentered.text)
  return null
}

function notTaken(operation: string, taken: Exclude<Written, { kind: 'written' }>, signal: AbortSignal): string {
  switch (taken.kind) {
    case 'held':
      return commandStrings.folderHeld(operation, taken.path)
    case 'stopped':
      return signal.aborted ? faultTexts.stopped : commandStrings.folderLost(operation)
    case 'unreadable':
      return commandStrings.folderUnreadable(operation, taken.file.path, taken.file.reason)
  }
}

/**
 * Writes a line of the work's log. One that breaks takes nothing from the call, so its fault is shown alone. For one that
 * is not saved yet `unsaved` gets the sentence.
 */
async function writeLine(
  $: EngineInterface,
  operation: Operation,
  call: Call,
  kind: LogKind,
  fields: JsonObject,
  unsaved: string[],
): Promise<void> {
  try {
    const unwritten = endUnwritten(await logLine($, call, kind, { operation: operation.name, ...fields }))
    if (unwritten !== null) unsaved.push(unwritten.text)
  } catch (error) {
    if (call.signal.aborted) throw error
    await tellFault($, call, error, call, operation.name, false)
  }
}

// Passing a refusal

/** Whether refusals that may all be passed are: in an unchecked session always, and once together after `override`. */
async function passes(
  $: EngineInterface,
  operation: Operation,
  call: Call,
  refusals: readonly Refusal[],
  unsaved: string[],
): Promise<boolean> {
  if (await isUnchecked($, call)) {
    for (const { reason: refusal } of refusals) await writeLine($, operation, call, 'unchecked', { refusal }, unsaved)
    return true
  }
  // `override` passes the next refusal of the coordinator's, so an agent's leaves it standing.
  if (call.caller === 'agent') return false
  const { value } = await $.state.get({ plugin: 'orchestra', key: 'passOnce' })
  if (!value) return false
  await $.state.set({ plugin: 'orchestra', key: 'passOnce' }, null)
  const { reason } = value
  for (const { reason: refusal } of refusals) {
    await writeLine($, operation, call, 'overridden', { refusal, reason }, unsaved)
  }
  return true
}

async function isUnchecked($: EngineInterface, { place }: Scope): Promise<boolean> {
  const { value: work } = await $.state.get({ plugin: 'orchestra', key: 'heldWork' })
  if (!work) return false
  const read = await readJson($, workFile(workFolder(place.roots, work)), asWork)
  return read.kind === 'found' && read.value.sessions.some(({ end, unchecked }) => end === null && unchecked)
}

// What the answer holds

const longest = 50_000

/** Claude Code cuts a longer result itself, so the whole of it goes into a file and its beginning is the answer. */
async function keepShort($: EngineInterface, call: Call, operation: Operation, answer: Answer): Promise<Answer> {
  const { text, exitCode } = answer
  if (text.length < longest) return answer
  const path = resultFile(call.place.roots, operation.name, await $.clock.now())
  let isKept = false
  try {
    isKept = (await writeText($, call, path, text)).kind === 'written'
  } catch (error) {
    if (call.signal.aborted) throw error
    // The operation has done its work, so a full disk is no failure of its own.
    await tellFault($, call, error, call, operation.name, false)
  }
  const head = isKept ? commandStrings.longResult(path) : commandStrings.longResultNotKept
  const rest = text.slice(0, longest - head.length - 3)
  return { text: `${head}\n\n${rest}`, exitCode }
}

function listOperations(operations: readonly Operation[]): string {
  const lines = operations.map(({ name, summary }) => commandStrings.operation(name, summary))
  return [commandStrings.operations, ...lines].join('\n')
}

function describe({ name, summary, input }: Operation): string {
  const fields = Object.entries(input.properties).map(([field, schema]) =>
    commandStrings.field({
      name: field,
      takes: allowedBy(schema),
      isJson: typesOf(schema).some((type) => type === 'array' || type === 'object'),
      isRequired: input.required?.includes(field) ?? false,
      description: schema.description ?? '',
    }),
  )
  const said = fields.length === 0 ? [commandStrings.noFields] : [commandStrings.fields, ...fields]
  return [commandStrings.operation(name, summary).slice(2), ...said].join('\n')
}
