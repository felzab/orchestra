/** What is said of files that changed while agents worked. It never says that one agent changed them. */
import { asOneLine } from '../core/order.ts'

export const outsideChangesTexts = {
  /** What stands of the names and the paths, for the coordinator and in `status` alike. */
  changed: (agents: readonly string[], paths: readonly string[]): string =>
    `changed while ${agents.map(asOneLine).join(', ')} worked: ${paths.map((path) => `\`${asOneLine(path)}\``).join(', ')}`,
  /** The line for the coordinator, after an agent's report. */
  told: (agents: readonly string[], paths: readonly string[]): string =>
    `Orchestra did not change these files itself and cannot tell who did; they ${outsideChangesTexts.changed(agents, paths)}`,
}
