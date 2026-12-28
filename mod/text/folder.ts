// What `begin` says of the project's folder. The coordinator reads it. What stands behind a `>` goes to the person.
import { type FolderLook, largeFrom } from '../core/folder.ts'
import { namedAtMost } from './end-waiting.ts'
import { openWorkspaceTexts } from './open-workspace.ts'

type Note = FolderLook['notes'][number]

/** Rounded down behind "at least", and up behind "about", where even an empty folder gets 1 MB. */
const figureOf = (bytes: number, isCut: boolean): string => {
  const round = (value: number): number => (isCut ? Math.floor(value) : Math.max(1, Math.ceil(value)))
  return bytes < 1_000_000_000
    ? `${String(round(bytes / 1_000_000))} MB`
    : `${String(round(bytes / 100_000_000) / 10)} GB`
}
/** What stands before a figure of a walk that stopped early, or of one that went to the end. */
const amount = (isCut: boolean): string => (isCut ? 'at least' : 'about')

/** Each path in quotes, so that a line break in a name words no line of its own. */
const listed = (paths: readonly string[]): string => paths.map((path) => JSON.stringify(path)).join(', ')

/** The same, and of many the first few with the number of the rest. */
function listedInGit(paths: readonly string[]): string {
  const rest = paths.length - namedAtMost
  return rest <= 0 ? listed(paths) : `${listed(paths.slice(0, namedAtMost))} and ${String(rest)} more, which \`git status\` shows`
}

const install = (how: string): string =>
  `Building here needs Git, which this computer lacks. ${how}\n` +
  'Then end the reply with: "When the installation has finished, close the app, open it again in this folder and type ' +
  '`/orchestra:start` with your request." After a no, where the command failed, or where Git may not be installed, end ' +
  'it with the address https://git-scm.com/downloads.'
const installBy = (command: string): string =>
  install(
    'Ask first: "Orchestra needs Git, a free program. May I install it?" Install nothing without a yes, and after ' +
      `it run this command:\n${command}`,
  )

const damage = 'and that can damage what Git keeps there.'

/** What follows a yes to the copy of a synced folder. */
const copying = [
  '  After a yes to the copy look first whether something stands at that place. Where it does, call `begin` again for a ' +
    'free one. Then copy the whole folder in your own shell:',
  '  - Windows: `robocopy "<from>" "<to>" /E /XJ /R:2 /W:2 /NFL /NDL /NP`, in Git Bash with `MSYS_NO_PATHCONV=1` in front. An exit ' +
    'code of 8 or more means that something failed; a lower one is no failure.',
  '  - Elsewhere: `mkdir -p "<the folder above to>" && cp -Rp "<from>" "<to>"`. Any exit code but 0 means that ' +
    'something failed.',
  '  Then delete from the copy, and never from the old folder, what the service left at its top, or the copy counts as ' +
    'synced too: `.stfolder`, `.dropbox.cache`, `.sync_*.db*`, `._sync_*.db*`, `.shortcut-targets-by-id`, ' +
    '`.tmp.driveupload` and `.tmp.drivedownload`. Of the two with `sync_` delete only those that hold nothing but digits ' +
    'and the letters a to f between `_` and `.db`.',
  '  Open no work here. Where the copy went through, the reply is this:',
  '> Your copy is ready. Open the folder `<to>` in a new conversation and send this: `/orchestra:start <the request, word for ' +
    'word>. When it is done, offer to copy the result back to <from>.` In a terminal you can stay in this conversation: type ' +
    '`/cd <to>` first.',
  '  Where something failed, name in its place each file that is missing. The text above comes once nothing is missing, ' +
    'or once the person says that it does not matter.',
]

/** Where the folder is refused too, work that builds has ended already, and a plan alone is asked about. */
function synced(
  { service, isCertain, copyTo }: Extract<Note, { readonly kind: 'synced' }>,
  size: string | null,
  isRefused: boolean,
): string {
  if (copyTo === null) return `- ${service} syncs this whole drive, or may. A plan needs a folder that no service syncs.`
  const figure = size === null ? '' : `${size}; `
  const copy =
    `Your folder stays as it is, and the copy holds everything in it (${figure}files that are only online are ` +
    `downloaded for it). ${service} does not back up the copy or bring it to your other devices; when the work is ` +
    'done, I can copy the result back.'
  const ask = isRefused ? 'For a plan alone, ask this before the playback' : 'Ask this before the playback'
  if (isCertain) {
    return [
      `- ${service} syncs this folder. ${ask}, and open no work here, whatever the answer:`,
      `> ${service} syncs this folder, and orchestra does not work in synced folders. Shall I copy it to \`${copyTo}\`? ` +
        'Several agents make and delete many files while they work. The service would upload and delete them all, ' +
        damage,
      `> - Yes, copy it (recommended). ${copy}`,
      '> - No. Then I stop here, and nothing is changed. Claude itself works here as before: just write what you ' +
        'want, without `/orchestra:start`.',
      ...copying,
    ].join('\n')
  }
  const whereToLook =
    service === 'iCloud'
      ? ' On a Mac you find the switch in System Settings, under your name, iCloud, Drive: "Desktop & Documents Folders".'
      : ''
  return [
    `- ${service} may sync this folder. ${ask}:`,
    `> Your folder may be in ${service}. Is it? Orchestra does not work in synced folders: the service would upload and ` +
      `delete the many files its agents make, ${damage}${whereToLook}`,
    `> - Yes, or I am not sure: copy it to \`${copyTo}\` (recommended). ${copy}`,
    '> - No, it is not synced. I work here.',
    '  Open no work here before that no, and then call `open` with `place` at `stay`.',
    ...copying,
  ].join('\n')
}

function note(found: Note, size: string | null, isRefused: boolean): string {
  switch (found.kind) {
    case 'synced':
      return synced(found, size, isRefused)
    case 'refusedPlace':
      if (found.repository !== null) {
        const why = openWorkspaceTexts.insideRefused(found.name, found.repository)
        return `- A start for work that builds ends here. ${why}`
      }
      return [
        '- A start for work that builds ends here with this, and asks nothing else:',
        `> I do not set up Git for ${found.name}. Open the folder you mean, or a new one. For tidying up here, Claude ` +
          'works as before without `/orchestra:start`.',
        '  Where the start came with no words, its question says that building needs a folder of its own.',
      ].join('\n')
    case 'innerRepository':
      return (
        `- These folders in this one are Git projects of their own: ${listed(found.paths)}. The playback names each by ` +
        'its path as a project of its own, and not as left out. Where the request concerns one, that is the folder to ' +
        'open.'
      )
    case 'ignoredByOuter':
      return (
        `- This folder lies in the Git repository ${JSON.stringify(found.outer)}, which ignores it, so it gets Git of ` +
        'its own. After that the person starts a new session in this folder, where the work waits, and the reply asks ' +
        'for it.'
      )
    case 'uncommitted':
      return (
        `- These files hold changes of the person that are in no Git commit yet: ${listedInGit(found.paths)}. The playback ` +
        'says in one sentence that they come along uncommitted, and that agents do not see them, since each starts from ' +
        'the last commit. Before an order goes out that would change one of them, or without a plan ' +
        'before you change one yourself, commit that file alone by its path in your own shell. One that Git does not know ' +
        'yet you move or rename instead, and one that `open` names as fit for no commit you never commit.'
      )
  }
}

export const folderTexts = {
  /** Behind the note on what is the person's. */
  mixed: (paths: readonly string[]): string =>
    `- Claude can have changed these too since a work here began: ${listedInGit(paths)}. Look with \`git diff HEAD\`, and ` +
    'into each new file, before you call it theirs.',
  /** What changed since the work that is gone on with began. Claude writes files by commands too, so nothing tells whose it is. */
  halfMade: (paths: readonly string[]): string =>
    `- These files changed after this work had begun, and no commit holds that yet: ${listedInGit(paths)}. Claude changed ` +
    'them for this work or another that waits here, or the person did since. Look with `git diff HEAD`, and into each new file, at whose it is, and ' +
    "where that does not show, ask the person before you commit it. Finish what is Claude's by guide/own-change.md before " +
    'anything else goes out for it.',
  /** The same of a work that waits while a new one begins. `branch` is the one of its session, or `null`. */
  halfMadeOf: (work: string, branch: string | null, paths: readonly string[]): string =>
    `- These files changed after the work ${JSON.stringify(work)} had begun, and no commit holds that yet: ` +
    `${listedInGit(paths)}. Claude changed them for that work or a later one, or the person did since. ` +
    (branch === null
      ? 'Leave them as they are.'
      : 'Look with `git diff HEAD`, and into each new file, at whose it is, and where that does not show, ask the person. ' +
        `Before you call \`open\` for new work, commit what is Claude's by its paths as unfinished where the folder stands on ` +
        `the Git branch ${branch}. On any other branch, and what is the person's, leave as it is.`),

  found:
    'The look at this folder found what follows. What it has you say and do is for work that builds something. For ' +
    'work that only reads, a question, a review or a plan, leave all of it out. There is one exception: before a plan ' +
    'in a synced folder, ask the question on that folder. A work without a plan has no playback: what the playback is to ' +
    'hold then stands whole in the question "Shall I build this?", above its five lines, and where nothing is asked, in ' +
    'the closing message.',
  git: (git: FolderLook['git']): string =>
    ({
      yes: '- This folder has Git.',
      no: '- This folder has no Git commit yet.',
      missing: '- Git is missing on this computer.',
      unreadable: '- Git cannot read this folder, so nothing can be built in it as it is.',
    })[git],

  // How a folder gets Git, behind the sentence that it has no commit
  setUp: [
    '  The playback holds this word for word, and puts no question of its own about it:',
    '> So that I can bring back an earlier state of your files, I set up a version history here with your yes. It is made ' +
      'with Git, a free program that is already on your computer. Setting it up changes none of your files and uploads ' +
      'nothing. Git keeps it in a hidden folder named `.git` here, which you leave alone. Files that Git leaves out, ' +
      'such as one that may hold a password, I name to you afterwards.',
    '  The option for a no says this:',
    '> I set nothing up and stop. Claude can do it without orchestra: write your wish without `/orchestra:start`.',
    '  Where their yes to Git stands already, in the request itself or in the approval of the plan, leave out "with your ' +
      'yes", and say at the end of the turn that it is done. A wish that needs no other question still needs this yes. For ' +
      "a planned session look in the work's `rulings.jsonl` whether that approval says that Git is set up in this folder. " +
      'Where it does not, the typed start is no yes to Git: ask for it before you call `open`.',
    '  After a no the reply is this:',
    '> Then I stop here; nothing in your folder was changed. Orchestra works only where an earlier state of your files can ' +
      'be brought back. Claude can do it without orchestra: just write your wish, without `/orchestra:start`.',
  ].join('\n'),
  begun:
    '  Orchestra began to set Git up here and was cut off before the first Git commit. `open` finishes that: the ' +
    'playback says so in one sentence, and asks the person for no commit.',
  firstCommit:
    '  A Git repository of the person stands here that has no commit. The playback says in one sentence that their ' +
    'first Git commit is needed before anything is built here, and does not offer to set Git up.',
  /** The size once for Git, and once more for each agent's copy. */
  large: (bytes: number, isCut: boolean): string => {
    const minutes = Math.round(bytes / largeFrom)
    return [
      '  The playback holds this too:',
      `> Setting Git up here takes ${amount(isCut)} ${String(minutes)} ${minutes === 1 ? 'minute' : 'minutes'} and ` +
        `${folderTexts.size(bytes, isCut)} of space, and the copy each agent works in takes as much again. If you mean ` +
        'only a part of this folder, open that subfolder instead. With your yes I take the whole folder.',
    ].join('\n')
  },
  tooLarge: (size: string): string =>
    [
      '  Git is not set up here. The start ends with this, and offers nothing else:',
      `> This folder holds ${size}, which is too much for Git to take in at once. Open the subfolder you mean, and type ` +
        '`/orchestra:start` there.',
    ].join('\n'),

  size: (bytes: number, isCut: boolean): string => `${amount(isCut)} ${figureOf(bytes, isCut)}`,
  /** `size` is the figure for the question on a synced folder, or `null` where none is known. */
  note,
  /** Whether the limit by size or the one by time ended the walk. */
  cut: (bytes: number): string =>
    `I stopped looking before the end of this folder, which holds ${folderTexts.size(bytes, true)}. There may be another Git project inside it that I did not find.`,
  /** Behind git's words, which over a `.git` that is half made are those of a folder without one. */
  damaged: (path: string): string => `A damaged Git folder stands at ${path}, and Git cannot use it.`,
  install: {
    windows: installBy('winget install --id Git.Git -e --source winget'),
    macos: installBy('xcode-select --install'),
    linux: install('The person installs it with the package program of their own system.'),
  },
}
