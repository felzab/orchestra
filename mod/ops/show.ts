// Builds the page a person decides on, and publishes it where they want that. All that is wrong with the questions and their
// pictures is named in one answer, before anything is written.
import type { EngineInterface } from 'claude-code'
import {
  type Exhibit,
  exhibitsOf,
  findPageMisfits,
  type PageContent,
  type PageItem,
  pageSchema,
  wordsOf,
} from '../core/page-input.ts'
import { digestOf } from '../core/names.ts'
import type { Answer, JsonObject, ToolForm } from '../core/types.ts'
import type { Work } from '../core/work.ts'
import { type AskedPage, changePage, findPage, pagesFolder, type Round } from '../io/asked.ts'
import { orFault } from '../io/fault.ts'
import { askInParts } from '../io/long-question.ts'
import { buildPage, type Picture, readPicture, writePage } from '../io/page-file.ts'
import { sendToPhone } from '../io/phone.ts'
import { findPublished, letItSend, publishPage, readDrafts, ruleOn } from '../io/publish.ts'
import { readSettings } from '../io/settings.ts'
import { findOwnWork } from '../io/store.ts'
import { maskValue, maskWords } from '../io/words.ts'
import { answersTexts, fixedWords, publishTexts, showTexts } from '../text/pages.ts'
import { secretStrings } from '../text/secrets.ts'
import { toolTexts } from '../text/tools.ts'
import { takeSent } from './answers.ts'

export const showForm: ToolForm = {
  name: 'show',
  summary: 'Puts questions or drafts to the person on a page, once a work is open',
  input: pageSchema,
}

export type ShowInput = JsonObject

const refuse = (text: string): Answer => ({ isDone: false, text })

/** Puts the questions on a page for the person, and answers with where it lies. */
export async function show($: EngineInterface, input: ShowInput): Promise<Answer> {
  const work = await findOwnWork($)
  if (work === null) return refuse(showTexts.noWork)
  // A round nobody has shown them would take the place of the one they have.
  if (work.awaySince !== null) return refuse(showTexts.away)
  const misfits = findPageMisfits(input as unknown as PageContent)
  if (misfits.length > 0) return refuse(toolTexts.malformed(showForm.name, misfits.join('; ')))
  const before = await findPage($, work.name)
  // Whoever wrote these questions had not read it, and would ask again what is answered by now.
  const news = before === null ? null : await takeSent($, work, before, answersTexts.endingUnbuilt)
  if (news !== null) return refuse(news)

  // The record stays with the work, and the page may be published. A path is masked too, and then names no file.
  const { value, fields } = await maskValue($, input)
  const content = value as unknown as PageContent
  const { faults, pictures } = await readPictures($, content.items)
  if (faults.length > 0) return refuse(showTexts.faulty(faults))

  const page = before?.page ?? Math.random().toString(36).slice(2, 6).padEnd(4, '0')
  const round = (before?.rounds.at(-1)?.round ?? 0) + 1
  const name = `${page}-${String(round)}.html`
  const file = `${await pagesFolder($, work.name)}/${name}`
  // A digest in the place of each path, so that no path of this computer stands in a published page.
  const shown = JSON.parse(JSON.stringify(content.items), (_, one: Exhibit | null) => {
    const picture = pictures.get(one?.file ?? '')
    return picture === undefined ? one : { ...one, file: picture.digest }
  }) as readonly PageItem[]
  const digests = await Promise.all(shown.map((item) => digestOf(wordsOf(item))))
  const was = digests.map((digest) => (placeOf(digests, digest) === null ? [] : findEarlier(before?.rounds ?? [], digest)))
  const items = content.items.map((item, index) => ({ ...item, number: index + 1 }))
  const html = await buildPage($, {
    language: 'en',
    ...(value as JsonObject),
    page,
    round,
    words: fixedWords,
    items: shown.map((item, index) => ({ ...item, number: index + 1, was: was[index] ?? [] })) as unknown as JsonObject[],
    pictures: Object.fromEntries([...pictures.values()].map(({ digest, address }) => [digest, address])),
  })
  await writePage($, await pagesFolder($, work.name), name, html)
  const asked: AskedPage = before ?? { page, link: null, rounds: [] }
  await changePage($, work.name, asked, ({ rounds }) => ({
    rounds: [...rounds, { round, title: content.title, file, items, digests, answers: null, takenAt: null, isSettled: false }],
  }))
  const left = before === null ? [] : await findLeft($, before, was.flat())
  const said = [
    showTexts.built(page, round),
    left.length === 0 ? null : showTexts.left(left),
    fields.length === 0 ? null : `${secretStrings.notKept} ${secretStrings.maskedIn(fields)}`,
    await publish($, work, { asked, name, file, content }),
  ]
  return { isDone: true, text: said.filter((one) => one !== null).join('\n\n') }
}

/** A question on a round of the page. */
interface Place {
  readonly round: number
  readonly number: number
}

/** The number of the one item with this digest, or `null` where there is none, or two that cannot be told apart. */
function placeOf(digests: readonly string[], digest: string): number | null {
  const index = digests.indexOf(digest)
  return index < 0 || digests.lastIndexOf(digest) !== index ? null : index + 1
}

/** Where earlier rounds asked the same since the last of them that was sent: what the person marked there goes on. */
function findEarlier(rounds: readonly Round[], digest: string): readonly Place[] {
  const asked = rounds.filter(({ digests }) => digests.includes(digest))
  return asked.slice(asked.findLastIndex(({ answers }) => answers !== null) + 1).flatMap(({ round, digests }) => {
    const number = placeOf(digests, digest)
    return number === null ? [] : [{ round, number }]
  })
}

/** The questions of the last round at which the person marked something and did not send it, where it goes on in none of `was`. */
async function findLeft($: EngineInterface, { link, rounds }: AskedPage, was: readonly Place[]): Promise<readonly string[]> {
  const last = rounds.at(-1)
  if (link === null || last === undefined || last.answers !== null || last.isSettled) return []
  const gone = last.items.filter((item) => !was.some(({ round, number }) => round === last.round && number === item.number))
  if (gone.length === 0 || (await ruleOn($, 'db_list')) !== 'none') return []
  const drafts = await readDrafts($, link, last.round)
  return gone.filter((item) => drafts.some(({ number, isMarked }) => number === item.number && isMarked)).map(({ question }) => question)
}

/** The pictures of the items by their paths, each file read once, and what is wrong with them. */
async function readPictures(
  $: EngineInterface,
  items: readonly PageItem[],
): Promise<{ readonly faults: readonly string[]; readonly pictures: ReadonlyMap<string, Picture> }> {
  const placed = items
    .flatMap(exhibitsOf)
    .flatMap(({ place, exhibit: { file } }) => (file === undefined ? [] : [{ place, file }]))
  const pictures = new Map<string, Picture>()
  const whys = new Map<string, string>()
  for (const path of new Set(placed.map(({ file }) => file))) {
    const read = await readPicture($, path)
    if (read.kind === 'picture') pictures.set(path, read)
    else whys.set(path, read.why)
  }
  const faults = placed.flatMap(({ place, file }) => {
    const why = whys.get(file)
    return why === undefined ? [] : [showTexts.picture(place, why)]
  })
  return { faults, pictures }
}

interface Built {
  /** The record of the page as it stood before this round. */
  readonly asked: AskedPage
  readonly name: string
  readonly file: string
  readonly content: PageContent
}

/** Publishes the page where the person wants that, and gives the sentence for Claude. */
async function publish($: EngineInterface, work: Work, { asked, name, file, content }: Built): Promise<string> {
  const asFile = (why: string): string => publishTexts.file(file, why)
  const { values } = await readSettings($, work.folder, work)
  if (values.publishPages === 'never') return asFile(publishTexts.never)
  const rule = await ruleOn($, 'publish_files', 'declare_capabilities', 'get_artifact', 'read_comments', 'db_get', 'db_list')
  if (rule === 'missing' || rule === 'deny') return asFile(publishTexts[rule])

  const found = asked.link === null ? null : await findPublished($, asked.link)
  if (found?.kind === 'failed') return asFile(publishTexts.noLink(found.why))
  const old = found?.value ?? null
  const isShared = old !== null && old.read !== 'owner'
  // Whoever it was shared with sees each later version too, which the person's word on their own account does not cover.
  if (values.publishPages === 'ask' || rule === 'ask' || isShared) {
    const no = await askFor($, content, isShared)
    if (no !== null) return asFile(no)
  }

  const { path, remove } = await layOut($, file, name)
  const sent = await publishPage($, { path, title: content.title, old })
  await remove()
  if (sent.kind === 'failed') return asFile(publishTexts.noLink(sent.why))
  const { url } = sent.value
  // First of all, since a round that finds no link publishes a second page.
  await orFault($, { event: 'tool.call', tool: showForm.name }, () => changePage($, work.name, asked, () => ({ link: url })))
  // A dialog of the ask tool tells their phone by itself, and a page does not.
  await sendToPhone($, publishTexts.phone(work.name, content.items.length))
  return publishTexts.published(url, await letItSend($, sent.value))
}

/**
 * Lays a copy of the page into the session's scratchpad, since the page tools take a file from a folder of the session's own
 * alone (docs/platform.md, D44), and gives what takes it away again. Without a scratchpad they are given the page itself.
 */
async function layOut(
  $: EngineInterface,
  file: string,
  name: string,
): Promise<{ readonly path: string; readonly remove: () => Promise<void> }> {
  const { scratchpadDir = '' } = await $.session.info()
  if (scratchpadDir === '') return { path: file, remove: () => Promise.resolve() }
  const path = `${scratchpadDir.replaceAll('\\', '/')}/${name}`
  await $.fs.copy(file, path)
  return { path, remove: () => $.fs.remove(path).catch(() => undefined) }
}

/** Asks whether this page may go onto the person's account, and gives why it stays a file, or `null` for a yes. */
async function askFor($: EngineInterface, { title, items }: PageContent, isShared: boolean): Promise<string | null> {
  const pictures = items.flatMap(exhibitsOf).flatMap(({ exhibit: { file, text } }) => (file === undefined ? [] : [text]))
  const { yes, no } = publishTexts
  const asked = await askInParts($, { ...publishTexts.question(title, items.length, pictures, isShared), options: [yes, no], no })
  if (asked.kind === 'closed') return publishTexts.closed
  if (asked.kind === 'notOpened') return publishTexts.notAsked(asked.reason)
  if (asked.words === yes) return null
  return asked.words === no ? publishTexts.saidNo : publishTexts.ownWords((await maskWords($, asked.words)).text)
}
