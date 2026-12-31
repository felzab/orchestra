// What `show` is given: the fields of a page and of each item on it.
import { pageInputTexts } from '../text/pages.ts'
import type { Schema, ToolForm } from './types.ts'

/** A picture where it has a `file`, and otherwise a drafted text. */
export interface Exhibit {
  readonly file?: string
  readonly text: string
  readonly caption?: string
  /** Of a picture to approve: such as the phone, where another shows the computer. */
  readonly view?: string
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

/** The letter an option bears, by its place. */
export const letterAt = (index: number): string => String.fromCharCode(65 + index)

export interface PageContent {
  readonly title: string
  readonly language?: string
  readonly items: readonly PageItem[]
}

const text: Schema = { type: 'string', minLength: 1 }
const language: Schema = { type: 'string', pattern: '^[A-Za-z]{2,8}(?:-[A-Za-z0-9]{1,8})*$' }

const exhibits: Schema = {
  type: 'array',
  description:
    'What is shown. A picture has file, text, and where wanted view, caption and scale. A drafted text has text, and where wanted where, and meaning with language. ' +
    'It cannot be edited on the page: behind "Change" the person writes what is to change.',
  items: {
    type: 'object',
    properties: {
      file: {
        type: 'string',
        pattern: '^(?:[A-Za-z]:[\\\\/]|/).',
        description:
          'The absolute path of a PNG, JPEG or WebP file that you may read without a question, as in the project or your scratchpad. Cut it to what is judged, with as much around it as shows where it stands: of a long one the page shows the beginning alone, until the person opens it. ' +
          'One screen to a picture, never several joined. Where colours, lines or spacing are judged, give that part a picture of its own, wider than high and at most 480 pixels wide on the screen: the page shows a larger one smaller, and thin lines and pale greys fade in it.',
      },
      text: { ...text, description: 'What the picture shows, in words, or the draft itself.' },
      caption: { ...text, description: 'A few words above the picture, such as "Before", where neither the question nor its name says them.' },
      view: {
        ...text,
        description:
          'For a picture to approve, where they show more than one screen or state: which this one shows, such as "Phone". The page shows the pictures of one view at a time, and caption tells those apart.',
      },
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

export const pageSchema: ToolForm['input'] = {
  type: 'object',
  properties: {
    title: { ...text, description: "The page's title." },
    goesOn: {
      type: 'boolean',
      description:
        'True where work is left that does not wait for these answers, false where all of it waits. End your turn with the link all the same: ' +
        'where it is true, orchestra or whatever else comes first begins your next turn, and you go on there.',
    },
    language: { ...language, description: 'A language tag such as de, for the language the questions are written in. en where it is left out.' },
    items: {
      type: 'array',
      minItems: 1,
      description:
        'The questions in their order. Each has kind and question, and where wanted short, heading, line, problem, example, and recommended with reason. ' +
        'One of the kind choose has options, 2 to 26, each with name, and where wanted line, meaning with language, and its own exhibits; the item itself has none. ' +
        'One of the kind approve has no options and needs line, exhibits or both. ' +
        'An exhibit is a picture (file, text, view, caption, scale) or a drafted text (text, where, meaning, language). ' +
        'Ask in the dialog instead where up to eight items have no picture, no drafted text to approve and at most four options each, unless the person wants a page.',
      items: {
        type: 'object',
        properties: {
          kind: {
            enum: ['choose', 'approve'],
            description: 'choose: one of several options. approve: whether what is shown fits or is to change.',
          },
          question: { ...text, description: 'The question.' },
          short: {
            ...text,
            description:
              'A name for the question in two or three words, about 30 characters, such as "Booking fee"; a longer one is cut on the page. By it the person finds it on the page and in its overview. Each item of a page with more than three gets one. Where it is left out, the question itself stands there, cut at its end.',
          },
          heading: { ...text, description: 'Items in a row with the same heading stand under it.' },
          recommended: {
            type: 'string',
            pattern: '^(?:[A-Z]|fits)$',
            description: 'The letter of an option, A for the first, or for approve the word fits. It needs reason beside it.',
          },
          reason: { ...text, description: 'Why it is recommended, in one sentence.' },
          options: {
            type: 'array',
            description:
              "For choose alone. Where things can stay as they are, today's state is one of them and named so, with its own picture where the others have one. " +
              'Options with several pictures give the same views in the same order, each view with one caption, such as "Phone": the page shows one view of all options at a time.',
            items: {
              type: 'object',
              properties: {
                name: text,
                line: {
                  ...text,
                  description:
                    'One paragraph of up to three sentences: what the option is, what it gives and what it costs. Give it only where it says something that neither the name nor the picture shows.',
                },
                meaning: {
                  ...text,
                  description:
                    "What the name says in the reader's language, where it is itself a text to judge in another one. It needs language beside it.",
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
  },
  required: ['title', 'goesOn', 'items'],
  additionalProperties: false,
}

/**
 * All that an item asks and shows, in one text that is the same for the same item, whatever order its fields came in. What is
 * recommended stays out: an answer the person gave holds without it.
 */
export const wordsOf = (item: PageItem): string =>
  JSON.stringify({ ...item, recommended: undefined, reason: undefined }, (_, one: unknown) =>
    one instanceof Object && !Array.isArray(one) ? Object.fromEntries(Object.entries(one).sort()) : one,
  )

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

/** Each thing that is wrong between the fields, as a clause. The schema has let each field through by then. */
export const findPageMisfits = ({ items }: PageContent): readonly string[] => items.flatMap(misfitsOf)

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
  const answers = isChoice ? options.map((_, index) => letterAt(index)) : ['fits']
  // Without options nothing could be recommended, and that is said already.
  if (recommended !== undefined && answers.length > 0 && !answers.includes(recommended)) {
    misfits.push(pageInputTexts.recommended(`${place}.recommended`, answers))
  }
  if ((recommended === undefined) !== (reason === undefined)) misfits.push(pageInputTexts.pair(place))
  for (const [index, { meaning, language: its }] of options.entries()) {
    if (meaning !== undefined && its === undefined) misfits.push(pageInputTexts.language(`${place}.options[${String(index)}]`))
  }
  for (const { place: its, exhibit } of exhibitsOf(item, at)) {
    const strange: readonly (keyof Exhibit)[] =
      exhibit.file === undefined ? ['caption', 'view', 'scale'] : ['where', 'meaning', 'language', ...(isChoice ? (['view'] as const) : [])]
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
