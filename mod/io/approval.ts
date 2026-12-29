// The person's yes to the command of the project's file, which only their answer to orchestra's own dialog gives.
import type { EngineInterface } from 'claude-code'
import { digestOf } from '../core/names.ts'
import type { Work } from '../core/work.ts'
import { approvalTexts, shownAs } from '../text/gate.ts'
import { storeTexts } from '../text/store.ts'
import { verdictOn } from './deny-rules.ts'
import { askInParts } from './long-question.ts'
import { readTime } from './scope.ts'
import { changeText, dataFolder, FileTrouble, readText, toText } from './store.ts'
import { maskWords } from './words.ts'

export type Approval =
  | { readonly kind: 'allowed' }
  /** The person said no to it in this conversation. */
  | { readonly kind: 'refused' }
  /** A permission rule of theirs denies it. */
  | { readonly kind: 'barred' }
  /** There is no answer. `why` says what came in place of one, for Claude. */
  | { readonly kind: 'unasked'; readonly why: string }

/** A yes in `approvals.json`. */
interface Yes {
  readonly folder: string
  /** For whoever reads the file. What counts is the digest. */
  readonly command: string
  readonly digest: string
  readonly at: string
}

async function approvalsFile($: EngineInterface): Promise<string> {
  return `${await dataFolder($)}/approvals.json`
}

/** What the person has said to this command in this folder. It asks nobody. */
export async function answerTo($: EngineInterface, folder: string, command: string): Promise<Approval> {
  // Of Claude Code's own verdict a `deny` alone counts, whatever was said before: what an `ask` would ask, the dialog here asks.
  if ((await verdictOn($, { tool: 'Bash', input: { command } })) === 'deny') return { kind: 'barred' }
  const digest = await digestOf(command)
  const read = await readText($, await approvalsFile($))
  const stored = read.kind === 'found' ? yesesIn(read.value) : []
  // One that cannot be read counts as no yes, so the person is asked again.
  const isKept = typeof stored !== 'string' && stored.some((yes) => yes.folder === folder && yes.digest === digest)
  if (isKept) return { kind: 'allowed' }
  const { value: isRefused = null } = await $.state.get({
    plugin: 'orchestra',
    key: 'refusedCommands',
    id: await idOf(folder, command),
  })
  if (isRefused === null) return { kind: 'unasked', why: approvalTexts.notAsked }
  return { kind: isRefused ? 'refused' : 'allowed' }
}

/** The same, and where there is no answer yet the person is shown the command, unless they are away. */
export async function askFor(
  $: EngineInterface,
  { folder, awaySince }: Pick<Work, 'folder' | 'awaySince'>,
  command: string,
): Promise<Approval> {
  const known = await answerTo($, folder, command)
  if (known.kind !== 'unasked') return known
  if (awaySince !== null) return { kind: 'unasked', why: approvalTexts.away }
  const { yes, no } = approvalTexts
  const asked = await askInParts($, { ...approvalTexts.question(command), options: [yes, no], no })
  if (asked.kind === 'closed') return { kind: 'unasked', why: approvalTexts.closed }
  if (asked.kind === 'notOpened') return { kind: 'unasked', why: approvalTexts.notOpened(asked.reason) }
  const id = await idOf(folder, command)
  if (asked.words === no) {
    await $.state.set({ plugin: 'orchestra', key: 'refusedCommands', id }, true)
    return { kind: 'refused' }
  }
  if (asked.words !== yes) return { kind: 'unasked', why: approvalTexts.ownWords((await maskWords($, asked.words)).text) }
  // One that cannot be stored counts in this conversation, and the next one asks again.
  await store($, folder, command).catch(() => $.state.set({ plugin: 'orchestra', key: 'refusedCommands', id }, false))
  return { kind: 'allowed' }
}

async function store($: EngineInterface, folder: string, command: string): Promise<void> {
  const path = await approvalsFile($)
  const { text } = await maskWords($, shownAs(command))
  const yes: Yes = { folder, command: text, digest: await digestOf(command), at: await readTime($) }
  await changeText($, path, (old) => {
    const all = old === null ? [] : yesesIn(old)
    if (typeof all === 'string') throw new FileTrouble(`${path}: ${all}`)
    return toText({ approvals: [...all, yes] })
  })
}

/** What the file holds, or why it cannot be read. */
function yesesIn(text: string): readonly Yes[] | string {
  try {
    const { approvals } = JSON.parse(text) as { readonly approvals?: readonly Yes[] }
    return Array.isArray(approvals) ? (approvals as readonly Yes[]) : storeTexts.damaged
  } catch (error) {
    return String(error)
  }
}

/** Under which the conversation keeps an answer: with the folder, since `/cd` can lead to another project. */
const idOf = (folder: string, command: string): Promise<string> => digestOf(`${folder}\n${command}`)
