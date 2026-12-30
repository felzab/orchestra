// What is said of the folder a work is built in, of the set-up of Git there, and of the copies agents have of it. Claude reads
// it. What stands behind a `>` goes to the person.
import { counted } from './words.ts'

/** Each path in quotes, so that a line break in a name words no line of its own. Of very many the first ones stand. */
const listed = (paths: readonly string[]): string =>
  [
    ...paths.slice(0, 50).map((path) => `- ${JSON.stringify(path)}`),
    ...(paths.length > 50 ? [`- and ${String(paths.length - 50)} more`] : []),
  ].join('\n')

/** Rounded down behind "at least", and up behind "about", where even an empty folder gets 1 MB. */
const sizeOf = (bytes: number, isCut: boolean): string => {
  const round = (value: number): number => (isCut ? Math.floor(value) : Math.max(1, Math.ceil(value)))
  const figure =
    bytes < 1_000_000_000 ? `${String(round(bytes / 1_000_000))} MB` : `${String(round(bytes / 100_000_000) / 10)} GB`
  return `${isCut ? 'at least' : 'about'} ${figure}`
}

const forBuilding = 'This is for work that builds something. For a question or a review leave it out.'

/** What follows a yes to the copy of a synced folder. */
const copying = [
  'After a yes to the copy look first whether something stands at that place. Where it does, call `begin` again for a free ' +
    'one. Then copy the whole folder in your own shell:',
  '- Windows: `robocopy "<from>" "<to>" /E /XJ /R:2 /W:2 /NFL /NDL /NP`, in Git Bash with `MSYS_NO_PATHCONV=1` in front. An ' +
    'exit code of 8 or more means that something failed; a lower one is no failure.',
  '- Elsewhere: `mkdir -p "<the folder above to>" && cp -Rp "<from>" "<to>"`. Any exit code but 0 means that something failed.',
  'Then delete from the copy, and never from the old folder, what the service left at its top, or the copy counts as synced ' +
    'too: `.stfolder`, `.dropbox.cache`, `.sync_*.db*`, `._sync_*.db*`, `.shortcut-targets-by-id`, `.tmp.driveupload` and ' +
    '`.tmp.drivedownload`. Of the two with `sync_` delete only those that hold nothing but digits and the letters a to f ' +
    'between `_` and `.db`.',
  'Open no work here. Where the copy went through, the reply is this:',
  '> Your copy is ready. Open the folder `<to>` in a new conversation and send this: `/orchestra:start <the request, word for ' +
    'word>. When it is done, offer to copy the result back to <from>.` In a terminal you can stay in this conversation: type ' +
    '`/cd <to>` first.',
  'Where something failed, name in its place each file that is missing. The text above comes once nothing is missing, or once ' +
    'the person says that it does not matter.',
]

/** What a walk through a folder found, before Git is set up there. */
export interface Walked {
  readonly bytes: number
  /** The folders in it that are Git projects of their own, whose files are not in `bytes`. */
  readonly inner: readonly string[]
  /** Whether the walk stopped before the end. */
  readonly isCut: boolean
}

/** From so many bytes on the first commit takes a minute or more, about one for each such part. */
const largeFrom = 1_100_000_000
/** From here on it comes near the ten minutes after which a command of the program ends. A walk stops here too. */
export const tooLargeFrom = 7_500_000_000

const install = (how: string): string =>
  `${forBuilding} Building here needs Git, which this computer lacks. ${how}\n` +
  'Then end the reply with: "When the installation has finished, close the app, open it again in this folder and type ' +
  '`/orchestra:start` with your request." After a no, where the command failed, or where Git may not be installed, end it ' +
  'with the address https://git-scm.com/downloads.'
const installBy = (command: string): string =>
  install(
    'Ask first: "Orchestra needs Git, a free program. May I install it?" Install nothing without a yes, and after it run ' +
      `this command:\n${command}`,
  )

export const folderTexts = {
  // Where nothing is ever built. `place` is one of `places`.
  places: {
    home: 'your home folder',
    root: 'a whole drive',
    /** One of Desktop, Documents and Downloads. */
    movable: (name: string): string => `your whole ${name} folder`,
  },
  refusedPlace: (place: string): string =>
    [
      `${forBuilding} Work that builds ends here with this, and asks nothing else:`,
      `> I do not set up Git for ${place}. Open the folder you mean, or a new one. For tidying up here, Claude works as before ` +
        'without `/orchestra:start`.',
    ].join('\n'),
  /** `folder` is the top of the repository, above the folder that was opened. */
  insideRefused: (place: string, folder: string): string =>
    `${forBuilding} The folder you opened belongs to a Git repository that covers ${place}, at ${folder}. Orchestra would work ` +
    'on all of that, so nothing is built here. If the folder is a project of its own, it needs a Git repository of its own: ' +
    'run `git init` in it after the yes of the person, and call `begin` again.',
  /** `words` are Git's own, and `damaged` the `.git` that it cannot use, or `null`. */
  unreadable: (words: string, damaged: string | null): string =>
    `${forBuilding} Git cannot read this folder, so nothing can be built in it as it is.` +
    `${damaged === null ? '' : ` A damaged Git folder stands at ${damaged}.`} Git said:\n${words}`,

  /** `copyTo` is `null` for a whole drive. `isCertain` is false where there is only a trace of the service. */
  synced: (service: string, isCertain: boolean, copyTo: string | null, { bytes, inner, isCut }: Walked): string => {
    if (copyTo === null)
      return `${forBuilding} ${service} syncs this whole drive, or may. Work that builds needs a folder that no service syncs.`
    const copy =
      `Your folder stays as it is, and the copy holds everything in it (${sizeOf(bytes, isCut || inner.length > 0)}; files that are only online are ` +
      `downloaded for it). ${service} does not back up the copy or bring it to your other devices; when the work is done, I can ` +
      'copy the result back.'
    const damage = 'and that can damage what Git keeps there.'
    if (isCertain) {
      return [
        `${forBuilding} ${service} syncs this folder. Ask this first, and open no work here, whatever the answer:`,
        `> ${service} syncs this folder, and orchestra does not work in synced folders. Shall I copy it to \`${copyTo}\`? Claude ` +
          'and the agent that checks make and delete many files while they work. The service would upload and delete them all, ' +
          damage,
        `> - Yes, copy it (recommended). ${copy}`,
        '> - No. Then I stop here, and nothing is changed. Claude itself works here as before: just write what you want, ' +
          'without `/orchestra:start`.',
        ...copying,
      ].join('\n')
    }
    const whereToLook =
      service === 'iCloud'
        ? ' On a Mac you find the switch in System Settings, under your name, iCloud, Drive: "Desktop & Documents Folders".'
        : ''
    return [
      `${forBuilding} ${service} may sync this folder. Ask this first:`,
      `> Your folder may be in ${service}. Is it? Orchestra does not work in synced folders: the service would upload and delete ` +
        `the many files its agents make, ${damage}${whereToLook}`,
      `> - Yes, or I am not sure: copy it to \`${copyTo}\` (recommended). ${copy}`,
      '> - No, it is not synced. I work here.',
      'Open no work here before that no, and then call `open` with `notSynced` at true.',
      ...copying,
    ].join('\n')
  },

  install: {
    windows: installBy('winget install --id Git.Git -e --source winget'),
    macos: installBy('xcode-select --install'),
    linux: install('The person installs it with the package program of their own system.'),
  },

  /** How a folder gets its first commit. `hasRepository` is true where a Git repository without one stands there already. */
  needsGit: ({ bytes, inner, isCut }: Walked, hasRepository: boolean): string => {
    const size = sizeOf(bytes, isCut)
    if (bytes >= tooLargeFrom) {
      return [
        `${forBuilding} Git is not set up here, so open no work. The start ends with this, and offers nothing else:`,
        `> This folder holds ${size}, which is too much for Git to take in at once. Open the subfolder you mean, and type ` +
          '`/orchestra:start` there.',
      ].join('\n')
    }
    const minutes = Math.round(bytes / largeFrom)
    return [
      `${forBuilding} This folder has no Git commit yet. The last of the five lines of "Shall I build this?" says this too, and ` +
        'it is no question of its own:',
      hasRepository
        ? '> I also finish the set-up of Git here with a first save of the folder, so that earlier versions of your files can ' +
          'come back. It changes none of them.'
        : '> I also set up Git here, a free program already on your computer, so that earlier versions of your files can come ' +
          'back. It changes none of them.',
      ...(minutes === 0
        ? []
        : [
            `> That takes ${isCut ? 'at least' : 'about'} ${counted(minutes, 'minute')} and ${size} ` +
              'of space, and the copy each agent works in takes as much again. If you mean only a part of this folder, open that ' +
              'subfolder instead.',
          ]),
      'The option for a no says this:',
      '> I change nothing and stop.',
      '`open` sets it up after their yes. Where that yes stands already, in the request itself, say at the end of the turn that ' +
        'it is set up. A wish that needs no other question still needs this yes. After a no the reply is this:',
      '> Then I stop here; nothing in your folder was changed. Orchestra works only where an earlier state of your files can be ' +
        'brought back. Claude can do it without orchestra: just write your wish, without `/orchestra:start`.',
      ...(inner.length === 0
        ? []
        : [
            'These folders in this one are Git projects of their own. Where the request concerns one, that is the folder to open. ' +
              `Else the closing message names each, as a project of its own that stayed as it was:\n${listed(inner)}`,
          ]),
      ...(isCut
        ? [
            `The look stopped before the end of this folder, which holds ${size}. There may be another Git project inside it that ` +
              'was not found.',
          ]
        : []),
    ].join('\n')
  },
}

/** What is said of the set-up itself. */
export const gitSetUpTexts = {
  /** The message of the first commit. */
  firstCommit: 'The folder as it was',
  done:
    'I set up Git in this folder. Git keeps the versions of your files from now on, so that a step can be taken back. The first ' +
    'version, a Git commit, holds the folder as it was. None of your files was changed.',
  inner: (paths: readonly string[]): string =>
    'These folders are Git projects of their own. The first commit here holds none of their files, and neither will an ' +
    `agent's copy of this folder. To change one of them, start Claude Code in it:\n${listed(paths)}`,
  closed: (paths: readonly string[]): string =>
    'These files are in no Git commit, since they may hold a secret or may be closed to Claude by your rules. So orchestra ' +
    'cannot bring back an earlier version of them. The reply that ends this turn names each one to the person:\n' +
    listed(paths),
  large: (paths: readonly string[]): string =>
    'These files are in no Git commit either, since each is larger than 100 MB, more than GitHub takes. The same reply names ' +
    `them too, and that no earlier version of them can come back:\n${listed(paths)}`,

  // Why it stopped
  held: (path: string): string =>
    `Git could not read ${JSON.stringify(path)}, since another program holds it open or this account may not read it. So the ` +
    'first Git commit was not made. Close the file where it is open. If no program has it open, move it out of this folder.',
  /** `words` are Git's own. */
  refused: (words: string): string => `Git did not take the first commit of this folder. It said:\n${words}`,
  tooLong:
    'Git took more than ten minutes for one step, which is the most it is given, and was stopped. This happens in a very large ' +
    'folder. Move large files that this work does not need, such as videos, to another folder.',
  /** Claude Code hands on the first 4 MiB of a list, and a file behind that would be committed unseen. */
  tooMany:
    'This folder holds so many files that Git cannot list them all to me, so I cannot see which of them must stay out of a Git ' +
    'commit. Tell me which folders need not be kept, such as one of installed packages, and I will write them into a file ' +
    'named .gitignore, which tells Git to leave them out.',
}

/** Claude Code repeats the whole command in its reason, which the agent has just written itself. */
const ends = (reason: string): string => (reason.length > 600 ? `${reason.slice(0, 200)} … ${reason.slice(-200)}` : reason)

export const copyTexts = {
  gone: 'The copy of the project that this agent worked in is gone, so it cannot go on. Send a new agent.',
  /** Past a fault of orchestra's own. */
  broke: 'Orchestra could not make a copy of the project for this agent. Make the same call once more.',
  /**
   * `reason` is Claude Code's own. It refuses what no rule means too (docs/platform.md, D9), and an agent that takes this for
   * a rule against the file passes over an ordinary one. The way on is a call that Claude Code can judge.
   */
  denied: (rule: string, reason = 'Claude Code gave no reason.'): string =>
    `The person's deny rule ${JSON.stringify(rule)} stopped this call, and it holds in an agent's copy of the project too. ` +
    `Claude Code's words: ${JSON.stringify(ends(reason))}\n` +
    'If the rule means this file or this command, name it in your answer as not looked at or not done, and reach it no other ' +
    'way. In two cases it is not known to mean it:\n' +
    '- Those words say only that the place of a file cannot be told, as behind a `cd` into a folder with square brackets in ' +
    'its name. Make the call once more without the `cd`, with the whole path in quotes and no `..` or `*` in it.\n' +
    '- The command has more than about 10,000 characters. Claude Code does not read one so long, and refuses it for a word of ' +
    'a rule anywhere in it, such as "set" in a sentence. Do the same by shorter commands, but leave out each ' +
    'step that the rule does mean, inside a script or quotes too, and name it as not done.',
  runs: 'its agent is still at work',
  locked: 'somebody locked it with `git worktree lock`',
  unlisted: 'a folder in it could not be looked through for links, which Git would follow',
  /** `why` is a clause of these, or Git's own words. */
  stays: (path: string, why: string): string => `The copy of the project at ${path} was not removed: ${why}.`,
  /** Once Git has begun it no longer knows the copy, whatever fails then. */
  left: (path: string, words: string): string =>
    `The folder ${path} of an agent's copy of the project is still there, and Git no longer knows it. Have the person close the ` +
    `programs that use it, and then delete it. Git said: ${words}`,
  /** Claude has seen them stand, and would tell the person that they still do. */
  removed: 'The copies of the project that the agents of this work had are deleted now, but for any named here.',
  others: (paths: readonly string[]): string =>
    `These copies of the project belong to agents that did not check this work, so they stand as they are: ${paths.join(', ')}.`,
}
