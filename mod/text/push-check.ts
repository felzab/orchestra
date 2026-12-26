// What the person is asked and Claude reads where a call would publish a key, or may not publish yet.
import type { Hit, Place } from '../core/push-log.ts'
import type { Post } from '../core/pushed.ts'

const things: Readonly<Record<Post['thing'], string>> = {
  pr: 'pull request',
  issue: 'issue',
  release: 'release',
  gist: 'gist',
}

/** `Stripe` is a service, and the other two are shapes. */
function keyOf(kind: string, word = 'key'): string {
  if (kind === 'private key') return `a ${kind}`
  return kind === 'sign-in token' ? `a ${kind}, which works like a password` : `a ${word} of ${kind}'s`
}

/** `line 3`, or `lines 3, 9 and 14`. */
function linesOf(lines: readonly number[]): string {
  const [first, ...others] = [...new Set(lines)].sort((one, other) => one - other).map(String)
  const last = others.pop()
  return last === undefined ? `line ${first ?? ''}` : `lines ${[first, ...others].join(', ')} and ${last}`
}

/** The place, or those of the same text that differ in the line alone. */
function placeOf(place: Place, lines = 'line' in place ? [place.line] : []): string {
  switch (place.at) {
    case 'line':
      return `${place.file}, ${linesOf(lines)}, in the commit ${place.commit}`
    case 'message':
      return `the message of the commit ${place.commit}, ${linesOf(lines)}`
    case 'fileName':
      return `the name of a file in the commit ${place.commit}`
    case 'typed':
      return place.what === 'text' ? `the text, ${linesOf(lines)}` : `the ${place.what}`
    case 'file':
      return `${place.file}, ${linesOf(lines)}`
    case 'branch':
      return 'the name of a branch or a tag'
    case 'tag':
      return `the message of the tag ${place.tag}, ${linesOf(lines)}`
  }
}

/** The most places Claude reads of. */
const most = 20

/** A line for each text and each kind of key in it, with every line it stands on there. */
function rowsOf(hits: readonly Hit[]): readonly string[] {
  const rows = new Map<string, { readonly hit: Hit; readonly lines: number[] }>()
  for (const hit of hits) {
    const line = 'line' in hit.place ? hit.place.line : null
    const key = JSON.stringify([hit.kind, { ...hit.place, line: null }])
    const row = rows.get(key) ?? { hit, lines: [] }
    if (line !== null) row.lines.push(line)
    rows.set(key, row)
  }
  return [...rows.values()].map(({ hit: { kind, place }, lines }) => `${placeOf(place, lines)}: ${kind}`)
}

/** Where the keys stand, as a sentence. */
function holds(hits: readonly Hit[]): string {
  const [first] = hits
  if (first !== undefined && hits.length === 1) {
    return `${placeOf(first.place)} holds what looks like ${keyOf(first.kind)}.`
  }
  const rows = [...rowsOf(hits.slice(0, most)), ...(hits.length > most ? [`and ${String(hits.length - most)} more`] : [])]
  return `what looks like a key stands in ${String(hits.length)} places:\n${rows.join('\n')}\n`
}

/** What the person is asked: every place among the entries between `above` and `below`. */
function questionOn(hits: readonly Hit[]) {
  const [first] = hits
  const isOne = first !== undefined && hits.length === 1
  const found = isOne ? keyOf(first.kind, 'secret key') : `${String(hits.length)} secret keys`
  const one = isOne ? 'it' : 'them'
  return {
    above: `Claude is about to publish your work with Git (git push). It holds what looks like ${found}:\n\n`,
    entries: isOne ? [placeOf(first.place)] : rowsOf(hits),
    below: [
      '',
      `Anyone who sees the project could use ${one}, and deleting ${one} later does not help. Publish ${one} only if ${isOne ? 'it is' : 'they are'} made up, meant to be public, or already replaced.`,
      'If you do not publish, nothing goes out and your work stays on this computer.',
      `Should this push go out with the ${isOne ? 'key' : 'keys'} in it?`,
    ].join('\n\n'),
  }
}

const nothing = 'Nothing was published'
const noOtherWay = 'Try no other way to publish it, and rewrite no Git commit.'
/** The person is shown it after an `override` too, beside a push that ran, so it may not say that nothing went out. */
const waits = "A push of a session's branch waits for the project's gate"
/** For the person, who may never have opened a terminal. */
const byThemselves =
  'publish it themselves, though nobody has looked for keys in it: give them the whole command, and name the folder in which they open a terminal and paste it'

export const pushTexts = {
  /** What broke, where the look had a fault of its own. */
  check: 'the look for keys before something is published',

  // The question
  header: 'Key found',
  no: 'Do not publish',
  yes: 'Publish it with the key',
  question: questionOn,

  // Why a call does not publish
  /** `words` are what the person typed in place of an answer, or `null`. */
  left: (hits: readonly Hit[], words: string | null): string =>
    [
      ...(words === null ? [] : [`The person answered: ${JSON.stringify(words)}.`]),
      `${nothing}, since the person did not let this push go out: ${holds(hits)}`,
      noOtherWay,
      'Tell the person where it stands and what they can do: a real key they replace at its service, the new one stays out of Git,',
      'and then you push again. The same question comes, and "Publish it with the key" is right then, since the old key no longer works.',
      'Where they ask why: deleting the line does not help, since Git keeps every earlier version, and an answer counts for one push alone',
    ].join(' '),
  moved: `${nothing}: what would go out is no longer what the person was asked about, or Git could not say so. Make the call again, and they are asked about what stands there now`,
  unanswered: (hits: readonly Hit[]): string =>
    `${nothing}: ${holds(hits)} The person was to say whether it may go out, and no answer came. ${noOtherWay} Tell the person, and where a work is open enter it with \`settle\` as a question to them that names this push, since nothing else keeps it for them. Once a dialog can reach them make this call again, which asks them itself, and then close the entry`,
  inName: `${nothing}: the name of a branch or a tag that would go out holds what looks like a key. Give it another name and make the call again`,
  inPost: (thing: Post['thing'], hits: readonly Hit[]): string =>
    `${nothing}: in this ${things[thing]} ${holds(hits)} Take it out and make the call again`,
  tooLong: `${nothing}: GitHub takes at most 65,536 characters as the text of a pull request, and this one is longer. Move content into a file of the project, link that file in the text, and make the call again`,
  notAlone: `${nothing}, and no part of the call ran: before the command that publishes, only one change of folder may stand in the same call, since a commit made there would go out unread. Publish in a call of its own, with each name written out and a long text in a file that --body-file or --notes-file names`,
  skipsHooks: `${nothing}: --no-verify leaves out the project's own Git hooks, which may look for keys too. Push without it`,
  pushesToo: `${nothing}: "gh repo create --push" sends every commit before anybody has looked through them. Create the repository without --push, and then run "git push" in a call of its own`,
  submodules: `${nothing}: the settings of Git, or the command, send the commits of submodules along, and nobody has looked through those. Push this project with --recurse-submodules=check: Git then sends no submodule along, and stops where one holds commits that are not published yet. Push only such a one first, in a call of its own that names its remote and its branch`,
  gateFailed: (command: string, exitCode: number | null, commit: string): string =>
    `${waits}, and ${JSON.stringify(command)} ${exitCode === null ? 'came to no end' : `ended with ${String(exitCode)}`} on the Git commit ${commit}. Repair what it found, call "gate", and push again`,
  gateDue: (commands: readonly string[], commit: string): string =>
    `${waits}, which has not run on the Git commit ${commit}: ${commands.map((command) => JSON.stringify(command)).join(', ')}. Call "gate", and push again once it has passed`,
  gateUnsure: (told: readonly string[]): string =>
    [`${waits}, and whether that has passed cannot be told.`, ...told].join(' '),

  // Where the look could not run
  /** `ready` says what would have gone out, or is `null` where Git does not tell. */
  unread: (ready: string | null): string =>
    `${nothing}, since the look for keys could not run. ${ready ?? 'What the call would have sent is still on this computer, as it was'}. Where the call leaves options, a number, a folder, a file or a text to a variable or a command, or names a file that is not there, write it out whole and make the call once more. Otherwise try no other way: tell the person this and what is ready. They can wait until the look runs again, or ${byThemselves}`,
  tooLarge: (ready: string | null): string =>
    `${nothing}: this push is too large to be looked through in one go. ${ready ?? 'What it would have sent is still on this computer, as it was'}. Push it in parts, the older commits first: git push origin <commit>:refs/heads/<branch>. While a session is live its gate counts for the newest commit alone, so each earlier part needs \`override\`. Where one commit alone is too large, tell the person that they can ${byThemselves}`,
  readyPush: (ref: { readonly kind: 'branch' | 'tag'; readonly name: string } | null, count: number): string => {
    // A tag mostly goes out after its branch.
    if (ref?.kind === 'tag' && count === 0) return `Ready to publish: the tag ${ref.name}, whose commits are published already`
    return `Ready to publish: ${ref === null ? '' : `the ${ref.kind} ${ref.name} with `}${count === 1 ? '1 commit' : `${String(count)} commits`}`
  },
  readyPost: (thing: Post['thing']): string => `Ready to publish: the ${things[thing]} as the call has it`,
}
