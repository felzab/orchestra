// What the model reads of a command that only read or searched and reached its limit.

export const searchTexts = {
  stopped: (seconds: number): string =>
    `The command only reads and was stopped after ${String(seconds)} seconds, so its output is not complete. Read or search less, or give this one command more time with \`timeout\`.`,
}
