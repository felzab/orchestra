// Adds items to the work's plan, each with its requirements, paths and premises, from which `brief` renders an order.
//
// A call is added whole or not at all: where any part of it is refused, nothing is written. Each requirement stands once in
// the plan and an item names its own by id. The plan is read and written in one change of the file, so what stands there
// is judged as it is written, and the fields the program does not know stay. A secret in the items' texts is taken out
// before anything is compared or written, since every order rendered from the item would carry it.
import type { EngineInterface } from 'claude-code'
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

export function plan($: EngineInterface, parts: readonly PlanPart[]): Operation {
  const fieldsOf = (pick: (part: PlanPart) => Readonly<Record<string, Schema>>): Record<string, Schema> =>
    Object.fromEntries(parts.flatMap((part) => Object.entries(pick(part))))
  const item: Schema = {
    type: 'object',
    properties: {
      title: { ...text, description: 'What the item is, in a few words.' },
      paths: {
        type: 'array',
        items: text,
        description:
          "The files it changes, each relative to the project's folder, or absolute inside the work's own design/ or specs/ folder.",
      },
      requirements: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            id: { type: 'string', pattern: '^REQ-[1-9]\\d*$', description: 'an id such as REQ-7' },
            statement: { ...text, description: 'What has to hold.' },
            source: { ...text, description: 'Where it comes from, such as a sentence of the request or a ruling.' },
            proof: { ...text, description: 'What shows that it holds.' },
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
          properties: { claim: text, source: text },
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
      ...fieldsOf((part) => part.itemFields),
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
        items: {
          type: 'array',
          items: item,
          description: 'The items to add. Each gets its id, S1, S2 and so on, by one counter for the work.',
        },
        ...fieldsOf((part) => part.fields),
      },
      additionalProperties: false,
    },
    findMisfit: (input) => findPartial(itemsOf(input)),
    callers: ['coordinator'],
    changes: 'the work',
    handler: (call) => runPlan($, call, parts),
    byHand: [
      'Keep the list of the items, with their requirements, paths and premises, in your reply.',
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
  const misplaced = await step(planSteps.placePaths, () => findMisplaced($, folder, given))
  if (misplaced !== null) return refuse(misplaced)
  // Before the requirements are compared, so that one given again with the same secret is the one that stands.
  const { items, isMasked, fault } = await step(planSteps.maskTexts, () => maskItems($, call, given))

  // Asked anew at each try of the write, from the plan as it stands then.
  let made = null as Made | null
  const written = await step(planSteps.writePlan, () =>
    changeJson($, call, planFile(folder), asPlan, (old) => {
      made = addItems(old, call.input, items, parts)
      return 'refusal' in made ? null : made.fields
    }),
  )
  const unwritten = endUnwritten(written)
  if (unwritten !== null) return { ...unwritten, text: ran([unwritten.text, fault]).text }
  if (made !== null && 'refusal' in made) return refuse(made.refusal)
  const added = made?.added ?? []
  return ran([
    added.length === 0 ? planTexts.noItem : planTexts.added(added),
    isMasked ? secretStrings.notKept : null,
    fault,
  ])
}

/**
 * The items with each text the coordinator typed taken through the secret patterns, as the person's own words are. A path
 * is no free text and stays, and so does what a part adds, which is the part's to look at.
 */
async function maskItems(
  $: EngineInterface,
  call: Call,
  items: readonly GivenItem[],
): Promise<{ readonly items: readonly GivenItem[]; readonly isMasked: boolean; readonly fault: string | null }> {
  const seen = { isMasked: false, fault: null as string | null }
  const mask = async (text: string): Promise<string> => {
    const masked = await maskWords($, call, text)
    seen.isMasked ||= masked.isMasked
    seen.fault ??= masked.fault
    return masked.text
  }
  const masked: GivenItem[] = []
  for (const item of items) {
    const requirements: GivenRequirement[] = []
    for (const requirement of item.requirements) {
      const texts: [string, string][] = []
      for (const word of words) {
        const value = requirement[word]
        if (value !== undefined) texts.push([word, await mask(value)])
      }
      requirements.push({ ...requirement, ...Object.fromEntries(texts) })
    }
    const premises: PlannedItem['premises'][number][] = []
    for (const { claim, source } of item.premises)
      premises.push({ claim: await mask(claim), source: await mask(source) })
    masked.push({ ...item, title: await mask(item.title), requirements, premises })
  }
  return { items: masked, ...seen }
}

// The paths

/** A path that opens with a drive or a separator. Git Bash's `/c/...` is one too. */
const isAbsolute = (path: string): boolean => /^(?:[A-Za-z]:)?[\\/]/.test(path)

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

/** The sentence on the first path that lies where no item's path may, or `null`. */
async function findMisplaced($: EngineInterface, folder: string, items: readonly GivenItem[]): Promise<string | null> {
  // Spelled as the given paths are, so that a drive's case, a separator or a link does not decide.
  const [design, specs] = await Promise.all([spellPath($, `${folder}/design`), spellPath($, `${folder}/specs`)])
  for (const [index, { paths }] of items.entries()) {
    for (const [place, path] of paths.entries()) {
      const field = `items[${String(index)}].paths[${String(place)}]`
      if (!isAbsolute(path)) {
        if (leavesFolder(path)) return planTexts.outsideProject(field)
        continue
      }
      // Both folders were spelled, so a path that cannot be, as on a drive that is missing, lies in neither.
      const spelled = await spellPath($, path).catch(() => null)
      if (spelled === null || ![design, specs].some((inside) => spelled.startsWith(`${inside}/`))) {
        return planTexts.elsewhere(field, design, specs)
      }
    }
  }
  return null
}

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
function addItems(old: Plan | null, input: JsonObject, items: readonly GivenItem[], parts: readonly PlanPart[]): Made {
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
  const made = items.map((item, index): PlannedItem => ({
    id: `S${String(first + index)}`,
    title: item.title,
    paths: item.paths,
    requirements: [...new Set(item.requirements.map(({ id }) => id))],
    premises: item.premises,
    ...(item.expectedChangedLines === undefined ? {} : { expectedChangedLines: item.expectedChangedLines }),
    ...Object.fromEntries(parts.flatMap((part) => Object.entries(part.withItem(item as unknown as JsonObject)))),
  }))
  // A part's own list keeps what stands in it. The form of the plan does not know it, so it is read as it stands.
  const kept = (old ?? {}) as unknown as JsonObject
  const lists = parts.flatMap((part) => {
    const more = part.inList(input)
    const before = kept[part.name]
    return more.length === 0 ? [] : [[part.name, [...(isList(before) ? before : []), ...more]] as const]
  })
  const fields: Change<Plan> = {
    ...(old === null ? { format: 1, sessions: [] } : {}),
    requirements: [...standing, ...added],
    items: [...(old?.items ?? []), ...made],
    ...Object.fromEntries(lists),
  }
  return { fields, added: made.map(({ id, title }) => ({ id, title })) }
}
