// The pages of a work that put questions to the person. A work has one, whose rounds follow each other under one address: its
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
  readonly at: string
  readonly title: string
  /** The page on this computer. */
  readonly file: string
  readonly items: readonly AskedItem[]
  /** What the person sent, by the number of each item, or `null` before that. */
  readonly answers: Readonly<Record<string, Given>> | null
  /** Whether they answered it in the conversation instead. */
  readonly isSettled: boolean
}

export async function pagesFolder($: EngineInterface, work: string): Promise<string> {
  return `${await workFolder($, work)}/pages`
}

/** The page of a work, by its name, or `null` where it has none. */
export async function findPage($: EngineInterface, work: string): Promise<AskedPage | null> {
  const folder = await pagesFolder($, work)
  if (!(await $.fs.exists(folder))) return null
  const file = (await $.fs.list(folder)).find(({ name }) => /^[a-z0-9]{4}\.json$/.test(name))
  if (file === undefined) return null
  const path = `${folder}/${file.name}`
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
  const path = pageFile(await workFolder($, work), page.page)
  await changeText($, path, (text) => {
    const old = text === null ? page : pageIn(path, text)
    return toText({ ...old, ...change(old) })
  })
}

export interface WaitingPage {
  readonly page: string
  readonly title: string
  /** How many of its questions have no answer yet. */
  readonly count: number
  /** Where they open it: its address, or the path of its file. */
  readonly at: string
}

/**
 * The pages of a work, by its name, on which a question waits for the person, the newest last. One that they left open as they
 * answered the others waits too. A record that cannot be read is named to the person and hides nothing else.
 */
export async function findWaitingPages($: EngineInterface, work: string): Promise<readonly WaitingPage[]> {
  const page = await orFault($, { event: 'pages' }, () => findPage($, work))
  const last = page?.rounds.at(-1)
  if (page === null || last === undefined || last.isSettled) return []
  const count = last.items.filter((item) => decisionOn(item, last.answers?.[item.number]) === null).length
  return count === 0 ? [] : [{ page: page.page, title: last.title, count, at: page.link ?? last.file }]
}
