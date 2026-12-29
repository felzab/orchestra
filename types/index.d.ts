// The values the mod keeps in `$.state`, each declared here under the plugin's name, or `claude plugin validate` fails.
// They outlive a reload of the mod. After `--resume`, `/resume`, `/branch` and `/clear` they are empty, but for the work a
// conversation holds, which comes back with its transcript. Claude Code finds this file by its place:
// https://code.claude.com/docs/en/plugins/mods/reference, "Files"

/** A yes to the question whether to go on in a folder where another conversation works. It counts for that one alone. */
export interface FolderYes {
  workspaceKey: string
  /** The conversation that was named there when the person said yes. */
  conversation: string
}

/** After a typed command the model's own calls count as typed, until the conversation takes the folder. */
export interface TypedStart {
  page: 'start' | 'setup'
  /** The turn it began, or `null` until that turn has started. */
  turnId: string | null
  /** Of a `start` that still counts: whether the person typed `/orchestra:setup` for this turn. */
  isSetUp?: boolean
}

/** An answer given before a work exists. `open` writes it as one of the work's first rulings. */
export interface KeptAnswer {
  question: string
  options: string[]
  recommended: string | null
  answer: string
  note: string | null
  /** When it was given. `open` writes it only into a session that began no earlier, and so into none that was open then. */
  at: string
}

/** One message on the stop at the person's share of the week that this conversation had. */
export interface ToldWeek {
  /** When the week it speaks of ends, or `null` where Claude Code gave no time. */
  resetsAt: string | null
  /** The stop it was held to, since a person who raises theirs has to hear of the new one. */
  stop: number
  /**
   * `stopped`: the week holds new agents. `far`: it does, and the reset lies too far ahead to go on by itself after it.
   * `waits`: the week began anew, and the work waits for the person.
   */
  said: 'stopped' | 'far' | 'waits'
}

/** What this conversation was told as its turns ended, which is said once. */
export interface Told {
  /** Each thing that was due, by its key, which holds its state. */
  due: readonly string[]
  week: readonly ToldWeek[]
}

declare module 'claude-code' {
  interface PluginState {
    orchestra: {
      /** Whether this conversation is offered orchestra's tools and agents. */
      offered: boolean
      /**
       * The work this conversation holds or held, `null` for none. It is kept in the transcript, so a branch has it too,
       * which holds nothing: only the folder's file says who does.
       */
      heldWork: string | null
      typedStart: TypedStart | null
      /** The kind of the origin with which `/orchestra:start` last ran in this conversation: the person's or a script's. */
      startOrigin: string
      folderYes: FolderYes | null
      /** The reason `override` was given: the next refusal is passed where it may be, with it in the log, and uses it up. */
      passOnce: string | null
      /** The signatures of the faults this conversation was told of. */
      toldFaults: string[]
      /** The calls of Claude Code's that were refused to orchestra in this conversation, such as `$.process.run`. */
      refusedCalls: string[]
      /** Whether this conversation has stepped back since another one took its folder. */
      isReplaced: boolean
      /** The sentences this conversation was told of what the files of settings hold now and orchestra cannot take. */
      toldSettings: string[]
      /**
       * When each agent of orchestra's was last heard of, under Claude Code's id of it: written into its record
       * only where the record is written for another reason.
       */
      lastEventAt: StateFamily<string>
      /**
       * Whether git was set up in this conversation's folder in this conversation. Claude Code then refuses to make an
       * agent's tree there, and its own line on the folder still says that there is no git.
       */
      gitSetUp: boolean
      /**
       * The person's answer in this conversation to a command of the project's file, under the SHA-256 in hex of the folder's
       * path, a line break and the command: `true` for a no, and `false` for a yes that could not be stored, which allows
       * the command here. A yes that is stored stands in `policies/` alone, and counts before a no. `null` where a yes was
       * taken back, so that the command is shown again.
       */
      refusedCommands: StateFamily<boolean | null>
      /** Whether the person lets Claude open the pages of a site in this conversation, by the name of its host. */
      openedSites: StateFamily<boolean>
      /** What the person answered while a typed start counted and no work was open yet. A new start empties it. */
      keptAnswers: KeptAnswer[]
      /**
       * Whether the set-up's questions were given out: true until the first dialog after that was drawn, `config` with
       * `done`, or the next turn. Their answers are no rulings.
       */
      setUpOpen: boolean
      /** The settings the set-up's first dialog had no room to ask about: the next `config` with `done` gives them out. */
      setUpRest: string[]
      /**
       * What the text at a turn's end has named, once in each run of Claude Code, so that a new start reminds of what is
       * still due.
       */
      told: Told
      /**
       * The share at the last reading at or above the stop, where the week held new agents then; `null` where it held none
       * then, or once the person has written a message since.
       */
      waitsForPerson: number | null
      /**
       * Whether Claude Code has brought a prompt of this conversation to `classic.UserPromptSubmit`. Where its built-in guard
       * loads, as on a Team or Enterprise sign-in, it passes over each `classic` event of orchestra's (docs/platform.md, D2).
       */
      hearsClassic: boolean
      /** Whether this conversation was offered the report of a fault. A further fault is told by its sentence alone. */
      reportShown: boolean
    }
  }
}
