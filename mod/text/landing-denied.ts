// What is read where a landing changes a path the person keeps from Claude.

export const landingDeniedTexts = {
  denied: (paths: readonly string[]): string =>
    `The person's settings forbid Claude to change ${paths.map((path) => JSON.stringify(path)).join(', ')}, and this ` +
    `work changes ${paths.length === 1 ? 'it' : 'them'}, so it was not landed. It can land by the same call once the ` +
    `agent has put ${paths.length === 1 ? 'that file' : 'each of these files'} back as it stands on the session's ` +
    'branch in Git',
}
