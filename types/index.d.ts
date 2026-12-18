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
  /** The conversation already held the folder: it counts in that one turn alone, as a typed `setup` always does. */
  wasHolder: boolean
}

/** `override` was called: the next refusal is passed where it may be, with this reason in the log, and uses it up. */
export interface PassOnce {
  reason: string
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
      passOnce: PassOnce | null
      /** The signatures of the faults this conversation was told of. */
      toldFaults: string[]
      /** The calls of Claude Code's that were refused to orchestra in this conversation, such as `$.env.set`. */
      refusedCalls: string[]
      /** The conversation this one has said it was replaced by. */
      toldReplacedBy: string | null
      /** The sentences this conversation was told of what the files of settings hold now and orchestra cannot take. */
      toldSettings: string[]
    }
  }
}
