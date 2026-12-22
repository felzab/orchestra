// What `status` says of the work of agents that is neither merged nor discarded, and of a deletion that waits.
import { asOneLine } from '../core/order.ts'

const ago = (minutes: number): string => {
  const hours = Math.floor(minutes / 60)
  if (hours === 0) return 'less than an hour ago'
  const [count, unit] = hours < 24 ? [hours, 'hour'] : [Math.floor(hours / 24), 'day']
  return `${String(count)} ${unit}${count === 1 ? '' : 's'} ago`
}

export interface Left {
  readonly agent: string
  readonly tree: string | null
  readonly branch: string | null
  readonly commit: string | null
  /** The minutes since that commit or the agent's last event, `null` where no time is known. */
  readonly age: number | null
  readonly isUncommitted: boolean
}

export const unlandedTexts = {
  heading: (work: string): string =>
    `Work of agents of "${work}" that is neither merged nor discarded. It stays until you tell Claude which of the two to do:`,
  line: ({ agent, tree, branch, commit, age, isUncommitted }: Left): string => {
    const what = [
      ...(commit === null ? [] : [`its last Git commit is ${commit.slice(0, 7)}`]),
      ...(isUncommitted ? ['it holds changes that are in no Git commit yet'] : []),
    ]
    return (
      `- ${asOneLine(agent)}${age === null ? '' : `, last at work ${ago(age)}`}: ${what.join(', and ')} ` +
      `(${tree ?? `on the Git branch ${branch ?? ''}`})`
    )
  },
  held:
    'Orchestra deletes no old working files and no discarded Git branches for now, since a file that may say how long to ' +
    'keep them cannot be read, or its value for keepWorkingFilesDays does not count. The part "Health" names that file. ' +
    'Once it is mended, what is old enough goes by itself.',
}
