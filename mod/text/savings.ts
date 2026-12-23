// What the coordinator reads of a session that takes more than it needs, and what a reader of its plan for savings gets.
import { listed } from './stop.ts'

const times = (ratio: number, what: string): string => `${ratio.toFixed(1)} times the ${what}`

/** Each names what was seen, in which job or parts, and the one step to take. */
export const wasteTexts = {
  /** Each ratio is `null` where it is no sign. */
  dear: (job: string, { minutes, use }: { readonly minutes: number | null; readonly use: number | null }, calls: number): string => {
    const taken = [minutes === null ? [] : times(minutes, 'minutes'), use === null ? [] : times(use, 'usage')].flat()
    return (
      `An agent with the job ${job} takes ${listed(taken)} that one took in the session before, and ` +
      `${String(calls)} more are still to go out. Look for the cause in their reports and change the orders still to come, ` +
      'without taking away a check, a review or a reading.'
    )
  },
  grown: (before: number, now: number, items: readonly string[]): string =>
    `The plan has grown from ${String(before)} parts to ${String(now)}, and ${listed(items)} ` +
    `${items.length === 1 ? 'rests' : 'rest'} on derived requirements alone. Decide for each whether it repairs something, is ` +
    'needed, or is for the person to decide, and ask them about those of the last kind.',
}

const count = (number: number, one: string, more: string): string => `${String(number)} ${number === 1 ? one : more}`

/** What the coordinator reads. */
export const savingsTexts = {
  due:
    "The plan is due to be read for savings. Call plan-show, which writes the reader's order, and make the call it gives beside " +
    'the agents that go out now.',
  /** The `Agent` call follows it. */
  goesOut:
    'The plan is due to be read for savings by somebody fresh. Make the call below beside the agents that go out now, which do ' +
    'not wait for the report.',
  waits: (name: string, path: string): string =>
    `The reader of the plan for savings has not gone out yet: ${name}, whose order stands in ${path}.`,
  /** For the coordinator below `thorough`, where the person typed the command. `checklist` is the path of `estimate`. */
  lookYourself: (checklist: string): string =>
    `The person typed \`/orchestra:estimate\`, and at this level no agent goes out for it: go through ${checklist} once yourself ` +
    'with the plan, and handle each change it brings by its class.',
  /** `ids` are the entries of the ledger that hold the proposals. */
  unanswered: (ids: readonly string[]): string =>
    `${listed(ids)} ${ids.length === 1 ? 'proposes a saving' : 'propose savings'} that nobody has answered. Apply or refuse ` +
    'each and close it with settle, whose evidence tells the next reader what became of it, or put it to the person.',
}

/** The order of the reader. A part, a requirement and an entry each stand on one line. */
export const savingsOrder = {
  /** The title of the order's item, which stands in no plan. */
  title: 'The plan, read for what it could save',
  openParts: 'The open parts of the plan',
  /** `plan` is the file of the plan. */
  asOf: (plan: string): string =>
    `As they stood when this order was written. \`${plan}\` holds the plan as it stands now, and counts where the two differ.`,
  part: (id: string, title: string): string => `### ${id} · ${title}`,
  writes: (paths: readonly string[]): string =>
    paths.length === 0 ? '- Writes no file' : `- Writes ${paths.map((path) => `\`${path}\``).join(', ')}`,
  waits: (id: string, shared: readonly string[]): string =>
    shared.length === 0
      ? `- Waits for ${id}, with no shared file`
      : `- Waits for ${id}, and both write ${shared.map((path) => `\`${path}\``).join(', ')}`,
  requirement: (line: string): string => `- ${line}`,
  merged: 'Merged already',
  forecast: 'The forecast',
  /** `minutes` is `null` where none was measured. */
  ahead: (toCome: number, minutes: number | null): string =>
    `${count(toCome, 'agent is', 'agents are')} still to go out. ` +
    (minutes === null
      ? 'Nobody has measured yet how long one takes.'
      : `With those at work they take ${count(minutes, 'minute', 'minutes')}, where each goes out as soon as what it waits for is ` +
        'done. Repairs, the time between two agents and any job without minutes below are not in it.'),
  /** What is `null` was not measured. `usage` is the ratio to the session before. */
  job: (
    job: string,
    toCome: number,
    minutes: number | null,
    forEach: { readonly minutes: number | null; readonly before: number | null; readonly usage: number | null },
  ): string => {
    const { minutes: now, before, usage } = forEach
    const against = [
      ...(before === null ? [] : [`${count(before, 'minute', 'minutes')} in the session before`]),
      ...(usage === null ? [] : [`${usage.toFixed(1)} times its usage`]),
    ]
    return (
      `- ${job}: ${String(toCome)} to come${minutes === null ? '' : `, ${count(minutes, 'minute', 'minutes')} each`}.` +
      (now === null
        ? ''
        : ` For each merged part ${count(now, 'minute', 'minutes')}${against.length === 0 ? '' : `, against ${listed(against)}`}.`)
    )
  },
  /** `ids` are the requirements whose proof is `driven`. */
  driven: (ids: readonly string[]): string =>
    `${count(ids.length, 'requirement has', 'requirements have')} the proof \`driven\`, a run of the finished thing, and the forecast ` +
    `counts no agent of its own for ${ids.length === 1 ? 'it' : 'any of them'}: ${listed(ids)}. Where in the plan does each such run have its place, ` +
    'and what waits for it?',
  earlier: 'What was proposed before',
  /** A proposal, or an entry of `note` on one, with what became of it. */
  fate: (text: string, fate: string): string => `- ${text} · ${fate}`,
  closed: (how: string, evidence: string): string => `closed as ${how}: ${evidence}`,
  asked: 'asked, and the person has not answered yet',
  unanswered: 'not answered yet',
}

/** The names of the steps, as the answer gives them where one breaks. */
export const savingsSteps = {
  readPlan: 'read the plan for its reader',
  writeOrder: "write the order of the plan's reader",
  noteTyped: 'have the plan read for savings',
}
