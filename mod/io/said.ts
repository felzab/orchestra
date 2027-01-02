// What the person said, in `answers.jsonl` of a work, and until a work is open in the state of the conversation.
import { type EngineInterface, update } from 'claude-code'
import type { Said } from '../../types/index.d.ts'
import { answersFile } from '../core/work.ts'
import { secretStrings } from '../text/secrets.ts'
import { readTime } from './scope.ts'
import { addLines, findLastWork, readLines, workFolder } from './store.ts'
import { maskWords } from './words.ts'

/** A line of `answers.jsonl` before it is written down. A question of a dialog is known again by its own words. */
export type Words = Omit<Said, 'at' | 'key'>

/**
 * A handler reads the state as it stood when it began, also once a dialog has kept it open for hours, until a write with
 * `ifVersion` misses. So each write here has one, and none wipes out what another handler wrote meanwhile.
 */
const saidBefore = { plugin: 'orchestra', key: 'saidBefore' } as const

/**
 * Where the person's next words go: into the open work of this name, or `null` for the state, where they wait for the next
 * `open`. It is `undefined` in a chat in which nobody typed a start: nothing is kept there.
 *
 * What came behind a typed start waits too while another work is open here, since only `open` says which one it is for.
 */
async function placeOfWords($: EngineInterface): Promise<string | null | undefined> {
  const { value: waiting } = await $.state.get(saidBefore)
  if (waiting !== undefined && waiting.length > 0) return null
  const work = await findLastWork($)
  if (work === null) return waiting === undefined ? undefined : null
  return work.endedAt === null ? work.name : null
}

export async function keepsWords($: EngineInterface): Promise<boolean> {
  return (await placeOfWords($)) !== undefined
}

/** From here on their words are kept: the start was typed. */
export async function beginWords($: EngineInterface): Promise<void> {
  await update($, saidBefore, (waiting = []) => waiting)
}

/** Writes down what they said, without its secrets, `isStart` where it stands behind a typed start. */
export async function keepWords($: EngineInterface, said: readonly Words[], isStart = false): Promise<void> {
  if (said.length === 0 || (!isStart && !(await keepsWords($)))) return
  const at = await readTime($)
  const lines: Said[] = []
  let isMasked = false
  const mask = async (text: string): Promise<string> => (await maskWords($, text)).text
  for (const { by, question: asked, words, options } of said) {
    const own = words === null ? null : await maskWords($, words)
    isMasked ||= own?.isMasked === true
    const question = asked === null ? null : await mask(asked)
    lines.push({
      at,
      by,
      key: by === 'dialog' ? question : null,
      question,
      words: own?.text ?? null,
      ...(options === undefined ? {} : { options: await Promise.all(options.map(mask)) }),
    })
  }
  await addSaid($, lines, isStart)
  if (isMasked) $.ui.log(secretStrings.notKept)
}

/** The place is told anew after a miss: `open` may have taken the words that waited, and these belong into its work then. */
async function addSaid($: EngineInterface, lines: readonly Said[], isStart = false): Promise<void> {
  for (;;) {
    const { value: waiting = [], version } = await $.state.get(saidBefore)
    const work = isStart ? null : await placeOfWords($)
    if (typeof work === 'string') return addLines($, answersFile(await workFolder($, work)), lines)
    if ((await $.state.set(saidBefore, [...waiting, ...lines], { ifVersion: version })).isSet) return
  }
}

/**
 * Writes down that open questions of a dialog are put to them once more. Claude may ask one in other words, or leave it out since
 * a message of theirs has answered it, so no answer under the same key need follow. The key stays as it is: masked twice it can
 * read otherwise.
 */
export async function closeQuestions($: EngineInterface, questions: readonly Said[]): Promise<void> {
  const at = await readTime($)
  const lines = questions.map(({ by, key, question }) => ({ at, by, key, question, words: '' }))
  await addSaid($, lines)
}

/** Writes into a work, by its name, what they said before it was open, and empties `saidBefore`. What comes in meanwhile goes along. */
export async function writeSaidBefore($: EngineInterface, work: string): Promise<void> {
  const path = answersFile(await workFolder($, work))
  let written = 0
  for (;;) {
    const { value: waiting = [], version } = await $.state.get(saidBefore)
    await addLines($, path, waiting.slice(written))
    written = waiting.length
    if ((await $.state.set(saidBefore, [], { ifVersion: version })).isSet) return
  }
}

/** The questions of a work that they have not seen or not answered yet, the oldest first, those among them that wait for the next `open`. */
export async function findOpenQuestions($: EngineInterface, work: string): Promise<readonly Said[]> {
  const lines = await readLines($, answersFile(await workFolder($, work)))
  const { value: held } = await $.state.get({ plugin: 'orchestra', key: 'heldWork' })
  const { value: waiting = [] } = held === work ? await $.state.get(saidBefore) : {}
  const open = new Map<string, Said>()
  for (const line of [...(lines as readonly Said[]), ...waiting]) {
    if (line.key === null) continue
    const key = `${line.by} ${line.key}`
    if (line.words === null) open.set(key, line)
    else open.delete(key)
  }
  return [...open.values()]
}
