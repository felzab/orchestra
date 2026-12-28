// The person's yes to a command of the project's file.
import type { EngineInterface } from 'claude-code'
import { policiesFolder } from '../core/paths.ts'
import { asPolicy, type Policy } from '../core/records.ts'
import { entryId, timeAt, toHex } from '../core/time.ts'
import type { Approval, Call, JsonValue, Scope } from '../core/types.ts'
import { approvalTexts, shownAs } from '../text/command-approval.ts'
import { readSettings, type Settings } from './config.ts'
import { look } from './holder.ts'
import { askInParts } from './long-question.ts'
import { readEntries, writeJson } from './store.ts'
import { maskWords } from './words.ts'

/** A scope that can take a sentence for whoever made the call. */
export type Noting = Scope & Partial<Pick<Call, 'notes'>>

/** The longest a call waits for another call's dialog, in milliseconds: Claude Code ends a handler after 20 minutes. */
const waitLimit = 15 * 60_000

/**
 * The scope of the call that puts the commands to the person now, one for each call. Its signal is aborted where Claude Code
 * has given up on that call, whose dialog then answers nobody.
 */
let asking: Scope | null = null

/**
 * Whether this command may run here. Where the person has not seen it as it stands, it is shown to them in a dialog first,
 * and calls that come while the dialog stands wait for its answer. With `mayAsk` false no dialog is shown, and a command the
 * person has not judged is `unasked`: so the set-up of a tree asks, since the `Agent` call before it has put the question.
 */
export async function mayRun($: EngineInterface, scope: Noting, command: string, mayAsk = true): Promise<Approval> {
  const known = await answerTo($, scope, command)
  if (known !== 'unasked' || !mayAsk) return known
  if (asking !== null && !asking.signal.aborted) {
    await waitFor($, scope, asking)
    return answerTo($, scope, command)
  }
  // Nothing is waited for between the look and this line, so of several calls at once one alone asks.
  asking = scope
  try {
    await ask($, scope, command)
  } finally {
    if (asking === scope) asking = null
  }
  return answerTo($, scope, command)
}

/**
 * Waits until the other call has its answer, at most for `waitLimit`. Claude Code counts the wait for a promise and
 * `$.clock.sleep` towards the 40 seconds a handler has, and the time in `$.process.run` not (docs/platform.md, "How long a
 * handler may run"), so each second passes in a program.
 */
async function waitFor($: EngineInterface, scope: Scope, other: Scope): Promise<void> {
  const { platform } = await $.session.info()
  const second = platform === 'windows' ? ['ping', '-n', '2', '127.0.0.1'] : ['sleep', '1']
  const end = (await $.clock.now()) + waitLimit
  while (asking === other && !other.signal.aborted && !scope.signal.aborted && (await $.clock.now()) < end) {
    const hasPassed = await $.process.run(second).then(
      ({ exitCode }) => exitCode === 0,
      () => false,
    )
    // Without the program the loop would turn without a pause.
    if (!hasPassed) return
  }
}

/**
 * Shows every command of the project's file that has no answer yet, this one among them, and keeps a yes or a no. Other
 * words go to whoever called, by `notes`.
 */
async function ask($: EngineInterface, scope: Noting, command: string): Promise<void> {
  const { inForce } = await readSettings($, scope)
  const answers = await answersTo($, scope, [...commandsOf(inForce), command])
  // Another call may have had its answer since this one looked.
  if (answers.get(command) !== 'unasked') return
  const shown = [...answers].filter(([, answer]) => answer === 'unasked').map(([one]) => one)
  const [yes, no] = [approvalTexts.yes(shown.length), approvalTexts.no(shown.length)]
  const asked = await askInParts($, { ...approvalTexts.question(shown), options: [yes, no], no })
  if (asked.kind === 'notOpened') $.ui.log(approvalTexts.notAsked(shown.length, asked.reason))
  if (asked.kind === 'closed' || asked.kind === 'notOpened') return
  const { words } = asked
  if (words !== yes && words !== no) {
    if (words.trim() !== '') scope.notes?.push(approvalTexts.ownWords((await maskWords($, scope, words)).text))
    return
  }
  if (words === yes) {
    await keepYes($, scope, shown, words)
    return
  }
  for (const one of shown) await noteAnswer($, scope, one, true)
}

/** Every command of the project's file, in the order they come to run. */
export const commandsOf = (inForce: Settings['inForce']): readonly string[] =>
  [inForce['tree.setup'], inForce.gate, inForce['land.steps']].flatMap(({ value }) => commandsIn(value))

/** The commands in a value of the project's file: a string is one, and a list holds each with its paths. */
export function commandsIn(value: JsonValue): readonly string[] {
  if (typeof value === 'string') return [value]
  return Array.isArray(value) ? (value as readonly { readonly command: string }[]).map(({ command }) => command) : []
}

/** Those of these commands for which no yes is stored for this folder. */
export async function withoutYes(
  $: EngineInterface,
  { place }: Scope,
  commands: readonly string[],
): Promise<readonly string[]> {
  const stored = await storedIn($, place)
  const digests = await Promise.all(commands.map(digestOf))
  return commands.filter((_command, index) => !stored.has(digests[index]))
}

/**
 * Stores the yes to each of these commands for this folder, given in these words. One that is stored stands in its file
 * alone, so that whoever deletes the file takes it back. One that cannot be stored counts in this conversation, and the
 * next one asks again. It answers which are not stored, and whether a secret was taken out of the words.
 */
export async function keepYes(
  $: EngineInterface,
  scope: Scope,
  commands: readonly string[],
  words: string,
): Promise<{ readonly unstored: readonly string[]; readonly isMasked: boolean }> {
  const standing = await look($, scope)
  const { text: said, isMasked } = await maskWords($, scope, words)
  const unstored: string[] = []
  for (const command of commands) {
    const isStored = standing.kind === 'holds' && (await storeYes($, scope, standing.held.work, command, said))
    if (!isStored) unstored.push(command)
    // An older no would count again once the stored yes is taken back.
    await noteAnswer($, scope, command, isStored ? null : false)
  }
  return { unstored, isMasked }
}

async function storeYes(
  $: EngineInterface,
  scope: Scope,
  work: string,
  command: string,
  words: string,
): Promise<boolean> {
  const { roots, workspace } = scope.place
  const now = await $.clock.now()
  const id = entryId(now)
  const { text: question } = await maskWords($, scope, shownAs(command))
  const digest = await digestOf(command)
  const policy: Policy = { id, words, question, work, at: timeAt(now), workspace, digest }
  // It throws where the disk is full.
  const written = await writeJson($, scope, `${policiesFolder(roots)}/${id}.json`, policy).catch(() => null)
  return written?.kind === 'written'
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
  const stored = await storedIn($, place)
  const answers = new Map<string, Approval>()
  for (const command of commands) {
    const id = await answerKey(place.workspace, command)
    const { value: isRefused } = await $.state.get({ plugin: 'orchestra', key: 'refusedCommands', id })
    // A command is shown, and so can be refused, only while no yes for it is stored: a stored one is the newer word.
    const isAllowed = stored.has(await digestOf(command)) || isRefused === false
    answers.set(command, isAllowed ? 'allowed' : isRefused === true ? 'refused' : 'unasked')
  }
  return answers
}

/** The digest of each command with a yes stored for this folder. */
async function storedIn($: EngineInterface, place: Scope['place']): Promise<ReadonlySet<string | undefined>> {
  const { items } = await readEntries($, policiesFolder(place.roots), asPolicy)
  return new Set(items.map(({ value }) => (value.workspace === place.workspace ? value.digest : undefined)))
}

/** Under what the conversation keeps the answer to a command: with the folder, since `/cd` can lead to another project. */
const answerKey = (workspace: string, command: string): Promise<string> => digestOf(`${workspace}\n${command}`)

/**
 * Takes back a yes that this conversation keeps, since it could not be stored, so that the command is shown again. It
 * answers whether there was one. A stored yes goes with its file.
 */
export async function forgetYes($: EngineInterface, scope: Scope, command: string): Promise<boolean> {
  const id = await answerKey(scope.place.workspace, command)
  const { value: isRefused } = await $.state.get({ plugin: 'orchestra', key: 'refusedCommands', id })
  if (isRefused !== false) return false
  await noteAnswer($, scope, command, null)
  return true
}

async function noteAnswer(
  $: EngineInterface,
  { place }: Scope,
  command: string,
  isRefused: boolean | null,
): Promise<void> {
  const id = await answerKey(place.workspace, command)
  await $.state.set({ plugin: 'orchestra', key: 'refusedCommands', id }, isRefused)
}

async function digestOf(command: string): Promise<string> {
  return toHex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(command))))
}
