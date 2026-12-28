// The stages of a large work, each of which the end of the one before it names.
import type { Session, Work } from './records.ts'

/** Whether this session builds a stage that the end of the one before it named. Any other later session builds a wish. */
export const isNextStage = ({ sessions }: Pick<Work, 'sessions'>, { name }: Pick<Session, 'name'>): boolean =>
  sessions[sessions.findIndex((one) => one.name === name) - 1]?.nextStage !== undefined

/** A stage that is still to be built, of the work of this name, whose `last` session named it as it ended. */
interface NextStage {
  readonly name: string
  readonly last: Session
  readonly stage: string
}

/** The stages still to be built of those among these works that belong to the folder and have ended. */
export const stagesOf = (works: readonly Work[], workspace: string): readonly NextStage[] =>
  works.flatMap((work) => {
    const last = work.sessions.at(-1)
    const isMeant = work.workspace === workspace && work.end !== null
    return isMeant && last?.nextStage !== undefined ? [{ name: work.name, last, stage: last.nextStage }] : []
  })
