// The made-up git beside the real one, where files are in the way or locked, and in how it reads paths.

import {
  call,
  feed,
  forked,
  lose,
  read,
  refuse,
  shop,
  type Step,
  testSteps,
  till,
  tree,
  write,
} from './git-steps.ts'

/** What git writes over, and what it refuses over. */
const overwriting: readonly Step[] = [
  ...forked,
  // A new file of the person's in the way, also where it reads the same.
  write(shop, 'new.txt', 'mine\n'),
  call(shop, 'switch', 'side'),
  // An ignored one is written over without a word, but by a switch that is told not to.
  write(shop, 'new.txt', 'mine\n'),
  write(shop, '.git/info/exclude', 'new.txt\n'),
  call(shop, 'switch', '--no-overwrite-ignore', 'side'),
  call(shop, 'switch', '--no-overwrite-ignore', '-c', 'other', 'side'),
  call(shop, 'switch', '--no-overwrite-ignore', '--overwrite-ignore', 'side'),
  call(shop, 'switch', 'main'),
  write(shop, 'new.txt', 'mine\n'),
  call(shop, 'switch', 'side'),
  call(shop, 'switch', 'main'),
  write(shop, '.git/info/exclude', ''),
  // A tracked file that was deleted is made anew, and is in the way once that is staged.
  lose('till.txt'),
  call(shop, 'switch', 'side'),
  lose('till.txt'),
  call(shop, 'add', '-A'),
  call(shop, 'switch', 'main'),
  call(shop, 'reset'),
  call(shop, 'checkout', '--', 'till.txt'),
  // A changed file in the way, a staged one in it and beside it.
  write(shop, 'till.txt', till('mine')),
  call(shop, 'switch', 'main'),
  call(shop, 'add', 'till.txt'),
  call(shop, 'switch', 'main'),
  call(shop, 'restore', '--source=HEAD', '--staged', '--worktree', 'till.txt'),
  call(shop, 'switch', 'main'),
  write(shop, 'kept.txt', 'staged\n'),
  call(shop, 'add', 'kept.txt'),
  call(shop, 'switch', 'side'),
]

/** What a kill leaves: the lock of the index, for the main checkout and for a worktree. */
const locking: readonly Step[] = [
  ...forked,
  call(shop, 'worktree', 'add', '-b', 'agent', 'tree'),
  write(shop, '.git/index.lock', ''),
  write(shop, 'kept.txt', 'carried\n'),
  call(shop, 'add', '-A'),
  call(shop, 'commit', '-am', 'no'),
  call(shop, 'reset'),
  call(shop, 'read-tree', '--empty'),
  call(shop, 'checkout', '--', 'kept.txt'),
  call(shop, 'restore', '--source=HEAD', '--staged', '--worktree', '--', 'kept.txt'),
  call(shop, 'merge', '--ff-only', 'side'),
  call(shop, 'switch', 'side'),
  call(shop, 'switch', '-c', 'other', 'side'),
  call(shop, 'switch', '-c', 'other'),
  call(tree, 'merge', '--ff-only', 'side'),
  write(shop, '.git/worktrees/tree/index.lock', ''),
  call(tree, 'reset'),
]

/** The status of one path alone. */
const one = (path: string): Step => read(shop, 'status', '--porcelain', '-z', '-uall', '--no-renames', '--', path)

/** How paths are read. */
const naming: readonly Step[] = [
  ...['app/[id].txt', 'app/i.txt', 'app/deep/a.txt', 'b.txt', 'c.txt', '-d.txt', 'same.txt'].map((file) =>
    write(shop, file, 'old\n'),
  ),
  call(shop, 'add', '-A'),
  call(shop, 'commit', '-m', 'first'),
  ...['app/[id].txt', 'app/i.txt', 'app/deep/a.txt', 'b.txt', '-d.txt'].map((file) => write(shop, file, 'newer\n')),
  lose('c.txt'),
  write(shop, 'new.txt', 'new\n'),
  // One path alone: unknown to git, and then beside a staged one, refused by a hook, taken, and with nothing new.
  write(shop, 'one.txt', 'one\n'),
  write(shop, 'staged.txt', 'staged\n'),
  call(shop, 'commit', '-m', 'one', '--', 'one.txt'),
  ...['one.txt', 'nowhere.txt'].map(one),
  call(shop, 'add', '--', 'one.txt', 'staged.txt'),
  write(shop, 'one.txt', 'newer\n'),
  one('one.txt'),
  refuse('not clean'),
  call(shop, 'commit', '-m', 'one', '--', 'one.txt'),
  refuse(null),
  call(shop, 'commit', '-m', 'one', '--', 'one.txt'),
  call(shop, 'commit', '-m', 'one', '--', 'one.txt'),
  call(shop, 'reset'),
  lose('staged.txt'),
  // Names taken literally, behind "--" and from standard input.
  call(shop, '--literal-pathspecs', 'checkout', '--', 'app/[id].txt'),
  write(shop, 'app/[id].txt', 'newer\n'),
  feed(shop, ['app/[id].txt', '-d.txt'], '--literal-pathspecs', 'add', '-A'),
  feed(shop, ['app/[id].txt'], '--literal-pathspecs', 'checkout'),
  // A folder, a path in the folder a call runs in, and one that is not there beside one that is.
  call('app', 'checkout', '--', 'deep'),
  call('app', 'checkout', '--', 'b.txt'),
  call(shop, 'checkout', '--', 'b.txt', 'nowhere.txt'),
  call('app', 'add', 'i.txt'),
  // What is staged comes back from the commit alone: a changed, a deleted and a new file.
  call(shop, 'add', '-A'),
  call(shop, 'checkout', '--', 'app/i.txt'),
  call(shop, 'checkout', '--', 'c.txt'),
  call(shop, 'restore', '--source=HEAD', '--staged', '--worktree', '--', 'new.txt', 'app', 'b.txt'),
  call(shop, 'restore', '--source=HEAD', '--staged', '--worktree', '--', 'new.txt'),
  // An ignored file that is named is left out, and the others are added.
  write(shop, '.git/info/exclude', 'mine.txt\nmade/\n'),
  write(shop, 'mine.txt', 'mine\n'),
  write(shop, 'made/a.js', 'made\n'),
  write(shop, 'new.txt', 'new\n'),
  call(shop, 'add', 'mine.txt', 'new.txt'),
  call(shop, 'add', 'made'),
  call(shop, 'add', '.'),
]

testSteps({ overwriting, locking, naming })
