// Opens a work: a new one, one that ended and gets a later wish or its next stage, a wish on the way, or one that goes on in
// this conversation. Only the first two set `wishAt`, `from` and the level anew.
import type { EngineInterface } from 'claude-code'
import type { Said } from '../../types/index.d.ts'
import { checkType, numberedName, refuseName } from '../core/names.ts'
import type { Answer, ToolForm } from '../core/types.ts'
import { answersFile, type Level, type Look, type Work } from '../core/work.ts'
import { askCredits } from '../io/credits.ts'
import { excludeCopies } from '../io/exclude-line.ts'
import { judgeFolder } from '../io/folder.ts'
import { ask, commitAt } from '../io/git.ts'
import { setUpGit } from '../io/git-setup.ts'
import { settleLooks } from '../io/looks.ts'
import { writeSaidBefore } from '../io/said.ts'
import { findFolder, readTime } from '../io/scope.ts'
import { readSettings } from '../io/settings.ts'
import { addLines, FileTrouble, findLastWork, readWork, takeWork, workFolder } from '../io/store.ts'
import { readWeek } from '../io/usage.ts'
import { maskWords } from '../io/words.ts'
import { checkTexts } from '../text/check.ts'
import { workTexts } from '../text/work.ts'

export const openForm: ToolForm = {
  name: 'open',
  summary: 'Opens a work, goes on with one, or takes a further wish into it',
  input: {
    type: 'object',
    properties: {
      work: {
        type: 'string',
        minLength: 1,
        description: 'One to three words in lower-case letters and digits, joined by hyphens.',
      },
      kind: {
        enum: ['build', 'question'],
        description: 'A review or an answer, which changes nothing, is `question`. Without it, `build`.',
      },
      way: {
        enum: ['simple', 'thorough'],
        description: 'The level it is checked at. Without it, the one the person set, or else simple.',
      },
      unchecked: {
        type: 'boolean',
        description: 'True where only a few words or a single thing of the look change, so that nobody checks this wish.',
      },
      wish: { type: 'boolean', description: 'True where they want something new in a work that is open.' },
      agreed: {
        type: 'string',
        minLength: 1,
        description: 'What they said yes to and did not write themselves, such as a plan, whole.',
      },
      notSynced: { type: 'boolean', description: 'True once they said that no service syncs this folder.' },
    },
    required: ['work'],
    additionalProperties: false,
  },
}

export interface OpenInput {
  readonly work: string
  readonly kind?: Work['kind']
  readonly way?: 'simple' | 'thorough'
  readonly unchecked?: boolean
  readonly wish?: boolean
  readonly agreed?: string
  readonly notSynced?: boolean
}

const refuse = (text: string): Answer => ({ isDone: false, text })

export async function open($: EngineInterface, input: OpenInput): Promise<Answer> {
  const misnamed = refuseName(input.work)
  if (misnamed !== null) return refuse(misnamed)
  const folder = await findFolder($)
  const { name, old } = await findMeant($, input.work, folder)
  const kind = input.kind ?? old?.kind ?? 'build'
  const said: (string | null)[] = []
  if (kind === 'build') {
    const stand = await judgeFolder($, folder, input.notSynced)
    if (stand.kind === 'refused' || stand.kind === 'unsettled') return refuse(stand.why)
    if (stand.kind === 'needsGit') {
      const made = await setUpGit($, folder)
      if (!made.isDone) return refuse(made.why)
      said.push(...made.said)
    }
  }
  await excludeCopies($, folder)

  const now = await readTime($)
  const head = await commitAt($, folder, 'HEAD')
  const { values } = await readSettings($, folder, old)
  const level: Level =
    input.unchecked === true && input.way !== 'thorough' && values.thoroughness !== 'thorough'
      ? 'unchecked'
      : (input.way ?? (values.thoroughness === 'thorough' ? 'thorough' : 'simple'))
  const stoodOn = (await ask($, folder, ['branch', '--show-current']))?.trim() ?? ''
  const week = await readWeek($)
  // The end of a work ends no absence.
  const awaySince = (await findLastWork($))?.awaySince ?? null
  if (old !== null) await settleLooks($, old)
  const work = await takeWork($, name, (was) => {
    const taken = { kind, workedAt: now, stoppedAt: null }
    if (was?.endedAt === null) return { ...was, ...taken, ...(input.wish === true ? takeWish(was, level, now) : {}) }
    const wish = {
      ...taken,
      level,
      wishAt: now,
      from: head,
      awaySince,
      endedAt: null,
      isGivenUp: false,
      nextStage: null,
      leftToDo: null,
    }
    if (was !== null) return { ...was, ...wish }
    return {
      ...wish,
      format: 2,
      name,
      folder,
      conversations: [],
      title: null,
      beganAt: now,
      stoodOn: stoodOn === '' ? null : stoodOn,
      checks: [],
      gateAt: null,
      gateSeconds: null,
      settings: {},
      mayUseCredits: false,
      told: [],
      weekAt: week.kind === 'read' ? week.percent : null,
    }
  })
  await writeSaidBefore($, name)
  const path = answersFile(await workFolder($, name))
  if (input.agreed !== undefined) {
    const line: Said = { at: now, by: 'agreed', key: null, question: null, words: (await maskWords($, input.agreed)).text }
    await addLines($, path, [line])
  }
  const isNew = old?.endedAt !== null
  said.push(
    isNew ? workTexts.opened(name, work.level) : input.wish === true ? workTexts.wishTaken(name) : workTexts.goesOn(name),
    workTexts.answers(path),
    await askCredits($, work),
    kind === 'question' || work.level !== 'unchecked'
      ? checkTexts.makeCall(callOf(work, path, values.agentModel, head !== null))
      : null,
  )
  return { isDone: true, text: said.filter((one) => one !== null).join('\n') }
}

/**
 * What a wish on the way changes. The state before stays until somebody has looked at all of it, and is then that look's commit.
 * What still has to be looked at keeps its level, also where the wish alone would need less.
 */
function takeWish(work: Work, level: Level, now: string): Partial<Work> {
  const seen = lastLook(work)
  const isLower = levels.indexOf(level) < levels.indexOf(work.level)
  return { wishAt: now, from: seen?.commit ?? work.from, level: seen === null && isLower ? work.level : level }
}

const levels: readonly Level[] = ['unchecked', 'simple', 'thorough']

/** The last answered look at all of the work since its last wish, or `null`. */
const lastLook = ({ checks, wishAt }: Work): Look | null =>
  checks
    .flatMap(({ errand, looks }) => (errand === 'all' ? looks : []))
    .filter(({ askedAt, answeredAt }) => answeredAt !== null && askedAt >= wishAt)
    .toSorted((one, other) => one.askedAt.localeCompare(other.askedAt))
    .at(-1) ?? null

/** The work that a name means here, or the first free name for a new one: another folder may have a work of the same name. */
async function findMeant(
  $: EngineInterface,
  wanted: string,
  folder: string,
): Promise<{ readonly name: string; readonly old: Work | null }> {
  for (let number = 1; ; number += 1) {
    const name = numberedName(wanted, number)
    const read = await readWork($, name)
    if (read.kind === 'unreadable') throw new FileTrouble(read.why)
    if (read.kind === 'missing') return { name, old: null }
    if (read.value.folder === folder) return { name, old: read.value }
  }
}

/** The `Agent` call that sends somebody to check. Its definition names the model and the effort, and the person's setting comes first. */
function callOf({ from }: Work, answers: string, model: string, hasGit: boolean): string {
  const call = {
    subagent_type: checkType,
    description: checkTexts.description,
    prompt: checkTexts.prompt(answers, from),
    ...(hasGit ? { isolation: 'worktree' } : {}),
    ...(model === 'opus' ? {} : { model }),
  }
  return JSON.stringify(call, null, 2)
}
