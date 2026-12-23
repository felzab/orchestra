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
  | ({ readonly kind: 'refused'; readonly reason: string } & Level)

const commits = (count: number): string => (count === 1 ? '1 commit' : `${String(count)} commits`)

export const thereOf = ({ name, remote }: Pair): string => `${remote}/${name}`

export const isBehind = (level: Level): string =>
  `The Git branch ${level.name} on this computer is ${commits(level.behind)} behind ${thereOf(level)}`

export const isApart = (level: Level): string =>
  `${isBehind(level)} and has ${commits(level.own)} that ${thereOf(level)} lacks. Only a merge would join the two, so it ` +
  'stays as it was.'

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
      return `${isBehind(raised)}, and could not be brought up to it. ${raised.reason}`
  }
}

export const notFetched = ({ name, remote, words }: Pair & { readonly words: string | null }): string =>
  `The newest state of the Git branch ${name} could not be fetched from the server (${remote}), so work may be missing ` +
  `here. ${words === null ? 'It did not answer within a minute.' : `Git said:\n${workTexts.quote(words)}`}`
