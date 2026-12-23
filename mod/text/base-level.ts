// What `begin` and `open` say of the branch sessions begin at, beside the remote's branch of the same name.
import { workTexts } from './work.ts'

/** The base and the remote's branch it is held against. */
export interface Pair {
  readonly name: string
  readonly remote: string
}

/** How far the two are apart, in commits: those the base lacks, and those it has of its own. */
export interface Level extends Pair {
  readonly behind: number
  readonly own: number
}

export type Raised =
  | ({ readonly kind: 'raised'; readonly said: readonly string[] } & Level)
  /** Only a merge would join the two. */
  | ({ readonly kind: 'apart' } & Level)
  /** `isOnIt` says whether it is checked out here. */
  | ({ readonly kind: 'refused'; readonly reason: string; readonly isOnIt: boolean } & Level)

const commits = (count: number): string => (count === 1 ? '1 commit' : `${String(count)} commits`)

const thereOf = ({ name, remote }: Pair): string => `${remote}/${name}`

export const isBehind = (level: Level): string =>
  `The Git branch ${level.name} on this computer is ${commits(level.behind)} behind ${thereOf(level)}`

export const isApart = (level: Level): string =>
  `The Git branch ${level.name} on this computer lacks ${commits(level.behind)} that ${level.behind === 1 ? 'is' : 'are'} ` +
  `on the server (${thereOf(level)}), and has ${commits(level.own)} that the server lacks. Git can only join them by a ` +
  'merge, so nothing was changed. A session that begins now does not have ' +
  (level.behind === 1 ? 'that commit.' : `those ${commits(level.behind)}.`)

export function describeRaised(raised: Raised): string {
  switch (raised.kind) {
    case 'raised':
      return [
        `The Git branch ${raised.name} on this computer was ${commits(raised.behind)} behind ${thereOf(raised)}, and was ` +
          'brought up to it.',
        ...raised.said,
      ].join('\n\n')
    case 'apart':
      return isApart(raised)
    case 'refused':
      return (
        `${isBehind(raised)}, and could not be brought up to it. ${raised.reason}` +
        (raised.isOnIt ? '' : `\n\nThe session begins at ${thereOf(raised)} all the same.`)
      )
  }
}

export const notFetched = ({ name, remote, words }: Pair & { readonly words: string | null }): string =>
  `The newest state of the Git branch ${name} could not be fetched from the server (${remote}), so work may be missing ` +
  `here. ${words === null ? 'It did not answer within a minute.' : `Git said:\n${workTexts.quote(words)}`}`
