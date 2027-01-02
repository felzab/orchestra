// The made-up git of the tests beside the real one, in every call that it knows.

import { refForm } from '../mod/core/push-log.ts'
import { pushSettings } from '../mod/core/pushed.ts'
import { call, lose, read, shop, type Step, testSteps, tree, write } from './git-steps.ts'

/** On `side` a line of `till.txt` was changed, and `new.txt` came. */
const forked: readonly Step[] = [
  write(shop, 'till.txt', 'one\ntwo\nthree\n'),
  write(shop, 'src/kept.txt', 'kept\n'),
  call(shop, 'add', '-A'),
  call(shop, 'commit', '-m', 'first'),
  call(shop, 'switch', '-c', 'side'),
  write(shop, 'till.txt', 'one\nside\nand more\nthree\n'),
  write(shop, 'new.txt', 'new\n'),
  call(shop, 'add', 'new.txt'),
  call(shop, 'commit', '-am', 'side'),
  call(shop, 'switch', 'main'),
]

/** Branches, what lies between two commits, and a merge. */
const branching: readonly Step[] = [
  read(shop, 'rev-parse', '--verify', '--quiet', 'HEAD^{commit}'),
  ...forked,
  call(shop, 'commit', '-m', 'nothing new'),
  call(shop, 'switch', '-c', 'side'),
  call(shop, 'switch', '--detach', 'nowhere'),
  read(shop, 'branch', '--show-current'),
  read(shop, 'symbolic-ref', '--quiet', '--short', 'HEAD'),
  read(shop, 'rev-parse', 'HEAD'),
  read(shop, 'rev-parse', '--verify', '--quiet', 'refs/heads/side^{commit}'),
  read(shop, 'rev-parse', '--verify', '--quiet', 'nowhere^{commit}'),
  read(shop, 'rev-parse', '--verify', '--quiet', `${'1234567890'.repeat(4)}^{commit}`),
  call(shop, 'rev-parse', 'nowhere'),
  read(shop, 'diff', '--numstat', '-z', '--find-renames', 'main', 'side'),
  read(shop, 'diff', '--numstat', '-z', '--find-renames', 'side', 'HEAD'),
  call(shop, 'diff', '--numstat', '-z', '--find-renames', 'nowhere', 'HEAD'),
  // Both sides go on, and the merge brings in what the other holds.
  write(shop, 'src/kept.txt', 'main\n'),
  call(shop, 'commit', '-am', 'main'),
  read(shop, 'merge-base', 'side', 'HEAD'),
  read(shop, 'rev-parse', 'side~1'),
  call(shop, 'merge-base', 'nowhere', 'main'),
  call(shop, 'merge-base', '--is-ancestor', 'side~1', 'side'),
  call(shop, 'merge-base', '--is-ancestor', 'side', 'side~1'),
  read(shop, 'rev-list', '--count', 'main..side'),
  call(shop, 'merge', '--no-ff', 'side'),
  call(shop, 'merge', '--no-ff', 'side'),
  call(shop, 'merge', '--no-ff', 'nowhere'),
  read(shop, 'merge-base', 'side', 'HEAD'),
  read(shop, 'rev-list', '--count', 'side..HEAD'),
  read(shop, 'rev-list', '--count', 'HEAD..refs/heads/side'),
  call(shop, 'rev-list', '--count', 'nowhere..HEAD'),
  // A file that went, on the disk alone and then in a commit.
  lose(shop, 'new.txt'),
  call(shop, 'add', '-A'),
  call(shop, 'commit', '-m', 'less'),
  read(shop, 'diff', '--numstat', '-z', '--find-renames', 'side', 'main'),
  // On no branch, and a branch that goes.
  call(shop, 'switch', '--detach', 'side'),
  call(shop, 'commit', '--allow-empty', '-m', 'alone'),
  read(shop, 'branch', '--show-current'),
  read(shop, 'symbolic-ref', '--quiet', '--short', 'HEAD'),
  read(shop, 'rev-list', '--count', 'side..HEAD'),
  call(shop, 'branch', '-D', 'side'),
  call(shop, 'branch', '-D', 'side'),
  call(shop, 'switch', 'main'),
  call(shop, 'branch', '-D', 'main'),
  // The branch that is checked out goes by its ref, and leaves every file as new.
  call(shop, 'update-ref', '-d', 'refs/heads/main', 'main'),
  read(shop, 'rev-parse', '--verify', '--quiet', 'HEAD^{commit}'),
]

/** An agent's copy, and git's own folder from both. */
const copying: readonly Step[] = [
  ...forked,
  call(shop, 'worktree', 'add', '-b', 'copy', 'tree', 'HEAD'),
  read(shop, 'worktree', 'list', '--porcelain'),
  read(shop, 'rev-parse', '--show-toplevel'),
  read('src', 'rev-parse', '--show-toplevel'),
  read(tree, 'rev-parse', '--show-toplevel'),
  read(tree, 'rev-parse', '--path-format=absolute', '--git-common-dir'),
  read('src', 'rev-parse', '--path-format=absolute', '--git-common-dir'),
  read(tree, 'rev-parse', '--path-format=absolute', '--git-path', 'info/exclude'),
  // It is brought to a new commit over whatever the agent left in it.
  read(shop, 'rev-parse', 'side'),
  write(tree, 'till.txt', 'trial\n'),
  write(tree, 'src/kept.txt', 'staged\n'),
  call(tree, 'add', 'src/kept.txt'),
  // A file of the new commit that stands here untracked goes too, and one that belongs to no commit stays.
  write(tree, 'new.txt', 'mine\n'),
  write(tree, 'own.txt', 'own\n'),
  call(tree, 'checkout', '--force', '--detach', '<commit 1>'),
  read(tree, 'rev-parse', 'HEAD'),
  read(tree, 'branch', '--show-current'),
  read(shop, 'worktree', 'list', '--porcelain'),
  call(shop, 'worktree', 'lock', 'tree'),
  call(shop, 'worktree', 'lock', 'tree'),
  read(shop, 'worktree', 'list', '--porcelain'),
  call(shop, 'worktree', 'remove', '--force', 'tree'),
  call(shop, 'worktree', 'remove', '--force', 'none'),
  call(shop, 'worktree', 'add', '-b', 'second', '.claude/worktrees/second'),
  call(shop, 'worktree', 'add', '-b', 'second', '.claude/worktrees/third'),
  call(shop, 'branch', '-D', 'second'),
  call(shop, 'worktree', 'remove', '--force', '.claude/worktrees/second'),
  call(shop, 'branch', '-D', 'second'),
]

/** What is ignored: nothing that is tracked, and a folder by its own rule only where it is one. */
const ignoring: readonly Step[] = [
  ...forked,
  write(shop, '.git/info/exclude', '# made\n*.txt\nmade/\n/src/left\n'),
  write(shop, '.gitignore', 'dist\n'),
  read(shop, 'check-ignore', '-q', 'made'),
  write(shop, 'made/deep/a.js', 'a\n'),
  write(shop, 'src/made/b.js', 'b\n'),
  write(shop, 'src/left/c.js', 'c\n'),
  write(shop, 'left/d.js', 'd\n'),
  write(shop, 'dist/e.js', 'e\n'),
  ...['made', 'src', 'src/left', 'left', 'dist', 'dist/e.js', 'other.txt', 'till.txt', '.'].map((name) =>
    read(shop, 'check-ignore', '-q', name),
  ),
  read('src', 'check-ignore', '-q', 'made'),
  call(shop, 'add', '-A'),
  call(shop, 'commit', '-m', 'all'),
]

/** A remote, and what a push asks: the settings that say what goes, where it goes, and what is there. */
const pushing: readonly Step[] = [
  ...forked,
  read(shop, 'remote'),
  call(shop, 'remote', 'get-url', '--push', '--all', 'origin'),
  call(shop, 'push', 'origin', 'main'),
  call(shop, 'remote', 'add', 'origin', '../origin.git'),
  read(shop, 'remote'),
  read(shop, 'remote', 'get-url', '--push', '--all', 'origin'),
  call(shop, 'push', 'origin', 'main'),
  read(shop, 'for-each-ref', '--format=%(push:remotename)', 'refs/heads/side'),
  call(shop, 'push', '-u', 'origin', 'side'),
  read(shop, 'for-each-ref', '--format=%(push:remotename)', 'refs/heads/side'),
  read(shop, 'for-each-ref', '--format=%(push:remotename)', 'refs/heads/nowhere'),
  call(shop, 'config', 'remote.pushDefault', 'hub'),
  read(shop, 'for-each-ref', '--format=%(push:remotename)', 'refs/heads/side'),
  read(shop, 'for-each-ref', refForm, 'refs/heads', 'refs/tags'),
  read(shop, 'for-each-ref', refForm, 'refs/heads/sid'),
  read(shop, 'symbolic-ref', '--quiet', '--short', 'refs/remotes/origin/HEAD'),
  call(shop, 'remote', 'set-head', 'origin', 'main'),
  read(shop, 'symbolic-ref', '--quiet', '--short', 'refs/remotes/origin/HEAD'),
  read(shop, 'rev-parse', '--verify', '--quiet', 'refs/remotes/origin/side^{commit}'),
  read(shop, 'rev-list', '--count', 'origin/main..side'),
  read(shop, 'ls-remote', '--heads', '--tags', 'origin'),
  read(shop, 'ls-remote', '--heads', '--tags', '../origin.git'),
  call(shop, 'ls-remote', '--heads', '--tags', '../nowhere.git'),
  // What is noted here of the remote goes, and is fetched anew.
  call(shop, 'update-ref', '-d', 'refs/remotes/origin/main', 'origin/main'),
  read(shop, 'rev-parse', '--verify', '--quiet', 'refs/remotes/origin/main^{commit}'),
  call(shop, 'fetch', '--no-tags', 'origin', '+refs/heads/main:refs/remotes/origin/main'),
  read(shop, 'rev-parse', '--verify', '--quiet', 'refs/remotes/origin/main^{commit}'),
  call(shop, 'fetch', '--no-tags', 'origin', '+refs/heads/none:refs/remotes/origin/none'),
  call(shop, 'fetch', '--no-tags', 'hub', '+refs/heads/main:refs/remotes/hub/main'),
  // Another address for what goes out, and another place whole.
  call(shop, 'config', 'remote.origin.pushurl', '../fork.git'),
  read(shop, 'remote', 'get-url', '--push', '--all', 'origin'),
  call(shop, 'remote', 'add', 'fork', '../origin.git'),
  call(shop, 'remote', 'set-url', 'fork', '../fork.git'),
  read(shop, 'remote', 'get-url', '--push', '--all', 'fork'),
  // The settings of three scopes.
  call(shop, 'config', '--show-scope', '--get-regexp', '^push\\.'),
  call(shop, 'config', 'push.followTags', 'true'),
  call(shop, 'config', '--global', 'push.default', 'simple'),
  read(shop, '-c', 'push.default=matching', '-c', 'remote.Hub.Mirror=yes', 'config', '--show-scope', '--get-regexp', pushSettings),
]

testSteps({ branching, copying, ignoring, pushing })
