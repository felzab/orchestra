// What a model reads of the operation `config`: what its fields take, and how its work is done by hand.

/** Where each setting is described. */
const configPage = 'https://github.com/felzab/orchestra/blob/main/docs/configuration.md'

export const configTexts = {
  set: `The names and their new values, such as {"keepWorkingFilesDays": 30}; null gives a default back. ${configPage} says what each is for. Say in your reply what each value was and what it is now.`,
  setup: 'For the set-up: questions gives what to ask the person, and done saves their answers.',
  answers:
    'With setup at done, what the person chose in the dialog just answered, by the names and values of "set"; leave out what they did ' +
    'not answer.',
  project:
    "The project's commands the person has said yes to, each as it was named to them, in the entries gate, land.steps and " +
    "tree.setup as \"set\" takes them: they are saved and committed in the project's file, and nobody is asked again. " +
    'Of a list give only the entries they agreed to; the others stay in the file.',
  words:
    'With project, the yes they gave after each command was named to them, or in the request where they named the command ' +
    'themselves as it stands, in their own words. Any other yes given before that covers no command: write the commands ' +
    'with "set" instead, and orchestra shows each to the person at once, and commits them after a yes. Where the person is ' +
    'away it shows them before the first one runs; once they have said yes there, make this call without "words", which commits them. Leave it out too where they said yes in an earlier session.',

  oneAlone: 'only one of "set", "setup" and "project" is taken in one call',
  answersAlone: '"answers" is taken only with "setup" at done',
  wordsAlone: '"words" is taken only with "project"',

  byHand: [
    `Read what is set in my-settings.json, in orchestra's data folder, and in the project's .claude/orchestra/config.json. ${configPage} says where the first lies, which value counts, and lists every setting with its default.`,
    "Change one of the person's values in my-settings.json with the Edit tool, once they have said so. Keep a value they named also where it is the default.",
    "For the set-up, ask the person how the weekly stop, how thoroughly work is checked, fault reports, pages and, where they typed `/orchestra:setup`, going on after the weekly reset and the model of the agents are to be, and write their answers into that file beside what stands there. Only where the file is missing and they answered nothing, make it with an empty object in it.",
    "Change one of the project's values in .claude/orchestra/config.json. Commit that file alone, once the person has said yes to its commands, and not where Git ignores it.",
  ],
}
