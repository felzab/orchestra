/** What `land` answers. Each text that ends a call says what is left as it was, and what to do. */
import { mostNamed } from './land-steps.ts'

const listed = (lines: readonly string[]): string => lines.map((line) => `- ${line}`).join('\n')

/** The first of the paths and how many more there are. */
const listedPaths = (paths: readonly string[]): string =>
  listed(paths.slice(0, mostNamed)) +
  (paths.length > mostNamed ? `\n- and ${String(paths.length - mostNamed)} more` : '')

export const landTexts = {
  undeclared: (item: string, paths: readonly string[]): string =>
    `It also changed these files, which the plan does not name for ${item}:\n${listedPaths(paths)}`,
}
