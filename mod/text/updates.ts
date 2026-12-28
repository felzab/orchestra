// How the person turns on that orchestra updates itself.

const opening = 'Orchestra can update itself from now on. For that,'
const switchOn = "open Marketplaces, choose orchestra's and turn on auto-update"
const askClaude =
  'say to Claude once: "Turn on automatic updates for orchestra." Claude then sets `autoUpdate` to `true` at orchestra\'s ' +
  'marketplace under `extraKnownMarketplaces` in your Claude Code settings.'

/** By where the person writes. `either` is for where Claude Code does not say which of the two it is. */
export const updateTexts = {
  terminal: `${opening} type \`/plugin\` once, ${switchOn}.`,
  app: `${opening} ${askClaude}`,
  either: `${opening} type \`/plugin\` once in a terminal, ${switchOn}; in the desktop app, ${askClaude}`,
}
