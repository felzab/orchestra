// Runs one call of an operation, a typed one and a tool's alike, and gives its answer.
//
// The order is: the fields, who calls, the folder, the holds, the handler. Nothing is read or changed for a call whose
// fields are wrong, but by an operation that names each field at fault itself.
import type { EngineInterface, NextBudget, ToolCallResult } from 'claude-code'
import { StepFailed } from '../core/fault.ts'
import { readTyped, type TypedPage } from '../core/fields.ts'
import { allowedBy, findMisfits, typesOf } from '../core/json-schema.ts'
import { resultFile, workFile, workFolder } from '../core/paths.ts'
import { asWork } from '../core/records.ts'
import type { LogKind } from '../core/records.ts'
import type { Answer, Call, Caller, JsonObject, Operation, Outcome, Refusal, Scope } from '../core/types.ts'
import { makeScope, seekHeldWork } from '../events/session.ts'
import { countsAsTyped, findUnentered, look, settleFolder, takeFolder } from '../io/holder.ts'
import { logLine } from '../io/log.ts'
import { readJson, writeText } from '../io/store.ts'
import { maskWords } from '../io/words.ts'
import { endUntaken, endUnwritten, step } from '../io/work.ts'
import { commandStrings } from '../text/commands.ts'
import { faultTexts } from '../text/faults.ts'
import { fieldTexts } from '../text/fields.ts'
import { changesOf, exitCodes, findOperation, makeRegistry, mayCall, type Registry } from './registry.ts'
import { tellFault } from './sections.ts'
import { tellRefusedSettings } from './status.ts'
import { isUnchecked } from './unchecked.ts'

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
      return operation === null ? unknown : { text: describe(operation), exitCode: exitCodes.ran }
    }
    case 'unknown':
      return unknown
    case 'malformed':
      return malformed($, typed.operation, typed.reason, 'person')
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
  if (operation === null) return unknown
  let scope: Scope | null = null
  /** What stands in front of every answer, also of one the call does not come to the end for. */
  const notes: string[] = []
  /** The sentences on what the dispatch itself could not save beside the operation. */
  const unsaved: string[] = []
  const finish = (answer: Answer): Answer => withUnsaved(unsaved, withNotes(notes, answer))
  try {
    // Each field at fault, so that one further call can be right.
    if (operation.namesMisfits !== true) {
      const misfits = findMisfits(operation.input, input)
      const misfit = misfits.length > 0 ? misfits.join('; ') : (operation.findMisfit?.(input) ?? null)
      if (misfit !== null) return await malformed($, operation.name, misfit, caller)
    }
    if (!mayCall(operation, caller, origin)) return await refused($, operation.name, forWhom(operation, caller), caller)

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
    /**
     * The answer of a refusal among these that stays, or `null` where none does. `work` is the one a handler judged, which
     * decides the pass and holds its line; `null` reads the work held now.
     */
    const standing = async (found: readonly Refusal[], work: string | null): Promise<Answer | null> => {
      const [refusal] = [...found.filter(({ isPassable }) => !isPassable), ...found]
      if (refusal === undefined) return null
      if (refusal.isPassable && (await passes($, operation.name, call, found, unsaved, work))) return null
      return finish(await refuse($, operation.name, call, refusal, unsaved, work))
    }
    const held = await standing(refusals, null)
    if (held !== null) return held
    const handled = await operation.handler(call)
    // A refusal of the handler's own was judged from the read its rest writes from. Where the conversation has gone to
    // another work since, nothing of that work decides it: the call is made again, and what `override` gave is used up.
    if ('goOn' in handled && !(await isHeld($, call, handled.work))) {
      const moved: Refusal = { reason: commandStrings.workMoved(handled.work), instead: null, isPassable: false }
      return finish(await refused($, operation.name, moved, caller))
    }
    const passable = 'goOn' in handled ? await standing([handled.refusal, ...handled.others], handled.work) : null
    if (passable !== null) return passable
    const outcome = 'goOn' in handled ? await handled.goOn() : handled
    const answer = await answerOf($, operation, call, outcome, unsaved)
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

const unknown: Answer = { text: commandStrings.unknownOperation, exitCode: exitCodes.malformed }

/**
 * A text that may quote a path, a name or a field as it was given, where somebody may have put a secret, with the secret
 * taken out, as the person's own words are. The log outlives the session, so neither it nor an answer keeps one. `scope`
 * is `null` before the call has one.
 */
async function masked($: EngineInterface, scope: Asking | null, text: string): Promise<string> {
  return (await maskWords($, scope, text, fieldTexts.secret)).text
}

async function malformed($: EngineInterface, operation: string, reason: string, caller: Caller): Promise<Answer> {
  return {
    text: commandStrings.malformed(operation, await masked($, null, reason), caller),
    exitCode: exitCodes.malformed,
  }
}

/**
 * The answer to a call that stays refused. It uses up what `override` gave, which is for the next refusal alone: a later
 * one would pass with a reason that was given for this. `override` passes none of an agent's, so those leave it.
 */
async function refused($: EngineInterface, name: string, refusal: Refusal, caller: Caller): Promise<Answer> {
  if (caller !== 'agent') await $.state.set({ plugin: 'orchestra', key: 'passOnce' }, null)
  return { text: commandStrings.refused(name, refusal, caller), exitCode: exitCodes.refused }
}

const withNotes = (notes: readonly string[], { text, exitCode }: Answer): Answer => ({
  text: [...notes, text].join('\n\n'),
  exitCode,
})

/**
 * The answer with each file named behind it that a change of the dispatch's own could not be written into. An operation
 * may have named the same one for a line of its own.
 */
export function withUnsaved(unsaved: readonly string[], { text, exitCode }: Answer): Answer {
  if (unsaved.length === 0) return { text, exitCode }
  const unsaid = [...new Set(unsaved)].filter((sentence) => !text.includes(sentence))
  return { text: [text, ...unsaid].join('\n\n'), exitCode: exitCodes.failed }
}

/**
 * A refusal of the work's own rules is worth a line of its log, where this conversation holds the folder. `name` is the
 * operation's, or the tool's where a call of one of Claude Code's own is refused, as an `Agent` call is. `work` is the one
 * a handler judged, as for `passes`.
 */
export async function refuse(
  $: EngineInterface,
  name: string,
  call: Asking,
  refusal: Refusal,
  unsaved: string[],
  work: string | null = null,
): Promise<Answer> {
  const reason = await masked($, call, refusal.reason)
  await writeLine($, name, call, 'refused', { reason }, unsaved, work)
  // A pass ends with its process, so whoever writes a script is told of none.
  const told = { ...refusal, reason, isPassable: refusal.isPassable && call.origin !== 'sdk' }
  return refused($, name, told, call.caller)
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
      return refuse($, operation.name, call, outcome.refusal, unsaved)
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
  // `open` knows which work it is about and settles the folder itself. A value of the person's is no part of the work and
  // never takes the folder: the person may change it beside any conversation, and the coordinator only where no other one
  // works. A script may change none, which `config` says.
  const isOwnValue = changes === "the person's values" && call.caller !== 'person' && !call.isTyped
  if (isOfWork ? operation.name === 'open' : !isOwnValue) return null

  const settled = await step('take the folder', () => settleFolder($, call, { kind: isOfWork ? 'here' : 'value' }))
  // It names the title of another conversation, where somebody may have put a secret.
  if (settled.kind === 'declined') {
    const reason = await masked($, call, settled.refusal.reason)
    return refused($, operation.name, { ...settled.refusal, reason }, call.caller)
  }
  if (settled.kind === 'no') return { text: settled.answer, exitCode: exitCodes.failed }
  const { work, note } = settled
  if (work === null) return null
  const isHolder = async (): Promise<boolean> => (await look($, call)).kind === 'holds'
  const wasHolder = await isHolder()
  try {
    const untaken = endUntaken(await step('take the folder', () => takeFolder($, call, work, note)))
    if (untaken !== null) return { text: untaken.text, exitCode: exitCodes.failed }
  } finally {
    // The file that names this conversation is written first, so it may do so though the rest did not go through.
    if (!wasHolder && (await isHolder())) await writeLine($, operation.name, call, 'wentOn', {}, unsaved)
  }
  const unentered = endUnwritten(await findUnentered($, call, work))
  if (unentered !== null) unsaved.push(unentered.text)
  return null
}

/**
 * Writes a line of the work's log. One that breaks takes nothing from the call, so its fault is shown alone. For one that
 * was not written `unsaved` gets the sentence. `work` is as for `logLine`.
 */
async function writeLine(
  $: EngineInterface,
  name: string,
  call: Asking,
  kind: LogKind,
  fields: JsonObject,
  unsaved: string[],
  work: string | null = null,
): Promise<void> {
  try {
    const unwritten = endUnwritten(await logLine($, call, kind, { operation: name, ...fields }, work))
    if (unwritten !== null) unsaved.push(unwritten.text)
  } catch (error) {
    if (call.signal.aborted) throw error
    await tellFault($, call, error, call, name, false)
  }
}

// Passing a refusal

/**
 * What a refusal, its pass and its line in the log read of a call: its scope, and who made it. The dispatch of an agent
 * has these too, though it is no call of an operation.
 */
export type Asking = Scope & Pick<Call, 'caller' | 'agentId' | 'input' | 'origin'>

/**
 * Whether refusals that may all be passed are: in an unchecked session always, and once together after `override`.
 * `name` is the operation's, or the tool's, as for `refuse`. `work` is the one a handler judged, whose session decides
 * `unchecked` and whose log holds the lines; `null` reads the work held now, as for a refusal that names none.
 */
export async function passes(
  $: EngineInterface,
  name: string,
  call: Asking,
  refusals: readonly Refusal[],
  unsaved: string[],
  work: string | null = null,
): Promise<boolean> {
  const line = (kind: LogKind, fields: JsonObject): Promise<void> =>
    writeLine($, name, call, kind, fields, unsaved, work)
  if (await isSwitchedOff($, call, work)) {
    for (const { reason } of refusals) await line('unchecked', { refusal: await masked($, call, reason) })
    return true
  }
  // `override` passes the next refusal of the coordinator's, so an agent's leaves it standing.
  if (call.caller === 'agent') return false
  const { value: given = null } = await $.state.get({ plugin: 'orchestra', key: 'passOnce' })
  if (given === null) return false
  await $.state.set({ plugin: 'orchestra', key: 'passOnce' }, null)
  const reason = await masked($, call, given)
  for (const { reason: stated } of refusals) {
    const refusal = await masked($, call, stated)
    await line('overridden', { refusal, reason })
    // The model can call `override` unasked, and it need not tell.
    if (call.caller === 'coordinator') $.ui.log(commandStrings.passedOnce(name, refusal, reason))
  }
  return true
}

/**
 * What becomes of a refusal of one of Claude Code's own tools, by its name: the text the call is refused with, or `null`
 * where there is no refusal or it was passed, and the sentences on what could not be logged. `agentId` is `null` for the
 * coordinator's own call.
 */
export async function settleRefusal(
  $: EngineInterface,
  scope: Scope,
  tool: string,
  agentId: string | null,
  refusal: Refusal | null,
): Promise<{ readonly deny: string | null; readonly unsaved: readonly string[] }> {
  const unsaved: string[] = []
  if (refusal === null) return { deny: null, unsaved }
  const call: Asking = {
    ...scope,
    caller: agentId === null ? 'coordinator' : 'agent',
    agentId,
    input: {},
    origin: null,
  }
  if (refusal.isPassable && (await passes($, tool, call, [refusal], unsaved))) return { deny: null, unsaved }
  return { deny: withUnsaved(unsaved, await refuse($, tool, call, refusal, unsaved)).text, unsaved: [] }
}

/** The result of a tool's call with these sentences beside it, which a refusal goes without. */
export function withContext(result: ToolCallResult, sentences: readonly string[]): ToolCallResult {
  if (sentences.length === 0 || result.deny !== undefined) return result
  return { ...result, context: [...(result.context ?? []), ...new Set(sentences)] }
}

/**
 * Whether `unchecked` counts here: in the folder whose work this conversation holds, and in no other it has gone to since,
 * where neither the log nor `status` would say so. `work`, where given, is the one that counts, and only while held.
 */
async function isSwitchedOff($: EngineInterface, scope: Scope, work: string | null): Promise<boolean> {
  const standing = await look($, scope)
  if (standing.kind !== 'holds' || (work !== null && standing.held.work !== work)) return false
  const read = await readJson($, workFile(workFolder(scope.place.roots, standing.held.work)), asWork)
  return read.kind === 'found' && isUnchecked($, read.value)
}

/** Whether this conversation holds the work of this name. */
async function isHeld($: EngineInterface, scope: Scope, work: string): Promise<boolean> {
  const standing = await look($, scope)
  return standing.kind === 'holds' && standing.held.work === work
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
