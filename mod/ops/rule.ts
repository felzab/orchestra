// Records what the person decided in the chat, gives a ruling another reach, or takes something back on their word. No
// line of the record is changed: each of the three adds one, and the words are recorded before anything else is done.
import type { EngineInterface } from 'claude-code'
import { configSchema, isEntry } from '../core/config.ts'
import { policiesFolder, rulingsFile, workFile, workFolder } from '../core/paths.ts'
import { asPolicy, asRuling, asWork, type Ruling } from '../core/records.ts'
import { standingRulings } from '../core/sources.ts'
import type { Call, JsonObject, Operation, Outcome, Schema } from '../core/types.ts'
import { isSame, readSettings } from '../io/config.ts'
import { askCredits } from '../io/extra-usage.ts'
import { look } from '../io/holder.ts'
import { type NewRuling, recordRulings } from '../io/rulings.ts'
import { readEntries, readJson, readLines, removeFile } from '../io/store.ts'
import { endUnreadable, endUnwritten, ran, refuse, step } from '../io/work.ts'
import { maskWords } from '../io/words.ts'
import { shownAs } from '../text/command-approval.ts'
import { configFileTexts } from '../text/config-file.ts'
import { ruleByHand, ruleSteps, ruleTexts } from '../text/rule.ts'
import { secretStrings } from '../text/secrets.ts'
import { statusTexts } from '../text/status.ts'
import { workTexts } from '../text/work.ts'

/** The fields of a call, of which `findMisfit` lets three sets through. */
interface Given {
  readonly words?: string
  readonly reach?: Ruling['reach']
  readonly number?: number
  readonly sets?: JsonObject
  readonly withdraw?: number | string
}

const text: Schema = { type: 'string', minLength: 1 }
const ordinal: Schema = { type: 'integer', minimum: 1 }

export function rule($: EngineInterface): Operation {
  return {
    name: 'rule',
    summary: 'Records what the person decided, in their words, or takes it back',
    input: {
      type: 'object',
      properties: {
        words: { ...text, description: ruleTexts.words },
        reach: { enum: ['question', 'session', 'work'], description: ruleTexts.reach },
        sets: {
          type: 'object',
          properties: configSchema.properties,
          additionalProperties: false,
          description: ruleTexts.sets,
        },
        number: { ...ordinal, description: ruleTexts.number },
        withdraw: { anyOf: [ordinal, text], description: ruleTexts.withdraw },
      },
      additionalProperties: false,
    },
    findMisfit: (input) => findWrong(input),
    callers: ['coordinator'],
    changes: 'the work',
    handler: (call) => runRule($, call),
    byHand: ruleByHand,
  }
}

function findWrong({ words, reach, number, sets, withdraw }: Given): string | null {
  const isAlone = (...others: readonly unknown[]): boolean => others.every((other) => other === undefined)
  if (withdraw !== undefined) {
    return words !== undefined && isAlone(reach, number, sets) ? null : ruleTexts.toWithdraw
  }
  if (number !== undefined) return reach !== undefined && isAlone(words, sets) ? null : ruleTexts.toWiden
  if (sets !== undefined && !canSet(reach)) return ruleTexts.fromNowOn(Object.keys(sets))
  return words !== undefined && reach !== undefined ? null : ruleTexts.toRecord
}

/** By `settingOf` a value with another reach is never in force. */
const canSet = (reach: Ruling['reach'] | undefined): boolean => reach === 'session' || reach === 'work'

const inChat: Omit<NewRuling, 'answer' | 'reach'> = {
  question: null,
  options: [],
  recommended: null,
  source: 'chat',
  withdraws: null,
  sets: null,
  note: null,
  replaces: null,
}

async function runRule($: EngineInterface, call: Call): Promise<Outcome> {
  // The dispatch has taken the folder, unless no work stands there.
  const standing = await look($, call)
  if (standing.kind !== 'holds') return { kind: 'failed', text: statusTexts.noWork }
  const name = standing.held.work
  const folder = workFolder(call.place.roots, name)
  const work = await readJson($, workFile(folder), asWork)
  if (work.kind === 'unreadable') return endUnreadable(work.file)
  if (work.kind === 'missing') return refuse(workTexts.noWork(name))
  if (work.value.end !== null) return refuse(workTexts.workEnded(name))

  const { words = '', reach = 'question', number, sets = null, withdraw } = call.input as Given
  if (typeof withdraw === 'string') return withdrawYes($, call, words, withdraw)
  const known = number ?? withdraw
  if (known === undefined) {
    const isLimit = sets?.usageStopPercent === 100
    const done = await record($, call, { ...inChat, answer: words, reach, sets }, sets)
    if ('kind' in done) return done
    const credits = isLimit ? await step(ruleSteps.askCredits, () => askCredits($, call)) : null
    return ran([ruleTexts.taken(done.number, reach), credits, ...done.said])
  }

  const { items, unreadable } = await readLines($, rulingsFile(folder), asRuling)
  const earlier = standingRulings(items).find(({ numbers }) => numbers.includes(known))?.ruling
  if (earlier === undefined) return unreadable[0] ? endUnreadable(unreadable[0]) : refuse(ruleTexts.notStanding(known))
  // The number of the line that counts now and not the one given, since a line both widened before ends with it.
  if (withdraw !== undefined) {
    const taken: NewRuling = { ...inChat, answer: words, reach: 'question', withdraws: earlier.number }
    const done = await record($, call, taken, earlier.sets)
    return 'kind' in done ? done : ran([ruleTexts.withdrawn(done.number, earlier.number), ...done.said])
  }
  if (earlier.sets !== null && !canSet(reach)) return refuse(`${ruleTexts.fromNowOn(Object.keys(earlier.sets))}.`)
  const done = await record($, call, { ...earlier, reach, replaces: earlier.number }, earlier.sets)
  return 'kind' in done ? done : ran([ruleTexts.taken(done.number, reach), ...done.said])
}

interface Done {
  readonly number: number
  /** What stands behind the sentence on the ruling. */
  readonly said: readonly (string | null)[]
}

/** Records one ruling, and says of each setting in `touched` which value is in force now. */
async function record(
  $: EngineInterface,
  call: Call,
  ruling: NewRuling,
  touched: JsonObject | null,
): Promise<Done | Outcome> {
  const names = Object.keys(touched ?? {}).filter(isEntry)
  const before = names.length === 0 ? null : await readSettings($, call)
  const recorded = await step(ruleSteps.record, () => recordRulings($, call, [ruling]))
  if (recorded?.kind !== 'recorded') return endUnwritten(recorded) ?? { kind: 'failed', text: statusTexts.noWork }
  const said = [recorded.masked.length > 0 ? secretStrings.notKept : null, recorded.fault]
  if (before !== null) {
    const after = await readSettings($, call)
    for (const name of names) {
      const [old, now] = [before.inForce[name], after.inForce[name]]
      const line = configFileTexts.changed(name, old, now)
      said.push(line)
      // As with `config`: the person sees each change the model makes, which need not tell of it.
      if (call.caller === 'coordinator' && !(isSame(old.value, now.value) && old.source === now.source))
        $.ui.log(configFileTexts.byClaude(line))
    }
    const { thoroughness: level = null } = ruling.sets ?? {}
    if (typeof level === 'string' && level !== 'auto') said.push(ruleTexts.levelToo(level))
  }
  return { number: recorded.numbers[0] ?? 0, said }
}

/** Takes back the yes to a command: its files go, so that `mayRun` finds none and asks. */
async function withdrawYes($: EngineInterface, call: Call, words: string, command: string): Promise<Outcome> {
  const folder = policiesFolder(call.place.roots)
  const { items } = await readEntries($, folder, asPolicy)
  // As the entry holds it.
  const { text: shown } = await maskWords($, call, shownAs(command))
  const yeses = items.filter(({ value }) => value.workspace === call.place.workspace && value.question === shown)
  if (yeses.length === 0) return refuse(ruleTexts.noYes(shown))
  // The question it answers anew is the command, by which the record says what was taken back.
  const done = await record($, call, { ...inChat, question: shown, answer: words, reach: 'question' }, null)
  if ('kind' in done) return done
  for (const { id } of yeses) {
    const fault = endUnwritten(await removeFile($, call, `${folder}/${id}.json`))
    if (fault !== null) {
      const said = [ruleTexts.yesStands(done.number, shown), fault.text, ...done.said]
      return { ...fault, text: ran(said).text }
    }
  }
  return ran([ruleTexts.yesWithdrawn(done.number, shown), ...done.said])
}
