// What an agent reads where a shell command that publishes is refused, behind "Orchestra refused "Bash"."

export const shellFenceTexts = {
  /** `command` is the part that publishes, as `git push`. */
  publishes: (command: string): string => `"${command}" publishes work, which an agent never does`,
}
