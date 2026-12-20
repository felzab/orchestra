// Path globs, as a checklist's `applies` gives them. Claude Code's interface for a mod offers no matcher, and a mod's
// environment has no Node, so this is the program's own, with the three forms such a glob uses: `**` as a whole segment
// stands for any number of segments, none included; `*` for any run of characters within a segment, and `?` for one.
// Every other character stands for itself. A path is compared with `/` between its segments, as a glob has it.

/** Whether one of the paths is matched by a glob of the list and by none of its globs behind `!`. */
export function isMatched(globs: readonly string[], paths: readonly string[]): boolean {
  const kept = globs.filter((glob) => !glob.startsWith('!')).map(patternOf)
  const left = globs.filter((glob) => glob.startsWith('!')).map((glob) => patternOf(glob.slice(1)))
  return paths
    .map((path) => path.replaceAll('\\', '/').replace(/^(?:\.\/)+/, ''))
    .some((path) => kept.some((one) => one.test(path)) && !left.some((one) => one.test(path)))
}

function patternOf(glob: string): RegExp {
  const segments = glob.split('/')
  const source = segments.map((segment, index) => {
    const isLast = index === segments.length - 1
    if (segment === '**') return isLast ? '.*' : '(?:[^/]*/)*'
    const own = segment
      .replace(/[.+^${}()|[\]\\]/g, '\\$&')
      .replaceAll('*', '[^/]*')
      .replaceAll('?', '[^/]')
    return isLast ? own : `${own}/`
  })
  return new RegExp(`^${source.join('')}$`, 'u')
}
