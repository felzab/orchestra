/** What `land` answers where the coordinator records a change it made and committed itself. */

interface ShownCommit {
  readonly id: string
  readonly subject: string
}

/** Commits, each in a line with its subject, and how many more than `most` there are. */
export const listedCommits = (commits: readonly ShownCommit[], most: number): string =>
  [
    ...commits.slice(0, most).map(({ id, subject }) => `- ${id} ${subject.slice(0, 80)}`),
    ...(commits.length > most ? [`- and ${String(commits.length - most)} more`] : []),
  ].join('\n')
