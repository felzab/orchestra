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

/** After a typed command the model's own calls count as typed, until the conversation takes the folder or hears a no. */
export interface TypedStart {
  page: 'start' | 'setup'
  /** The turn it began, or `null` until that turn has started. */
  turnId: string | null
}

declare module 'claude-code' {
  interface PluginState {
    orchestra: {
      /** Whether this conversation is offered orchestra's tools and agents. */
      offered: boolean
      /** Whether a weekly window was seen. Claude Code leaves it out between the week's reset and the next reply. */
      weekSeen: boolean
      /** The work this conversation holds or held, `null` for none. It is not set before a look for it had an answer. */
      heldWork: string | null
      typedStart: TypedStart | null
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
       * Whether an agent of orchestra's was started in this process, anew or by a message, one member for each, under
       * Claude Code's id of it, so that two starts at once each write their own. Empty after a new process, `--resume`
       * and `/clear`, as `$.state` is, so an agent that `$.agent.list()` no longer names counts as running only where this
       * conversation started it in this process. A conversation that lost the folder sets the member of each agent it
       * stopped to `false`, since it writes no record into the work then.
       */
      startedAgents: StateFamily<boolean>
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
       * the command here. A yes that is stored stands in `policies/` alone, and counts before a no.
       */
      refusedCommands: StateFamily<boolean>
    }
  }
}
