// The values the mod keeps in `$.state`, each declared here under the plugin's name, or `claude plugin validate` fails.
// They outlive a reload of the mod. After `--resume`, `/resume`, `/branch` and `/clear` they are empty, but for the work a
// conversation holds, which comes back with its transcript. Claude Code finds this file by its place:
// https://code.claude.com/docs/en/plugins/mods/reference, "Files"

/** A line of `answers.jsonl`: what the person said, or a question of a page or a dialog that they have not answered. */
export interface Said {
  readonly at: string
  /** `agreed` is what Claude gave `open` as agreed, such as a plan they said yes to. */
  readonly by: 'prompt' | 'dialog' | 'page' | 'agreed'
  /** What a later line on the same thing repeats, such as a page's question: the last one counts. `null` for what stands alone. */
  readonly key: string | null
  /** The question, or the last lines of the reply that a prompt answers. */
  readonly question: string | null
  /**
   * Their words, or `null` where the question stands open and they have not seen it. An empty text where they closed or passed
   * over it, or where a kept one was put to them again.
   */
  readonly words: string | null
  /** Of an open question of a dialog, what it offered, each with what it means, so that it can be asked again. */
  readonly options?: readonly string[]
}

declare module 'claude-code' {
  interface PluginState {
    orchestra: {
      /** Whether this conversation is offered orchestra's tools and its agent. */
      offered: boolean
      /**
       * The work this conversation held last, `null` for none. It is kept in the transcript, so a branch has it too, which holds
       * nothing: only the work's record says which conversation does.
       */
      heldWork: string | null
      /**
       * What the person typed and answered since a typed start, or since the end of the last work, which `open` writes down. It
       * is missing where nobody typed a start in this process.
       */
      saidBefore: Said[]
      /** Whether the last page of orchestra's that was typed came from a script, so that nobody can answer a question. */
      isScripted: boolean
      /** Whether this conversation was told that another one went on with its work. */
      isReplaced: boolean
      /**
       * The person's answer in this conversation to a command of the project's file, under the SHA-256 in hex of the folder's
       * path, a line break and the command. A `yes` stands here only where it could not be stored for later conversations.
       */
      commandAnswers: StateFamily<'yes' | 'no'>
      /** The settings the set-up's first dialog had no room to ask about: the next `config` with `done` gives them out. */
      setUpRest: string[]
      /** The week, the stop and what follows after the reset, as the last message on the stop named them. */
      toldWeek: string
      /**
       * The share at the last reading at or above the stop, where the week held new agents then; `null` where it held none
       * then, or once the person has written a message since.
       */
      waitsForPerson: number | null
      /**
       * Whether Claude Code brings the prompts of this conversation to `classic.UserPromptSubmit`, missing before the first one.
       * Where its built-in guard loads, as on a Team or Enterprise sign-in, it passes over each `classic` event of orchestra's
       * (docs/platform.md, D2).
       */
      hearsClassic: boolean
    }
  }
}
