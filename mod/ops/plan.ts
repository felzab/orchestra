// Adds items to the work's plan, each with its requirements, paths and premises, from which `brief` renders an order.
//
// A call is added whole or not at all: where any part of it is refused, nothing is written. Each requirement stands once in
// the plan and an item names its own by id. The plan is read and written in one change of the file, so what stands there
// is judged as it is written, and the fields the program does not know stay. A secret in any text the call stores, a
// part's included, is taken out before anything is compared or written, since every order rendered from the item would
// carry it.
import type { EngineInterface } from 'claude-code'
import { lineBreaks } from '../core/order.ts'
import { planFile, workFile, workFolder } from '../core/paths.ts'
import { asPlan, asWork, type Plan, type PlannedItem } from '../core/records.ts'
import type { Call, JsonObject, JsonValue, Operation, Outcome, PlanPart, Schema } from '../core/types.ts'
import { look } from '../io/holder.ts'
import { changeJson, readJson, type Change } from '../io/store.ts'
import { endUnreadable, endUnwritten, ran, refuse, step } from '../io/work.ts'
import { maskWords } from '../io/words.ts'
import { spellPath } from '../io/workspace.ts'
import { planSteps, planTexts } from '../text/plan.ts'
import { secretStrings } from '../text/secrets.ts'
import { statusTexts } from '../text/status.ts'
import { noteByHand, workTexts } from '../text/work.ts'

type Requirement = NonNullable<Plan['requirements']>[number]

/** A requirement as a call gives it: whole, or by its id alone. */
interface GivenRequirement {
  readonly id: string
  readonly statement?: string
  readonly source?: string
  readonly proof?: string
}

interface GivenItem {
  readonly title: string
  readonly paths: readonly string[]
  readonly requirements: readonly GivenRequirement[]
  readonly premises: PlannedItem['premises']
  readonly expectedChangedLines?: number
}

/** The words of a requirement beside its id, which a call gives all or none of. */
const words = ['statement', 'source', 'proof'] as const

const text: Schema = { type: 'string', minLength: 1 }

/**
 * A text the order renders as one line of its own, so that a line break in it cannot open a section of the order. A
 * description given beside it says what the text is and that it stands on one line, as a misfit names it.
 */
export const line: Schema = {
  ...text,
  pattern: `^[^${lineBreaks}]+$`,
  description: 'A text on one line.',
}

export function plan($: EngineInterface, parts: readonly PlanPart[]): Operation {
  const fieldsOf = (pick: (part: PlanPart) => Readonly<Record<string, Schema>>): Record<string, Schema> =>
    Object.fromEntries(parts.flatMap((part) => Object.entries(pick(part))))
  // A part's fields stand first, so that where one bears a name of the plan's own, the plan's wins.
  const item: Schema = {
    type: 'object',
    properties: {
      ...fieldsOf((part) => part.itemFields),
      title: { ...text, description: 'What the item is, in a few words.' },
      paths: {
        type: 'array',
        items: line,
        description:
          "The files it changes, each relative to the project's folder, or absolute inside the work's own design/ or specs/ folder.",
      },
      requirements: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            id: { type: 'string', pattern: '^REQ-[1-9]\\d*$', description: 'an id such as REQ-7' },
            statement: { ...line, description: 'What has to hold, on one line.' },
            source: {
              ...line,
              description: 'Where it comes from, such as a sentence of the request or a ruling, on one line.',
            },
            proof: { ...line, description: 'What shows that it holds, on one line.' },
          },
          required: ['id'],
          additionalProperties: false,
        },
        description:
          'Its requirements, each whole, with statement, source and proof, or by its id alone where the plan holds it already.',
      },
      premises: {
        type: 'array',
        items: {
          type: 'object',
          properties: { claim: line, source: line },
          required: ['claim', 'source'],
          additionalProperties: false,
        },
        description: 'What it takes as given, each claim with the place where it can be checked.',
      },
      expectedChangedLines: {
        type: 'integer',
        minimum: 0,
        description: 'How many lines it is expected to change. It may be left out.',
      },
    },
    required: ['title', 'paths', 'requirements', 'premises'],
    additionalProperties: false,
  }
  return {
    name: 'plan',
    summary: "Adds items to the work's plan, each with its requirements, paths and premises",
    input: {
      type: 'object',
      properties: {
        ...fieldsOf((part) => part.fields),
        items: {
          type: 'array',
          items: item,
          description: 'The items to add. Each gets its id, S1, S2 and so on, by one counter for the work.',
        },
      },
      additionalProperties: false,
    },
    findMisfit: (input) => findPartial(itemsOf(input)),
    callers: ['coordinator'],
    changes: 'the work',
    handler: (call) => runPlan($, call, parts),
    byHand: [
      `Write no key, password or other secret into byhand.md, and put "${secretStrings.removed}" in its place.`,
      'Keep the list of the items, with their requirements, paths and premises, in your reply, and write each item as one line into byhand.md.',
      'Compare the ids by a search for REQ-[0-9]+ over the specification and the briefs.',
      noteByHand,
    ],
  }
}

/** The dispatch has held the fields to the schema, so each has its type here. */
const itemsOf = (input: JsonObject): readonly GivenItem[] => (input.items ?? []) as unknown as readonly GivenItem[]

/** The first word of a requirement that is missing where another is given, as a misfit names it, or `null`. */
function findPartial(items: readonly GivenItem[]): string | null {
  for (const [index, { requirements }] of items.entries()) {
    for (const [place, requirement] of requirements.entries()) {
      const lacking = words.find((word) => requirement[word] === undefined)
      if (lacking !== undefined && words.some((word) => requirement[word] !== undefined)) {
        return planTexts.partOfRequirement(`items[${String(index)}].requirements[${String(place)}].${lacking}`)
      }
    }
  }
  return null
}

async function runPlan($: EngineInterface, call: Call, parts: readonly PlanPart[]): Promise<Outcome> {
  // The dispatch has taken the folder, unless no work stands there.
  const standing = await look($, call)
  if (standing.kind !== 'holds') return { kind: 'failed', text: statusTexts.noWork }
  const name = standing.held.work
  const folder = workFolder(call.place.roots, name)
  const work = await readJson($, workFile(folder), asWork)
  if (work.kind === 'unreadable') return endUnreadable(work.file)
  if (work.kind === 'missing') return refuse(workTexts.noWork(name))
  if (work.value.end !== null) return refuse(workTexts.workEnded(name))

  for (const part of parts) {
    const sentence = await step(planSteps.askParts, () => part.check(call))
    if (sentence !== null) return refuse(sentence)
  }
  const given = itemsOf(call.input)
  const misplaced = await step(planSteps.placePaths, () => findMisplaced($, folder, pathsOf(given)))
  if (misplaced !== null) return refuse(misplaced)
  // Before the requirements are compared, so that one given again with the same secret is the one that stands.
  const stored = await step(planSteps.maskTexts, () => maskCall($, call, given, parts))
  const told = [
    stored.fields.length === 0 ? null : `${secretStrings.notKept} ${planTexts.maskedIn(stored.fields)}`,
    stored.fault,
  ]

  // Asked anew at each try of the write, from the plan as it stands then.
  let made = null as Made | null
  const written = await step(planSteps.writePlan, () =>
    changeJson($, call, planFile(folder), asPlan, (old) => {
      made = addItems(old, stored)
      return 'refusal' in made ? null : made.fields
    }),
  )
  // The coordinator may write the items down by hand now, so it hears of the secret all the same.
  const unwritten = endUnwritten(written)
  if (unwritten !== null) return { ...unwritten, text: ran([unwritten.text, ...told]).text }
  if (made !== null && 'refusal' in made) return refuse(made.refusal)
  const added = made?.added ?? []
  return ran([added.length === 0 ? planTexts.noItem : planTexts.added(added), ...told])
}

/** What a call stores, each text in it taken through the secret patterns. */
interface Stored {
  readonly items: readonly GivenItem[]
  /** What the parts store with each item, by the item's place in the call. */
  readonly withItems: readonly JsonObject[]
  /** What each part adds to its own list, by the part's name. */
  readonly lists: readonly (readonly [string, readonly JsonValue[]])[]
  /** The fields a secret was taken out of, as a misfit names a field. */
  readonly fields: readonly string[]
  /** The sentence where Claude Code could not look and the patterns decided alone, or `null`. */
  readonly fault: string | null
}

/**
 * Takes every text the call stores through the secret patterns, as the person's own words are: the items' own fields,
 * their paths among them, and what each part gives. A part is handed the item and the fields as the call gave them.
 */
async function maskCall(
  $: EngineInterface,
  call: Call,
  given: readonly GivenItem[],
  parts: readonly PlanPart[],
): Promise<Stored> {
  const fields: string[] = []
  const seen = { fault: null as string | null }
  /** Each text within a value, at any depth. */
  const mask = async (value: JsonValue, field: string): Promise<JsonValue> => {
    if (typeof value === 'string') {
      const masked = await maskWords($, call, value)
      if (masked.isMasked) fields.push(field)
      seen.fault ??= masked.fault
      return masked.text
    }
    if (value === null || typeof value !== 'object') return value
    const entries = isList(value) ? [...value.entries()] : Object.entries(value)
    const done: [string | number, JsonValue][] = []
    for (const [key, inner] of entries) {
      done.push([key, await mask(inner, typeof key === 'number' ? `${field}[${String(key)}]` : `${field}.${key}`)])
    }
    return isList(value) ? done.map(([, inner]) => inner) : Object.fromEntries(done)
  }
  const items: GivenItem[] = []
  const withItems: JsonObject[] = []
  for (const [index, item] of given.entries()) {
    const at = `items[${String(index)}]`
    const { title, paths, requirements, premises } = item
    const own = (await mask(
      { title, paths, requirements, premises } as unknown as JsonObject,
      at,
    )) as unknown as GivenItem
    items.push({ ...item, ...own })
    const raw = item as unknown as JsonObject
    const theirs = Object.fromEntries(parts.flatMap((part) => Object.entries(part.withItem(raw))))
    withItems.push((await mask(theirs, at)) as JsonObject)
  }
  const lists: (readonly [string, readonly JsonValue[]])[] = []
  for (const part of parts) {
    const more = part.inList(call.input)
    if (more.length > 0) lists.push([part.name, (await mask(more, part.name)) as readonly JsonValue[]])
  }
  return { items, withItems, lists, fields, fault: seen.fault }
}

// The paths

/** A path that opens with a drive and a separator, or with a separator, as Git Bash's `/c/...` does. */
export const isAbsolute = (path: string): boolean => /^(?:[A-Za-z]:)?[\\/]/.test(path)

/**
 * Whether a path is one relative to the project's folder, by what it is: its first segment a plain name, of letters,
 * marks, digits, spaces and `. _ - + @ ( ) [ ]`, and no segment climbing out. Every other start, such as `~`, `$HOME`,
 * `%USERPROFILE%` or `D:` with no separator, a shell or Windows reads outside the folder. A later segment may hold any
 * character, as file names of Remix (`$city`) and Next.js (`[slug]`) do: it stays under the plain name before it.
 */
function isInProject(path: string): boolean {
  const [first = ''] = path.split(/[\\/]/)
  return /^[\p{L}\p{M}\p{N} ._+@()[\]-]+$/u.test(first) && !leavesFolder(path)
}

/** Whether a relative path climbs above the folder it starts in, at any point. */
function leavesFolder(path: string): boolean {
  let depth = 0
  for (const name of path.split(/[\\/]/)) {
    if (name === '..') depth -= 1
    else if (name !== '' && name !== '.') depth += 1
    if (depth < 0) return true
  }
  return false
}

/**
 * The sentence on the first path that lies where no path an agent is to change may: outside the project's folder, or,
 * given absolute, outside the work's own design/ and specs/. Each path comes with its field, as a misfit names it.
 * `folder` is the work's. `brief` asks the same of its own field `paths`.
 */
export async function findMisplaced(
  $: EngineInterface,
  folder: string,
  given: readonly (readonly [field: string, path: string])[],
): Promise<string | null> {
  // Spelled as the given paths are, so that a drive's case, a separator or a link does not decide. Only once an absolute
  // path asks for them, so that a call of relative paths alone does not hang on either folder.
  let folders = null as Promise<readonly [string, string]> | null
  for (const [field, path] of given) {
    if (!isAbsolute(path)) {
      if (!isInProject(path)) return planTexts.outsideProject(field)
      continue
    }
    folders ??= Promise.all([spellPath($, `${folder}/design`), spellPath($, `${folder}/specs`)])
    const [design, specs] = await folders
    // Both folders were spelled, so a path that cannot be, as on a drive that is missing, lies in neither.
    const spelled = await spellPath($, path).catch(() => null)
    if (spelled === null || ![design, specs].some((inside) => spelled.startsWith(`${inside}/`))) {
      return planTexts.elsewhere(field, design, specs)
    }
  }
  return null
}

/** Each path of the items, with its field. */
const pathsOf = (items: readonly GivenItem[]): readonly (readonly [string, string])[] =>
  items.flatMap(({ paths }, index) =>
    paths.map((path, place) => [`items[${String(index)}].paths[${String(place)}]`, path] as const),
  )

// The plan

type Made =
  | { readonly refusal: string }
  | { readonly fields: Change<Plan>; readonly added: readonly { readonly id: string; readonly title: string }[] }

/** A requirement the plan or the call holds, with the field of the call that gave it first, or `null` for the plan. */
interface Known {
  readonly requirement: Requirement
  readonly earlier: string | null
}

const isList = (value: JsonValue | undefined): value is readonly JsonValue[] => Array.isArray(value)

/** The plan's new lists, or why the call is refused. `old` is `null` where the work has no plan yet. */
function addItems(old: Plan | null, { items, withItems, lists }: Stored): Made {
  const standing = old?.requirements ?? []
  const known = new Map<string, Known>(standing.map((one) => [one.id, { requirement: one, earlier: null }]))
  const added: Requirement[] = []
  const given = items.flatMap(({ requirements }, index) =>
    requirements.map((requirement, place) => ({
      requirement,
      field: `items[${String(index)}].requirements[${String(place)}]`,
    })),
  )
  // Those given whole first, so that an item may name by its id one that a later item of the call gives.
  for (const { requirement, field } of given) {
    const { id, statement, source, proof } = requirement
    if (statement === undefined || source === undefined || proof === undefined) continue
    const whole: Requirement = { id, statement, source, proof }
    const before = known.get(id)
    if (before === undefined) {
      known.set(id, { requirement: whole, earlier: field })
      added.push(whole)
      continue
    }
    const differing = words.find((word) => before.requirement[word] !== whole[word])
    if (differing !== undefined) {
      const [was, is] = [before.requirement[differing], whole[differing]]
      return { refusal: planTexts.otherwiseGiven(`${field}.${differing}`, id, differing, before.earlier, was, is) }
    }
  }
  const unknown = given.find(({ requirement }) => !known.has(requirement.id))
  if (unknown !== undefined) {
    return { refusal: planTexts.unknownRequirement(`${unknown.field}.id`, unknown.requirement.id) }
  }

  const counted = (old?.items ?? []).map(({ id }) => Number(id.slice(1)))
  const first = Math.max(0, ...counted) + 1
  // What a part stores stands first, so that where it bears a name of the plan's own, the plan's wins.
  const made = items.map((item, index): PlannedItem => ({
    ...withItems[index],
    id: `S${String(first + index)}`,
    title: item.title,
    paths: item.paths,
    requirements: [...new Set(item.requirements.map(({ id }) => id))],
    premises: item.premises,
    ...(item.expectedChangedLines === undefined ? {} : { expectedChangedLines: item.expectedChangedLines }),
  }))
  // A part's own list keeps what stands in it. The form of the plan does not know it, so it is read as it stands.
  const kept = (old ?? {}) as unknown as JsonObject
  const longer = lists.map(([name, more]) => {
    const before = kept[name]
    return [name, [...(isList(before) ? before : []), ...more]] as const
  })
  const fields: Change<Plan> = {
    ...Object.fromEntries(longer),
    // Written as they were read, so that no part's list takes their place.
    format: 1,
    sessions: old?.sessions ?? [],
    requirements: [...standing, ...added],
    items: [...(old?.items ?? []), ...made],
  }
  return { fields, added: made.map(({ id, title }) => ({ id, title })) }
}
