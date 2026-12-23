// Builds the page a person decides on. It refuses questions that need none, and names all that is wrong with the pictures
// and the entries in one answer, before anything is written.
import type { EngineInterface } from 'claude-code'
import {
  type Exhibit,
  exhibitsOf,
  findAlike,
  findPageMisfit,
  needsPage,
  pageInputOf,
  type PageContent,
  type PageItem,
  pageSchema,
} from '../core/page-input.ts'
import { sessionCacheFolder } from '../core/paths.ts'
import { isForPerson } from '../core/questions.ts'
import type { Call, JsonObject, Operation, Outcome, Passable } from '../core/types.ts'
import { addRound, findPage, keepLink } from '../io/asked.ts'
import { readAway } from '../io/away.ts'
import { findLiveSession, type Live } from '../io/holder.ts'
import { readOpen } from '../io/ledger.ts'
import { buildPage, findPagesFolder, type Picture, readPicture, writePage } from '../io/page-file.ts'
import { markAsked } from '../io/questions.ts'
import { maskValue } from '../io/words.ts'
import { endUnreadable, endUnwritten, ran, step } from '../io/work.ts'
import { fixedWords } from '../text/page-input.ts'
import { secretStrings } from '../text/secrets.ts'
import { showSteps, showTexts } from '../text/show.ts'
import { noteByHand } from '../text/work.ts'
import { publishWay } from './show-publish.ts'

export function show($: EngineInterface): Operation {
  return {
    name: 'show',
    summary: 'Puts decisions to the person on a page',
    input: pageSchema,
    findMisfit: findPageMisfit,
    callers: ['coordinator'],
    changes: 'the work',
    handler: (call) => runShow($, call),
    byHand: [
      'Ask the person the questions in the dialog, at most four at a time: each with all its options, the recommended one first, and what speaks for it. The dialog takes four options: where a question has more, write them all into its text and offer the likeliest.',
      'Name on the lines below each question the whole path of every picture that belongs to it, so that the person can open it.',
      'See that rulings.jsonl in the work\'s folder holds each answer, and record one that is missing with the operation "rule", in the person\'s words.',
      noteByHand,
    ],
  }
}

async function runShow($: EngineInterface, call: Call): Promise<Outcome | Passable> {
  const input = pageInputOf(call.input)
  const live = await step(showSteps.findSession, () => findLiveSession($, call))
  if (live === null) return { kind: 'failed', text: showTexts.noSession }
  if (input.page !== undefined) {
    const { page, link } = input
    const kept = await step(showSteps.keepLink, () => keepLink($, call, live, page, link))
    if (kept === null) return { kind: 'failed', text: showTexts.otherPage(page) }
    return endUnwritten(kept) ?? ran([showTexts.linkKept(page)])
  }

  // The record stays with the work, and the page may be published. A path is masked too, and then names no file.
  const { value, fields, fault } = await step(showSteps.maskTexts, () => maskValue($, call, call.input, ''))
  const content = value as unknown as PageContent
  const { items } = content
  const masked = [fields.length === 0 ? null : secretStrings.notKept, fault]

  const { faults: ofPictures, pictures } = await step(showSteps.readPictures, () => readPictures($, items))
  const ofEntries = await step(showSteps.readEntries, () => judgeEntries($, call, items))
  if ('kind' in ofEntries) return ofEntries
  const alike = findAlike(items, (file) => pictures.get(file)?.digest)
  const faults = [...ofPictures, ...alike, ...ofEntries]
  if (faults.length > 0) return { kind: 'failed', text: ran([showTexts.faulty(faults), ...masked]).text }

  // A round nobody has shown them would take the place of the one they have, and their answers to that would not count.
  if ((await step(showSteps.readAway, () => readAway($, call))) !== null) {
    return { kind: 'failed', text: ran([showTexts.away, ...masked]).text }
  }

  const goOn = (): Promise<Outcome> => build($, call, live, content, pictures, masked)
  if (needsPage(items)) return goOn()
  const refusal = { reason: showTexts.noPageNeeded, instead: null, isPassable: true } as const
  return { kind: 'refused', refusal, others: [], work: live.work, goOn }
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

/** What is wrong with the entries the items name, or the outcome that ends the call where the ledger cannot be read. */
async function judgeEntries(
  $: EngineInterface,
  call: Call,
  items: readonly PageItem[],
): Promise<readonly string[] | Outcome> {
  const named = items.map(({ entry }) => entry)
  if (named.every((entry) => entry === undefined)) return []
  const { items: entries, unreadable } = await readOpen($, call)
  const [shut] = unreadable
  if (shut !== undefined) return endUnreadable(shut)
  const open = entries.filter(isForPerson).map(({ id }) => id)
  return named.flatMap((entry, at) => {
    if (entry === undefined) return []
    const place = `items[${String(at)}]`
    if (!open.includes(entry)) return [showTexts.notOpen(place, entry)]
    return named.indexOf(entry) < at ? [showTexts.namedTwice(place, entry)] : []
  })
}

async function build(
  $: EngineInterface,
  call: Call,
  live: Live,
  content: PageContent,
  pictures: ReadonlyMap<string, Picture>,
  masked: readonly (string | null)[],
): Promise<Outcome> {
  const { items } = content
  const found = await step(showSteps.readAsked, () => findPage($, live))
  if (found.kind === 'unreadable') return endUnreadable(found.file)
  const { page, round, link, unanswered } = found
  /** The items with their numbers, and the digest of each picture in this field of its exhibit. */
  const numbered = (field: 'file' | 'sha256'): readonly JsonObject[] => {
    const list = items.map((item, index) => ({ ...item, number: index + 1 }))
    return JSON.parse(JSON.stringify(list), (_, value: Exhibit | null) => {
      const picture = pictures.get(value?.file ?? '')
      return picture === undefined ? value : { ...value, [field]: picture.digest }
    }) as readonly JsonObject[]
  }
  const text = await step(showSteps.build, () =>
    buildPage($, {
      language: 'en',
      ...content,
      page,
      round,
      words: { ...fixedWords, ...content.words },
      // A digest in the place of each path, so that no path of this computer stands in a published page.
      items: numbered('file'),
      pictures: Object.fromEntries([...pictures.values()].map(({ digest, address }) => [digest, address])),
    }),
  )
  const name = `${page}-${String(round)}.html`
  const folder = await step(showSteps.write, () =>
    findPagesFolder($, sessionCacheFolder(call.place.roots, live.work, live.session.name)),
  )
  const unwritten = endUnwritten(await step(showSteps.write, () => writePage($, call, folder, name, text)))
  if (unwritten !== null) return unwritten
  // The record comes before the times: a kill between them has a question of this page named once too often, where the
  // other order would have one count as put that no page asks. The next round takes the times off that were left.
  const unkept = endUnwritten(
    await step(showSteps.keepRound, () => addRound($, call, live, found, numbered('sha256'))),
  )
  if (unkept !== null) return unkept
  const named = items.flatMap(({ entry }) => (entry === undefined ? [] : [entry]))
  const left = unanswered.filter((entry) => !named.includes(entry))
  const unmarked = endUnwritten(await step(showSteps.markAsked, () => markAsked($, call, named, left)))
  if (unmarked !== null) return unmarked
  const path = `${folder}/${name}`
  const { what, told } = await step(showSteps.publish, () => publishWay($, call, { path, link }))
  return ran([showTexts.built(page, round, path), showTexts.toDo(what), ...masked, ...told])
}
