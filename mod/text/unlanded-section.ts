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
    const when = age === null ? '' : ago(age)
    const changes = 'holds changes that are in no Git commit yet'
    const what =
      commit === null
        ? `${when && `, last at work ${when}`}: it ${changes}`
        : `: its last Git commit is ${commit.slice(0, 7)}${when && `, made ${when}`}` +
          (isUncommitted ? `, and it also ${changes}` : '')
    return `- ${asOneLine(agent)}${what} (${tree ?? `on the Git branch ${branch ?? ''}`})`
  },
  held:
    'Orchestra deletes no old working files and no Git branches of discarded work for now: your settings file ' +
    'my-settings.json is damaged, or its value for keepWorkingFilesDays is not allowed, so orchestra does not know how ' +
    'long you want them kept. "Health" below says what to mend. After that, what is old enough goes by itself.',
}
