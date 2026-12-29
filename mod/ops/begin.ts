// Says what waits in the folder and what a new work has to settle first. It takes nothing over: `open` does.
import type { EngineInterface } from 'claude-code'
import type { Answer, ToolForm } from '../core/types.ts'
import { judgeFolder, wordGitSetUp } from '../io/folder.ts'
import { findFolder } from '../io/scope.ts'
import { readWorks } from '../io/store.ts'
import { workTexts } from '../text/work.ts'
import { offerSetUp } from './setup.ts'

export const beginForm: ToolForm = {
  name: 'begin',
  summary: 'Says what waits in this folder, and what is to be settled before a new work',
  input: {
    type: 'object',
    properties: {
      work: { type: 'string', description: 'The work to go on with, where several wait.' },
      new: { type: 'boolean', description: 'True for a new work.' },
    },
    additionalProperties: false,
  },
}

export interface BeginInput {
  readonly work?: string
  readonly new?: boolean
}

export async function begin($: EngineInterface, { work: name, new: isNew = false }: BeginInput): Promise<Answer> {
  const folder = await findFolder($)
  const { works, unreadable } = await readWorks($)
  const here = works.filter((work) => work.folder === folder)
  const waiting = here.filter((work) => work.endedAt === null && (name === undefined || work.name === name))
  const stages = here.flatMap(({ name: ended, endedAt, nextStage }) =>
    endedAt === null || nextStage === null ? [] : [workTexts.nextStage(ended, nextStage)],
  )
  const stand = isNew ? await judgeFolder($, folder) : null
  const said = [
    await offerSetUp($),
    stand === null || stand.kind === 'ready' ? null : stand.kind === 'needsGit' ? await wordGitSetUp($, folder) : stand.why,
    ...waiting.map((work) => workTexts.waits(work.name, work.workedAt)),
    waiting.length === 0 && !isNew ? workTexts.noneWaits : null,
    ...stages,
    ...here.flatMap((work) => (work.leftToDo === null ? [] : [workTexts.leftToDo(work.name, work.leftToDo)])),
    ...unreadable,
  ]
  const text = said.filter((one) => one !== null).join('\n')
  return { isDone: stand?.kind !== 'refused', text: text === '' ? workTexts.nothingFirst : text }
}
