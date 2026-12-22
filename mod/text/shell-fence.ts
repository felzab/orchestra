// What an agent reads where a shell command is refused, behind "Orchestra refused "Bash"."

export const shellFenceTexts = {
  /** `command` is the part that publishes, as `git push`. */
  publishes: (command: string): string => `"${command}" publishes work, which an agent never does`,
  /** Behind the list of its places, where its scratch folder is one: Claude Code asks about a shell command there. */
  inScratch: 'In the scratch folder use the Write tool, since a shell command there can wait for the person',
}
