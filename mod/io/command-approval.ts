// The person's yes to a command of the project's file.
import type { EngineInterface } from 'claude-code'
import { policiesFolder } from '../core/paths.ts'
import { asPolicy, type Policy } from '../core/records.ts'
import { entryId, timeAt, toHex } from '../core/time.ts'
import type { Approval, JsonValue, Scope } from '../core/types.ts'
import { approvalTexts } from '../text/command-approval.ts'
import { readSettings } from './config.ts'
import { look } from './holder.ts'
import { readEntries, writeJson } from './store.ts'
import { maskWords } from './words.ts'

/** The longest a call waits for another call's dialog, in milliseconds: Claude Code ends a handler after 20 minutes. */
const waitLimit = 15 * 60_000

/** The call that puts the commands to the person now. */
interface Asking {
  /** Aborted where Claude Code has given up on that call, whose dialog then answers nobody. */
  readonly signal: AbortSignal
  isOver: boolean
}

let asking: Asking | null = null

/**
 * Whether this command may run here. Where the person has not seen it as it stands, it is shown to them in a dialog first,
 * and calls that come while the dialog stands wait for its answer. With `mayAsk` false no dialog is shown, and a command the
 * person has not judged is `unasked`: so the set-up of a tree asks, since the `Agent` call before it has put the question.
 */
export async function mayRun($: EngineInterface, scope: Scope, command: string, mayAsk = true): Promise<Approval> {
  const known = await answerTo($, scope, command)
  if (known !== 'unasked' || !mayAsk) return known
  if (asking !== null && !asking.signal.aborted) {
    await waitFor($, scope, asking)
    return answerTo($, scope, command)
  }
  // Nothing is waited for between the look and this line, so of several calls at once one alone asks.
  const mine: Asking = { signal: scope.signal, isOver: false }
  asking = mine
  try {
    await ask($, scope, command)
  } finally {
    mine.isOver = true
    if (asking === mine) asking = null
  }
  return answerTo($, scope, command)
}

/**
 * Waits until the other call has its answer, at most for `waitLimit`. Claude Code counts the wait for a promise and
 * `$.clock.sleep` towards the 40 seconds a handler has, and the time in `$.process.run` not (docs/platform.md, "How long a
 * handler may run"), so each second passes in a program.
 */
async function waitFor($: EngineInterface, scope: Scope, other: Asking): Promise<void> {
  const { platform } = await $.session.info()
  const second = platform === 'windows' ? ['ping', '-n', '2', '127.0.0.1'] : ['sleep', '1']
  const end = (await $.clock.now()) + waitLimit
  while (!other.isOver && !other.signal.aborted && !scope.signal.aborted && (await $.clock.now()) < end) {
    const hasPassed = await $.process.run(second).then(
      ({ exitCode }) => exitCode === 0,
      () => false,
    )
    // Without the program the loop would turn without a pause.
    if (!hasPassed) return
  }
}

/** Shows every command of the project's file that has no answer yet, this one among them, and keeps a yes or a no. */
async function ask($: EngineInterface, scope: Scope, command: string): Promise<void> {
  const { inForce } = await readSettings($, scope)
  const named = [inForce['tree.setup'], inForce.gate, inForce['land.steps']].flatMap(({ value }) => commandsIn(value))
  const answers = await answersTo($, scope, [...named, command])
  // Another call may have had its answer since this one looked.
  if (answers.get(command) !== 'unasked') return
  const shown = [...answers].filter(([, answer]) => answer === 'unasked').map(([one]) => one)
  const question = approvalTexts.question(shown)
  const [yes, no] = [approvalTexts.yes(shown.length), approvalTexts.no(shown.length)]
  // Every way of getting no answer arrives as a rejection: Esc, nobody to ask, and don't-ask mode.
  const words = await $.ui.ask(question, [yes, no]).catch(() => null)
  if (words !== yes && words !== no) return
  for (const one of shown) {
    const id = await digestOf(one)
    await $.state.set({ plugin: 'orchestra', key: 'refusedCommands', id }, words === no)
  }
  if (words === yes) await keepYes($, scope, shown, { words, question })
}

/** A string is one command, and a list holds each with its paths. */
function commandsIn(value: JsonValue): readonly string[] {
  if (typeof value === 'string') return [value]
  return Array.isArray(value) ? (value as readonly { readonly command: string }[]).map(({ command }) => command) : []
}

/** Stores the yes for later conversations. One that cannot be written counts in this one, and the next asks again. */
async function keepYes(
  $: EngineInterface,
  scope: Scope,
  commands: readonly string[],
  { words, question }: Pick<Policy, 'words'> & { readonly question: string },
): Promise<void> {
  const { roots, workspace } = scope.place
  const standing = await look($, scope)
  if (standing.kind !== 'holds') return
  const now = await $.clock.now()
  const { text } = await maskWords($, scope, question)
  for (const command of commands) {
    const id = entryId(now)
    const policy: Policy = {
      id,
      words,
      question: text,
      argument: null,
      work: standing.held.work,
      at: timeAt(now),
      workspace,
      digest: await digestOf(command),
    }
    // It throws where the disk is full.
    await writeJson($, scope, `${policiesFolder(roots)}/${id}.json`, policy).catch(() => undefined)
  }
}

async function answerTo($: EngineInterface, scope: Scope, command: string): Promise<Approval> {
  return (await answersTo($, scope, [command])).get(command) ?? 'unasked'
}

/**
 * What the person said to each of these commands as it stands: in this conversation, or by a yes stored for this folder. An
 * entry that cannot be read counts as none.
 */
async function answersTo(
  $: EngineInterface,
  { place }: Scope,
  commands: readonly string[],
): Promise<ReadonlyMap<string, Approval>> {
  const { items } = await readEntries($, policiesFolder(place.roots), asPolicy)
  const stored = new Set(items.map(({ value }) => (value.workspace === place.workspace ? value.digest : undefined)))
  const answers = new Map<string, Approval>()
  for (const command of commands) {
    const id = await digestOf(command)
    // `false` is a yes of this conversation, and nothing stands where the person gave no answer in it.
    const { value } = await $.state.get({ plugin: 'orchestra', key: 'refusedCommands', id })
    const isRefused = value ?? (stored.has(id) ? false : null)
    answers.set(command, isRefused === null ? 'unasked' : isRefused ? 'refused' : 'allowed')
  }
  return answers
}

async function digestOf(command: string): Promise<string> {
  return toHex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(command))))
}
