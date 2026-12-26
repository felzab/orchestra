// What is read where a shell command is refused, or a script that is written, behind "Orchestra refused "Bash"."

export const shellFenceTexts = {
  /** `command` is the part that publishes, as `git push`. */
  publishes: (command: string): string => `"${command}" publishes work, which an agent never does`,
  /** Behind the list of its places, where its scratch folder is one: Claude Code asks about a shell command there. */
  inScratch: 'In the scratch folder use the Write tool, since a shell command there can wait for the person',
}

/** The one line that opens the question to the person. It says itself what a yes risks, whoever puts it. */
const cardQuestion =
  "May programs that Claude starts for this work compute on this computer's graphics card? A fault of the card's driver can bring down the whole computer, and what is not saved is then lost."
const cardYes = 'Allow it'

export const cardTexts = {
  question: cardQuestion,
  yes: cardYes,
  /** For the coordinator and for an agent, whose question the coordinator puts. */
  refused: `This has a program compute on the graphics card, and a fault of the card's driver can bring down the person's whole computer: draw by the processor instead, in a browser with --disable-gpu, or --use-angle=swiftshader for WebGL, or draw a smaller picture. Only where what is built needs the card itself, as a game or a 3D view does, the person can allow it for this work: the coordinator asks them in a dialog, word for word, ${JSON.stringify(cardQuestion)}, with the answers "${cardYes}" and "Do not allow it", and then the same call is made again`,
}
