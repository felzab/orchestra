// The made-up git beside the real one, where a merge or a revert stays open, and in how two commits are compared.

import {
  call,
  forked,
  mergeSide,
  read,
  refuse,
  shop,
  type Step,
  testSteps,
  till,
  write,
} from './git-steps.ts'

/** As `forked`, with a change on `main` that meets the one on `side`. */
const crossed: readonly Step[] = [
  ...forked,
  write(shop, 'till.txt', till('main')),
  call(shop, 'commit', '-am', 'main'),
]

/** What a merge leaves open, and what follows it. */
const merging: readonly Step[] = [
  ...crossed,
  write(shop, 'kept.txt', 'carried\n'),
  read(shop, 'rev-parse', '--verify', '--quiet', 'MERGE_HEAD'),
  call(shop, ...mergeSide),
  read(shop, 'rev-parse', '--verify', '--quiet', 'MERGE_HEAD'),
  read(shop, 'rev-parse', '--verify', '--quiet', 'REVERT_HEAD'),
  call(shop, ...mergeSide),
  call(shop, 'switch', 'side'),
  call(shop, 'switch', '-c', 'other'),
  call(shop, 'checkout', '--', 'till.txt'),
  write(shop, 'till.txt', till('both')),
  call(shop, 'add', 'till.txt'),
  call(shop, ...mergeSide),
]

/** What a revert leaves open, and what follows it. */
const reverting: readonly Step[] = [
  ...crossed,
  write(shop, 'till.txt', till('later')),
  call(shop, 'commit', '-am', 'later'),
  call(shop, 'revert', '--no-edit', 'HEAD~1'),
  read(shop, 'rev-parse', '--verify', '--quiet', 'REVERT_HEAD'),
  call(shop, 'switch', 'side'),
  call(shop, ...mergeSide),
]

/** The commits that are refused: by the hook, and then since no key signs. */
const refusing: readonly Step[] = [
  ...forked,
  refuse('not clean'),
  write(shop, 'till.txt', till('no')),
  call(shop, 'commit', '-am', 'no'),
  call(shop, 'commit', '-m', 'no', '--allow-empty'),
  refuse(null),
  call(shop, 'config', 'gpg.program', 'no-such-program'),
  call(shop, 'config', 'commit.gpgsign', 'true'),
  call(shop, 'commit', '--allow-empty', '-m', 'no'),
  call(shop, 'config', 'commit.gpgsign', 'false'),
]

/** What differs between two commits, the ids of files, and the commit two branches were parted at. */
const comparing: readonly Step[] = [
  ...forked,
  read(shop, 'diff', '--raw', '-z', '--no-renames', '--no-abbrev', 'main', 'side'),
  read(shop, 'diff', '--raw', '-z', '--no-renames', '--no-abbrev', 'side', 'main'),
  { at: shop, args: ['hash-object', '--stdin-paths'], isRead: true, stdin: 'till.txt\nkept.txt\n' },
  { at: shop, args: ['hash-object', '--stdin-paths'], stdin: 'till.txt\nnowhere.txt\n' },
  read(shop, 'diff', '--numstat', '-z', 'main', 'side'),
  read(shop, '--literal-pathspecs', 'diff', '--numstat', '-z', 'main', 'side', '--', 'till.txt'),
  read(shop, '--literal-pathspecs', 'diff', '--name-only', '--no-renames', 'main', 'side', '--', 'new.txt', 'kept.txt'),
  call(shop, 'switch', '-c', 'agent', 'side'),
  call(shop, 'commit', '--allow-empty', '-m', 'agent'),
  read(shop, 'merge-base', 'agent', 'side'),
  read(shop, 'merge-base', 'main', 'agent'),
  // Once one of them was merged into the other, whose changes stand apart.
  call(shop, 'switch', '-c', 'both', 'main'),
  write(shop, 'beside.txt', 'beside\n'),
  call(shop, 'add', '-A'),
  call(shop, 'commit', '-m', 'beside'),
  call(shop, ...mergeSide),
  read(shop, 'log', '-1', '--format=%s'),
  read(shop, 'rev-parse', 'HEAD^1', 'HEAD^2'),
  call(shop, ...mergeSide),
  read(shop, 'log', '--first-parent', '--format=%s', 'main..HEAD'),
  read(shop, 'merge-base', 'both', 'agent'),
  read(shop, 'merge-base', 'both', 'main'),
]

testSteps({ merging, reverting, refusing, comparing })
