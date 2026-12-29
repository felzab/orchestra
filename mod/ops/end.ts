// Ends a work: what keeps it open, the recorded end, the copies of its checks, and the facts for the closing message.
import type { EngineInterface } from 'claude-code'
import { dueOf } from '../core/check.ts'
import { checkType } from '../core/names.ts'
import type { Answer, ToolForm } from '../core/types.ts'
import { hasEnded } from '../io/agents.ts'
import { commitAt, looseFiles } from '../io/git.ts'
import { settleLooks } from '../io/looks.ts'
import { removeCopies } from '../io/remove-tree.ts'
import { readTime } from '../io/scope.ts'
import { changeWork, findOwnWork } from '../io/store.ts'
import { maskWords } from '../io/words.ts'
import { checkTexts } from '../text/check.ts'
import { endTexts } from '../text/end.ts'
import { whyUngated } from './gate.ts'

export const endForm: ToolForm = {
  name: 'end',
  summary: 'Ends the work, once it is checked, and says what the closing message has to name',
  input: {
    type: 'object',
    properties: {
      endsWork: {
        type: 'string',
        minLength: 1,
        description: "The person's words that the work ends here, though something of it is not done or not checked.",
      },
      nextStage: { type: 'string', minLength: 1, description: 'What the next stage builds, in a sentence.' },
      leftToDo: { type: 'string', minLength: 1, description: 'What the person still has to do, in a sentence.' },
    },
    additionalProperties: false,
  },
}

export interface EndInput {
  readonly endsWork?: string
  readonly nextStage?: string
  readonly leftToDo?: string
}

const refuse = (text: string): Answer => ({ isDone: false, text })

export async function end($: EngineInterface, { endsWork, nextStage, leftToDo }: EndInput): Promise<Answer> {
  const held = await findOwnWork($)
  if (held === null) return refuse(endTexts.noWork)
  const work = await settleLooks($, held)
  const isGivenUp = endsWork !== undefined
  const isChecking = (await $.agent.list()).some(({ type, status }) => type === checkType && !hasEnded(status))
  if (isChecking) return refuse(endTexts.stillChecking)
  if (!isGivenUp && work.kind === 'build') {
    const due = dueOf(work)
    const bar = due === null ? await whyUngated($, work, await commitAt($, work.folder, 'HEAD')) : checkTexts.due[due]
    if (bar !== null) return refuse(bar)
  }

  const endedAt = await readTime($)
  const kept = async (words: string | undefined): Promise<string | null> =>
    words === undefined ? null : (await maskWords($, words)).text
  const fields = { endedAt, isGivenUp, nextStage: await kept(nextStage), leftToDo: await kept(leftToDo) }
  if ((await changeWork($, work.name, () => fields)) === null) return refuse(endTexts.takenOver)

  const checks = work.checks.filter(
    ({ errand, looks }) => errand !== 'made' && looks.some((look) => look.answeredAt !== null && look.askedAt >= work.wishAt),
  )
  const last = checks
    .flatMap(({ looks }) => looks)
    .filter(({ answeredAt }) => answeredAt !== null)
    .at(-1)
  const loose = await looseFiles($, work.folder)
  const said = [
    endTexts.ended(work.name),
    checks.length === 0 ? endTexts.notChecked : endTexts.checked(checks.length, last?.commit ?? null),
    loose.length === 0 ? null : endTexts.loose(loose),
    ...(await removeCopies($, work)),
    nextStage === undefined ? null : endTexts.stage(work.name),
  ]
  return { isDone: true, text: said.filter((one) => one !== null).join('\n') }
}
