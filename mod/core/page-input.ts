// What `show` is given: the fields of a page and of each item on it, and which items need a page at all.
import { englishWords, germanWords, pageInputTexts } from '../text/page-input.ts'
import type { InputSchema, JsonObject, Schema } from './types.ts'

/** A picture where it has a `file`, and otherwise a drafted text. */
export interface Exhibit {
  readonly file?: string
  readonly text: string
  readonly caption?: string
  readonly scale?: 1 | 2
  readonly where?: string
  /** Line n of it says what line n of `text` means in the reader's language. */
  readonly meaning?: string
  /** Of the text, where it is another than the page's. */
  readonly language?: string
}

export interface PageItem {
  readonly kind: 'choose' | 'approve'
  readonly question: string
  /** Its name in two or three words. Without one the page takes the question, cut at its end. */
  readonly short?: string
  readonly heading?: string
  readonly recommended?: string
  readonly reason?: string
  readonly entry?: string
  readonly options?: readonly {
    readonly name: string
    readonly line?: string
    readonly meaning?: string
    /** Of the name, where it is another than the page's. */
    readonly language?: string
    readonly exhibits?: readonly Exhibit[]
  }[]
  /** With `problem` and `example`, its background: the parts of its description, in this order. */
  readonly line?: string
  readonly problem?: string
  readonly example?: string
  readonly exhibits?: readonly Exhibit[]
}

export interface PageContent {
  readonly page?: undefined
  readonly title: string
  readonly language?: string
  readonly words?: Readonly<Record<string, string>>
  readonly items: readonly PageItem[]
}

/** The page's content, or `page` and `link` of one that was published. */
export type PageInput = { readonly page: string; readonly link: string } | PageContent

/** The fields of a call that the schema and `findPageMisfit` have let through. */
export const pageInputOf = (input: JsonObject): PageInput => input as unknown as PageInput

const text: Schema = { type: 'string', minLength: 1 }
const oneLine: Schema = { type: 'string', pattern: '^[^\\r\\n]+$' }
const language: Schema = { type: 'string', pattern: '^[A-Za-z]{2,8}(?:-[A-Za-z0-9]{1,8})*$' }

const exhibits: Schema = {
  type: 'array',
  description:
    'What is shown. A picture has file, text, and where wanted caption and scale. A drafted text has text, and where wanted where, and meaning with language. ' +
    'A single drafted text to approve can be edited on the page; beside a second one the person writes what is to change. No two options show the same pictures.',
  items: {
    type: 'object',
    properties: {
      file: {
        type: 'string',
        pattern: '^(?:[A-Za-z]:[\\\\/]|/).',
        description: 'The absolute path of a PNG, JPEG or WebP file that you may read without a question, as in the project or your scratchpad.',
      },
      text: { ...text, description: 'What the picture shows, in words, or the draft itself.' },
      caption: { ...text, description: 'A few words above the picture, such as "Before", where neither the question nor its name says them.' },
      scale: { enum: [1, 2], description: "2 for a picture taken at twice the screen's pixels. 1 where it is left out." },
      where: { ...text, description: 'Where the drafted text appears.' },
      meaning: {
        ...text,
        description:
          "What a drafted text in another language than the reader's says in theirs, line for line, with an empty line where none is needed. It needs language beside it.",
      },
      language: { ...language, description: "The language tag of a drafted text in another language than the page's, by which a screen reader speaks it." },
    },
    required: ['text'],
    additionalProperties: false,
  },
}

export const pageSchema: InputSchema = {
  type: 'object',
  properties: {
    title: { ...text, description: "The page's title." },
    language: { ...language, description: 'A language tag such as de, for the language the page is written in. en where it is left out.' },
    words: {
      type: 'object',
      properties: Object.fromEntries(Object.keys(englishWords).map((key) => [key, text])),
      additionalProperties: false,
      description: `The page's own fixed words, each under its key. A page in English or German has them, and one given here takes the place of its own; a page in any other language needs all of them. {n} stands for a number, or in choose and chosen for an option's letter. In English: ${JSON.stringify(englishWords)}.`,
    },
    items: {
      type: 'array',
      minItems: 1,
      description:
        'The questions in their order. Each has kind and question, and where wanted short, heading, line, problem, example, entry, and recommended with reason. ' +
        'One of the kind choose has options, 2 to 26, each with name, and where wanted line, meaning with language, and its own exhibits; the item itself has none. ' +
        'One of the kind approve has no options and needs line, exhibits or both. ' +
        'An exhibit is a picture (file, text, caption, scale) or a drafted text (text, where, meaning, language). ' +
        'Up to eight items get a page only where one has a picture, a drafted text to approve or more than four options: ask others in the dialog.',
      items: {
        type: 'object',
        properties: {
          kind: {
            enum: ['choose', 'approve'],
            description: 'choose: one of several options. approve: whether what is shown fits or is to change.',
          },
          question: { ...text, description: 'The question. That of an entry is given in the words of the entry.' },
          short: {
            type: 'string',
            pattern: '^[^\\r\\n]{1,30}$',
            description:
              'A name for the question in two or three words, on one line of at most 30 characters, such as "Booking fee", by which the person finds it on the page and in its overview. Each item of a page with more than three gets one. Where it is left out, the question itself stands there, cut at its end.',
          },
          heading: { ...text, description: 'Items in a row with the same heading stand under it.' },
          recommended: {
            type: 'string',
            pattern: '^(?:[A-Z]|fits)$',
            description: 'The letter of an option, A for the first, or for approve the word fits. It needs reason beside it.',
          },
          reason: { ...text, description: 'Why it is recommended, in one sentence.' },
          entry: {
            type: 'string',
            pattern: '^L-[1-9]\\d*$',
            description: 'The id of the open question to the person that this item puts, such as L-7. No other item puts the same one.',
          },
          options: {
            type: 'array',
            description:
              "For choose alone. Where things can stay as they are, today's state is one of them and named so, with its own picture where the others have one.",
            items: {
              type: 'object',
              properties: {
                name: text,
                line: {
                  ...oneLine,
                  description:
                    'One paragraph of up to three sentences: what the option is, what it gives and what it costs. Give it only where it says something that neither the name nor the picture shows.',
                },
                meaning: {
                  ...oneLine,
                  description:
                    "What the name says in the reader's language, on one line, where it is itself a text to judge in another one. It needs language beside it.",
                },
                language: { ...language, description: 'The language tag of such a name.' },
                exhibits,
              },
              required: ['name'],
              additionalProperties: false,
            },
          },
          line: {
            ...text,
            description:
              'Stands below the question and, with problem and example, holds all the person needs to decide: what is so today and what one has to know, and for approve what is to be judged. As short as that allows for an easy question, where it stands alone, and up to about four sentences for a hard one. A new line begins a paragraph, and an https address on a line of its own becomes a link.',
          },
          problem: {
            ...text,
            description:
              'For a hard question: why it has to be decided, and what goes wrong otherwise, in one to about four sentences. A new line begins a paragraph.',
          },
          example: {
            ...text,
            description:
              'For a hard question: one worked case, who does what and what happens then, in one to about four sentences. A new line begins a paragraph.',
          },
          exhibits,
        },
        required: ['kind', 'question'],
        additionalProperties: false,
      },
    },
    page: {
      type: 'string',
      pattern: '^[a-z0-9]{4}$',
      description: 'The id of a page, four letters or digits, beside link alone.',
    },
    link: {
      type: 'string',
      pattern: '^https://\\S+$',
      description: 'The https address the page was published at, beside page alone.',
    },
  },
  additionalProperties: false,
}

/** Each exhibit of an item with its place in the input, such as `items[0].options[1].exhibits[0]`. */
export function exhibitsOf(
  item: PageItem,
  at: number,
): readonly { readonly place: string; readonly exhibit: Exhibit }[] {
  const placed = (place: string, list: readonly Exhibit[] = []) =>
    list.map((exhibit, index) => ({ place: `${place}.exhibits[${String(index)}]`, exhibit }))
  const own = `items[${String(at)}]`
  return [
    ...placed(own, item.exhibits),
    ...(item.options ?? []).flatMap((option, index) => placed(`${own}.options[${String(index)}]`, option.exhibits)),
  ]
}

const ownWords: Readonly<Record<string, Readonly<Record<string, string>>>> = { en: englishWords, de: germanWords }

/** The fixed words of a page: orchestra's own where it has them in the page's language, and in their place those of the call. */
export function wordsOf({ language = 'en', words }: Partial<PageContent>): Readonly<Record<string, string>> {
  const [main = ''] = language.toLowerCase().split('-')
  return { ...ownWords[main], ...words }
}

/** Everything that is wrong between the fields, as a clause, or `null`. The schema has let each field through by then. */
export function findPageMisfit(input: JsonObject): string | null {
  const { page, link, ...content } = input
  if (page !== undefined || link !== undefined) {
    const isWhole = page !== undefined && link !== undefined && Object.keys(content).length === 0
    return isWhole ? null : pageInputTexts.pageAndLink
  }
  const given = content as unknown as Partial<PageContent>
  const { title, items, language } = given
  const words = wordsOf(given)
  const missing = Object.keys(englishWords).filter((key) => !(key in words))
  const misfits = [
    ...(title === undefined || items === undefined ? [pageInputTexts.titleAndItems] : []),
    ...(language === undefined || missing.length === 0 ? [] : [pageInputTexts.words(language, missing)]),
    ...(items ?? []).flatMap(misfitsOf),
  ]
  return misfits.length === 0 ? null : misfits.join('; ')
}

const countLines = (lines: string): number => lines.split(/\r?\n/).length

function misfitsOf(item: PageItem, at: number): readonly string[] {
  const place = `items[${String(at)}]`
  const { kind, options = [], recommended, reason } = item
  const isChoice = kind === 'choose'
  const foreign = isChoice ? (['exhibits'] as const) : (['options'] as const)
  const misfits = foreign
    .filter((field) => item[field] !== undefined)
    .map((field) => pageInputTexts.notFor(`${place}.${field}`, kind))
  if (isChoice && (options.length < 2 || options.length > 26)) misfits.push(pageInputTexts.options(`${place}.options`))
  if (!isChoice && item.line === undefined && (item.exhibits ?? []).length === 0) {
    misfits.push(pageInputTexts.nothingShown(place))
  }
  const answers = isChoice ? options.map((_, index) => String.fromCharCode(65 + index)) : ['fits']
  // Without options nothing could be recommended, and that is said already.
  if (recommended !== undefined && answers.length > 0 && !answers.includes(recommended)) {
    misfits.push(pageInputTexts.recommended(`${place}.recommended`, answers))
  }
  if ((recommended === undefined) !== (reason === undefined)) misfits.push(pageInputTexts.pair(place))
  for (const [index, { meaning, language: its }] of options.entries()) {
    if (meaning !== undefined && its === undefined) misfits.push(pageInputTexts.language(`${place}.options[${String(index)}]`))
  }
  for (const { place: its, exhibit } of exhibitsOf(item, at)) {
    const strange = exhibit.file === undefined ? (['caption', 'scale'] as const) : (['where', 'meaning', 'language'] as const)
    for (const field of strange) {
      if (exhibit[field] !== undefined) misfits.push(pageInputTexts.notForExhibit(`${its}.${field}`))
    }
    const { file, text: draft, meaning } = exhibit
    if (file !== undefined || meaning === undefined) continue
    if (exhibit.language === undefined) misfits.push(pageInputTexts.language(its))
    if (countLines(meaning) !== countLines(draft)) {
      misfits.push(pageInputTexts.meaning(`${its}.meaning`, countLines(meaning), countLines(draft)))
    }
  }
  return misfits
}

/**
 * Each option that shows the same pictures in the same order as one before it, and the same drafted texts, as a clause that
 * names both. An option with a picture that has no digest, since it could not be read, is passed over.
 */
export function findAlike(items: readonly PageItem[], digestOf: (file: string) => string | undefined): readonly string[] {
  return items.flatMap(({ options = [] }, at) => {
    const shown = options.map(({ exhibits: its = [] }) => {
      const digests = its.flatMap(({ file }) => (file === undefined ? [] : [digestOf(file)]))
      const drafts = its.flatMap(({ file, text: draft }) => (file === undefined ? [draft] : []))
      return digests.length === 0 || digests.includes(undefined) ? null : JSON.stringify([digests, drafts])
    })
    const nameAt = (index: number): string =>
      `"items[${String(at)}].options[${String(index)}]" (${options[index]?.name ?? ''})`
    return shown.flatMap((digests, index) => {
      const first = shown.indexOf(digests)
      return digests === null || first === index ? [] : [pageInputTexts.alike(nameAt(first), nameAt(index))]
    })
  })
}

/**
 * Whether the questions need a page: more than eight, or one with something to see or edit, or with more options than the
 * four the ask tool takes.
 */
export function needsPage(items: readonly PageItem[]): boolean {
  return (
    items.length > 8 ||
    items.some(
      (item, at) =>
        (item.options ?? []).length > 4 ||
        exhibitsOf(item, at).some(({ exhibit }) => exhibit.file !== undefined || item.kind === 'approve'),
    )
  )
}
