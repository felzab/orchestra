// What a person reads of `remove` about the files that name the conversation of a folder.

export const heldTexts = {
  damaged: (path: string, reason: string): string =>
    `${path} stays, since it cannot be read (${reason}) and may name another work. It is in nobody's way: the next conversation that works in its folder writes it anew.`,
}
