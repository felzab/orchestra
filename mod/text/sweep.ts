// What `begin` and `end` say of the files of ended sessions.
import type { Unreadable } from '../core/types.ts'

export const sweepTexts = {
  stayed: (session: string, [first, ...others]: readonly Unreadable[]): string =>
    `Old working files of the session "${session}" could not be deleted: ${first?.path ?? ''}` +
    (others.length === 0 ? '' : ` and ${String(others.length)} more`) +
    ` (${first?.reason ?? ''}). Orchestra tries again the next time /orchestra:start is typed.`,
}
