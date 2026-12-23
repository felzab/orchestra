// Files one entry at the moment a thing happens, as a line of the work's log. `end` makes the page for the next session
// from these entries, and the handback names what was done unasked and by hand.
import type { EngineInterface } from 'claude-code'
import { findOpenSession } from '../core/holder.ts'
import { jobs } from '../core/jobs.ts'
import { standingNotes } from '../core/noted.ts'
import { logFolder, workFile, workFolder } from '../core/paths.ts'
import { asLogLine, asWork, isOfKind, type LogFields } from '../core/records.ts'
import type { Call, JsonObject, Operation, Outcome } from '../core/types.ts'
import { look } from '../io/holder.ts'
import { logLine } from '../io/log.ts'
import { readJson, readLines } from '../io/store.ts'
import { endUnwritten, nameFile, ran, step } from '../io/work.ts'
import { maskValue } from '../io/words.ts'
import { type DetailField, noteSteps, noteTexts } from '../text/note.ts'
import { secretStrings } from '../text/secrets.ts'
import { noteByHand } from '../text/work.ts'
import { lessonsOf } from './brief-lessons.ts'
import { line as oneLine } from './plan.ts'

type NoteKind = LogFields<'noted'>['note']

/** What an entry of each kind holds beside its text, all of it and nothing else. */
const detailsOf: Readonly<Record<NoteKind, readonly DetailField[]>> = {
  'most-important': [],
  mishap: ['mechanism', 'cost', 'rule'],
  rejected: ['reason', 'reopenedBy'],
  'by-hand': [],
  unasked: [],
  savings: ['fate'],
}
export const detailFields: readonly DetailField[] = Object.values(detailsOf).flat()

type Given = Pick<LogFields<'noted'>, 'text' | 'job' | 'replaces'> & { readonly kind: NoteKind } & {
  readonly [K in DetailField]?: string
}

export function note($: EngineInterface): Operation {
  return {
    name: 'note',
    summary: 'Files one entry for the note of the session, at the moment a thing happens',
    input: {
      type: 'object',
      properties: {
        kind: { enum: Object.keys(detailsOf), description: noteTexts.kind },
        text: { ...oneLine, description: noteTexts.text },
        ...Object.fromEntries(
          detailFields.map((field) => [field, { ...oneLine, description: noteTexts.details[field] }]),
        ),
        job: { enum: jobs, description: noteTexts.job },
        replaces: { type: 'integer', minimum: 1, description: noteTexts.replaces },
      },
      required: ['kind', 'text'],
      additionalProperties: false,
    },
    findMisfit: findWrongDetails,
    callers: ['coordinator'],
    changes: 'the work',
    handler: (call) => runNote($, call),
    byHand: [
      `Write no key, password or other secret into byhand.md, and put "${secretStrings.removed}" in its place.`,
      'Give the entry its kind and its text, for a mishap also how it came about, what it cost and the rule it leaves, and for a rejected way why and what would reopen it, all in the line below.',
      noteByHand,
    ],
  }
}

/** Each detail the kind lacks and each it does not take, or `null`. A mishap may name its job. */
function findWrongDetails(input: JsonObject): string | null {
  const kind = input.kind as NoteKind
  const wrong = detailFields.flatMap((field) => {
    const isNeeded = detailsOf[kind].includes(field)
    if (isNeeded === (input[field] !== undefined)) return []
    return [isNeeded ? noteTexts.missing(kind, field) : noteTexts.foreign(kind, field)]
  })
  if (input.job !== undefined && kind !== 'mishap') wrong.push(noteTexts.foreign(kind, 'job'))
  return wrong.length === 0 ? null : wrong.join('; ')
}

const failed = (text: string): Outcome => ({ kind: 'failed', text })

async function runNote($: EngineInterface, call: Call): Promise<Outcome> {
  const standing = await look($, call)
  if (standing.kind !== 'holds') return failed(noteTexts.noSession)
  const { work } = standing.held
  const folder = workFolder(call.place.roots, work)
  const record = await readJson($, workFile(folder), asWork)
  if (record.kind === 'unreadable') return failed(nameFile(record.file))
  const session = record.kind === 'found' ? findOpenSession(record.value) : null
  if (session === null) return failed(noteTexts.noSession)

  const { value, fields, fault } = await step(noteSteps.maskTexts, () => maskValue($, call, call.input, ''))
  const { kind, replaces, ...rest } = value as unknown as Given
  // The coordinator may write the entry down by hand where it is not filed, so it hears of a secret all the same.
  const told = [fields.length === 0 ? null : `${secretStrings.notKept} ${noteTexts.maskedIn(fields)}`, fault]
  const answer = (kind: 'ran' | 'failed', text: string): Outcome => ({ kind, text: ran([text, ...told]).text })

  // Claude Code runs two calls of one message one after the other, so the number read here is still the next one below.
  const { items, unreadable } = await step(noteSteps.readEntries, () => readLines($, logFolder(folder), asLogLine))
  // Such a line may hold the highest number.
  const [shut] = unreadable
  if (shut !== undefined) return answer('failed', nameFile(shut))
  const open = standingNotes(items, session.name).map(({ number }) => number)
  if (replaces !== undefined && !open.includes(replaces)) {
    return answer('failed', noteTexts.notStanding(replaces, open))
  }
  const number = Math.max(0, ...items.map((one) => (isOfKind(one, 'noted') ? one.number : 0))) + 1
  const entry = { number, note: kind, ...rest, ...(replaces === undefined ? {} : { replaces }) }
  const logged = await step(noteSteps.writeEntry, () => logLine($, call, 'noted', entry, work))
  // It is `null` where this conversation holds no work any more.
  const unwritten = endUnwritten(logged ?? { kind: 'stopped' })
  if (unwritten !== null) return answer('failed', unwritten.text)
  const said = noteTexts.noted(number, replaces)
  if (rest.job === undefined) return answer('ran', said)
  const line = { at: '', kind: 'noted', session: session.name, conversation: '', ...entry }
  const { standing: rules, gone } = lessonsOf([...items, line], session.name, rest.job)
  return answer('ran', `${said} ${noteTexts.rulesFor(rest.job, rules, gone?.number ?? null)}`)
}
