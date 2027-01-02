// The page of a work that puts questions to the person. A work has one, whose rounds follow each other under one address: its
// record keeps each round's questions, with the paths of their pictures, and what was answered, and the file of each round
// stays beside it.
import type { EngineInterface } from 'claude-code'
import { type AskedItem, decisionOn, type Given } from '../core/block.ts'
import { pageFile } from '../core/work.ts'
import { orFault } from './fault.ts'
import { changeText, FileTrouble, readText, toText, workFolder } from './store.ts'

export interface AskedPage {
  /** Four letters or digits, by which its answers name it. */
  readonly page: string
  /** Its address, or `null` as long as it is a file alone. */
  readonly link: string | null
  /** The oldest first. The last one alone waits for the person. */
  readonly rounds: readonly Round[]
}

export interface Round {
  readonly round: number
  readonly title: string
  /** The page on this computer. */
  readonly file: string
  readonly items: readonly AskedItem[]
  /** Of each item in its order the digest of its `wordsOf`, by which a later round knows the same question. */
  readonly digests: readonly string[]
  /** What the person sent, by the number of each item, or `null` before that. */
  readonly answers: Readonly<Record<string, Given>> | null
  /** When something they sent was taken in last, or `null` before that. */
  readonly takenAt: string | null
  /** Whether they answered it in the conversation instead. */
  readonly isSettled: boolean
}

export async function pagesFolder($: EngineInterface, work: string): Promise<string> {
  return `${await workFolder($, work)}/pages`
}

/** The page of a work, by its name, or `null` where it has none. */
export async function findPage($: EngineInterface, work: string): Promise<AskedPage | null> {
  const path = pageFile(await workFolder($, work))
  const read = await readText($, path)
  if (read.kind === 'missing') return null
  if (read.kind === 'unreadable') throw new FileTrouble(read.why)
  return pageIn(path, read.value)
}

function pageIn(path: string, text: string): AskedPage {
  try {
    return JSON.parse(text) as AskedPage
  } catch (error) {
    throw new FileTrouble(`${path}: ${String(error)}`)
  }
}

/** Changes the record of a work's page, which begins as `page` where there is none yet. */
export async function changePage(
  $: EngineInterface,
  work: string,
  page: AskedPage,
  change: (old: AskedPage) => Partial<AskedPage>,
): Promise<void> {
  const path = pageFile(await workFolder($, work))
  await changeText($, path, (text) => {
    const old = text === null ? page : pageIn(path, text)
    return toText({ ...old, ...change(old) })
  })
}

export interface WaitingPage {
  readonly title: string
  /** How many of its questions have neither an answer nor a note yet. */
  readonly count: number
  /** Where they open it: its address, or the path of its file. */
  readonly at: string
}

/**
 * The page of a work, by its name, where a question on it waits for the person, or `null`. One that they left open as they
 * answered the others waits too, and one with a note alone waits for Claude. A record that cannot be read is named to the person and hides nothing else.
 */
export async function findWaitingPage($: EngineInterface, work: string): Promise<WaitingPage | null> {
  const page = await orFault($, { event: 'pages' }, () => findPage($, work))
  return page === null ? null : waitingOn(page)
}

/** The same of a page that was read. */
export function waitingOn(page: AskedPage): WaitingPage | null {
  const last = page.rounds.at(-1)
  if (last === undefined || last.isSettled) return null
  const given = (item: AskedItem): Given | undefined => last.answers?.[item.number]
  const count = last.items.filter((item) => decisionOn(item, given(item)) === null && (given(item)?.note ?? null) === null).length
  return count === 0 ? null : { title: last.title, count, at: page.link ?? last.file }
}
