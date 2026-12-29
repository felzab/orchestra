// Why a shell command is refused before it runs, and how to write it right. None quotes the command, which can hold a secret.
import { type Harm, isLoss, type Loss } from '../core/guards.ts'

/** What each does, with the way that does no harm. */
const reasons: Readonly<Record<Harm, string>> = {
  python:
    'Python with nothing to run waits for a keyboard, and nobody types here: give it a script file, or the code behind -c.',
  cat: '`cat` with no file and no input waits for a keyboard, and nobody types here: name the file, or hand it its text by a pipe or a heredoc.',
  backtick:
    "Inside double quotes, and in a heredoc whose delimiter is not quoted, the shell runs what stands between backticks: write literal text in single quotes or through a file, and a command's output as $(...).",
  card: "This has a browser compute on the graphics card, and a fault of the card's driver can bring down the whole computer: use --disable-gpu, or --use-angle=swiftshader for WebGL.",
  environment:
    'This prints every environment variable, and keys and passwords can be among them: read the one you need by its name.',
  reset:
    '"git reset --hard" throws away every change to the files that is in no Git commit yet, and with an older commit named it also takes the newer Git commits off the branch. Commit what is there first, and nothing is lost.',
  restore:
    'This throws away the changes to the files here that are in no Git commit yet. Commit them first, and nothing is lost.',
  clean:
    '"git clean" deletes the files Git does not track, which no Git commit can bring back. "git clean -n" lists them: commit or move what is to stay.',
  stash:
    'Every worktree of this project shares one Git stash, so it can take along or bring back changes that are not yours. Set your own work aside in a Git commit, and see a test fail before you make the change, or in a copy. "git stash list" and "git stash show" run.',
  push: "A forced push replaces what stands on the remote, the project's copy on GitHub or another host. Git commits that are only there are lost. Bring them in first with git fetch and a merge, and push without force.",
}

/** What the person reads, who may know no Git. */
const lost: Readonly<Record<Loss, string>> = {
  reset:
    'every change to your files that was not saved in a Git commit, and with an older commit named also the newer commits',
  restore: 'the changes to your files that were not saved in a Git commit',
  clean: 'files in your folder that were never saved in a Git commit',
  stash: 'or mix up changes that were set aside in Git, which all copies of this project share',
  push: 'what others or you published to this project, for example on GitHub, and what is not on this computer',
}

export const guardTexts = {
  /** At the first try, unless no dialog can open. */
  refused: (harms: readonly Harm[]): string => {
    const said = harms.map((harm) => reasons[harm])
    if (harms.includes('environment')) return said.join(' ')
    const again = harms.some(isLoss)
      ? 'Where it has to go all the same, say in your reply what would be lost, and make the same call again: the person is asked then.'
      : 'Where it is meant as it stands, make the same call again, and it runs.'
    return [...said, again].join(' ')
  },
  /** Where no dialog can open, or where a rule of the person's denies it at a further try. */
  stays: (harms: readonly Loss[]): string =>
    [...harms.map((harm) => reasons[harm]), 'Nobody can say yes to it here, so it stays refused.'].join(' '),
  /** Stands in Claude Code's own dialog, beside the command and the answers. */
  question: (harms: readonly Loss[]): string =>
    `Claude wants to run a command that can delete ${harms.map((harm) => lost[harm]).join('; and ')}. It cannot be undone. Say yes only if that may go.`,
}

/** What the model reads of a command that only read or searched and reached its limit. */
export const searchTexts = {
  stopped: (seconds: number): string =>
    `The command only reads and was stopped after ${String(seconds)} seconds, so its output is not complete. Read or search less, or give this one command more time with \`timeout\`.`,
}
