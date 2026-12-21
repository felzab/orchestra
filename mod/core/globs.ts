// Path globs, as a checklist's `applies` gives them. Claude Code's interface for a mod offers no matcher, and a mod's
// environment has no Node, so this is the program's own, with the three forms such a glob uses: `**` as a whole segment
// stands for any number of segments, none included, and at the end for one or more; `*` for any run of characters within
// a segment, and `?` for one. A glob holding `{` or `[` is no glob of these, and matches nothing. Every other character
// stands for itself. A glob and a path are split into segments alike, `.`, `..` and empty segments taken out, and a glob
// is read from the project's folder also where it opens with `/`, as a `.gitignore` reads one.

/** Whether one of the paths is matched by a glob of the list and by none of its globs behind `!`. */
export function isMatched(globs: readonly string[], paths: readonly string[]): boolean {
  const kept = globs.filter((glob) => !glob.startsWith('!'))
  const left = globs.filter((glob) => glob.startsWith('!')).map((glob) => glob.slice(1))
  return paths
    .map(segmentsOf)
    .some((path) => kept.some((glob) => matches(glob, path)) && !left.some((glob) => matches(glob, path)))
}

/**
 * The segments of a path or a glob, each `.` and each empty one dropped and each `..` taking the one before it with it.
 * An absolute path keeps its empty first segment, so that a glob naming a folder of the project does not match it.
 */
function segmentsOf(path: string): readonly string[] {
  const [first = '', ...rest] = path.replaceAll('\\', '/').split('/')
  const segments: string[] = first === '.' ? [] : [first]
  for (const segment of rest) {
    if (segment === '..' && segments.length > 0 && segments.at(-1) !== '..') segments.pop()
    else if (segment !== '.' && segment !== '') segments.push(segment)
  }
  return segments
}

/** Whether a glob is of the three forms read here. One holding `{` or `[` is not, and matches nothing. */
export const isReadable = (glob: string): boolean => !/[{[]/.test(glob)

function matches(glob: string, path: readonly string[]): boolean {
  if (!isReadable(glob)) return false
  const parts = [...segmentsOf(glob.replace(/^[\\/]+/, ''))]
  // At the end, `**` stands for one segment or more, as `**/*` does.
  if (parts.at(-1) === '**') parts.push('*')
  const isSegmentMatched = (part: string, name: string): boolean =>
    walk(
      Array.from(part),
      Array.from(name),
      (one) => one === '*',
      (one, char) => one === '?' || one === char,
    )
  return walk(parts, path, (part) => part === '**', isSegmentMatched)
}

/**
 * Whether `given` is matched by `pattern`, in which `isAny` marks a part that stands for any run of entries, none
 * included, and any other part stands for one entry that `fits` it. The greedy walk with two pointers: at a mismatch it
 * takes up the last such part again with one entry more, so no split is tried twice and no input can make it hang.
 */
function walk<P, E>(
  pattern: readonly P[],
  given: readonly E[],
  isAny: (part: P) => boolean,
  fits: (part: P, entry: E) => boolean,
): boolean {
  let [at, from, star, resumed] = [0, 0, -1, 0]
  while (from < given.length) {
    const part = pattern[at]
    if (part !== undefined && isAny(part)) [star, resumed, at] = [at, from, at + 1]
    else if (part !== undefined && fits(part, given[from] as E)) [at, from] = [at + 1, from + 1]
    else if (star === -1) return false
    else [at, resumed, from] = [star + 1, resumed + 1, resumed + 1]
  }
  return pattern.slice(at).every(isAny)
}
