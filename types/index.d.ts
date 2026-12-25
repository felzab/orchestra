// The values the mod keeps in `$.state`, each declared here under the plugin's name, or `claude plugin validate` fails.
// They outlive a reload of the mod and are empty after `--resume`, `/resume` and `/clear`. Claude Code finds this file by
// its place:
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

/** An end of a session as somebody was told it. */
export interface SaidEnd {
  session: string
  /** The moment that was named, rounded as it was told. */
  end: string
  /** How many parts the plan held then, `null` where nobody kept it. */
  parts: number | null
  /** Whether no likely time was told and this is the least it can take. */
  isLeast: boolean
  /** When this conversation told it or took it back, by which the newer of two conversations is found. */
  at?: string
  /** Whether it was told as due any moment, which is news once. */
  isAnyMoment?: boolean
  /** Whether it was told as the end without a pause at the weekly stop, which then lay ahead. */
  hasPause?: boolean
  /** Whether what the work takes of the week was told with it, or with one before it, which `status` leaves out. */
  hasWeek?: boolean
}

/** What ended works of the project measured. `work` is the open one it is for, of the `kind` it had then. */
export interface LastWork {
  work: string
  kind: string
  /** How often it took what it had first counted, each `null` where it left none, and `null` where no ended work measured anything. */
  factors: { minutes: number | null; agents: number | null } | null
  /** What one agent of each job took. */
  minutes: Record<string, number>
  /** How many points of the week each agent took in the newest work that measured it, `null` where none did. */
  points: number | null
}

declare module 'claude-code' {
  interface PluginState {
    orchestra: {
      /** Whether this conversation is offered orchestra's tools and agents. */
      offered: boolean
      /** The work this conversation holds or held, `null` for none. */
      heldWork: string | null
      typedStart: TypedStart | null
      /** The kind of the origin with which `/orchestra:start` last ran in this conversation: the person's or a script's. */
      startOrigin: string
      /** Whether a turn of this conversation has ended since then, so that the person has read a reply. */
      hasReplied: boolean
      /** The same as it stood when this conversation last opened a work, before which a playback that waits for a yes comes. */
      hadReplied: boolean
      folderYes: FolderYes | null
      /** The reason `override` was given: the next refusal is passed where it may be, with it in the log, and uses it up. */
      passOnce: string | null
      /** The session in which the person switched the refusals off with `unchecked`, `null` for none. */
      uncheckedSession: string | null
      /** The signatures of the faults this conversation was told of. */
      toldFaults: string[]
      /** The calls of Claude Code's that were refused to orchestra in this conversation, such as `$.env.set`. */
      refusedCalls: string[]
      /** Whether this conversation has stepped back since another one took its folder. */
      isReplaced: boolean
      /** The sentences this conversation was told of what the files of settings hold now and orchestra cannot take. */
      toldSettings: string[]
      /**
       * When each agent of orchestra's was last heard of, under Claude Code's id of it (REQ-2057): written into its record
       * only where the record is written for another reason.
       */
      lastEventAt: StateFamily<string>
      /**
       * Whether a call of `report` by the agent of this id broke in its present round, under Claude Code's id of it: its
       * end is then filed as it stands and the agent is not sent back. A report stored later and each end clear it.
       */
      reportFaulted: StateFamily<boolean>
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
       * What the text at a turn's end has named, each thing with its state then: once in each run of Claude Code, so that a
       * new start reminds of what is still due.
       */
      toldDue: string[]
      /** Whether the person typed `/autocompact` with a value in this conversation. */
      choseWindow: boolean
      /**
       * The share at the last reading at or above the stop, where the week held new agents then; `null` where it held none
       * then, or once the person has written a message since.
       */
      waitsForPerson: number | null
      /** The end that was last told in this conversation, by which the next answer says whether it has moved. */
      saidEnd: SaidEnd
      /**
       * That the person heard in this conversation that no further agent is planned, with how many the plan called for in all
       * then, so that it is said again only for a plan that has grown. `null` once an end was told since.
       */
      saidNothingLeft: { session: string; planned: number } | null
      /** What the open work is reckoned by where it has measured too little itself, looked up once. */
      reckonedBy: LastWork
      /**
       * Whether Claude Code has brought a prompt of this conversation to `classic.UserPromptSubmit`. Where its built-in guard
       * loads, as on a Team or Enterprise sign-in, it passes over each `classic` event of orchestra's (docs/platform.md, D2).
       */
      hearsClassic: boolean
      /** Whether this conversation was shown the whole report of a fault. A further fault is told by its sentence alone. */
      reportShown: boolean
    }
  }
}
