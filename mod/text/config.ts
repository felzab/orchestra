// What a model reads of the operation `config`: what its fields take.

/** Where each setting is described. */
const configPage = 'https://github.com/felzab/orchestra/blob/main/docs/configuration.md'

export const configTexts = {
  set: `The names and their new values, such as {"keepWorkingFilesDays": 30}; null gives a default back. ${configPage} says what each is for. Say in your reply what each value was and what it is now. A command in gate or tree.setup is committed at once and runs once the person has said yes to it in a dialog, which orchestra opens itself.`,
  setup: 'For the set-up: questions gives what to ask the person, and done saves their answers.',
  answers:
    'With setup at done, what the person chose in the dialog just answered, by the names and values of "set"; leave out what they did ' +
    'not answer.',

  oneAlone: 'only one of "set" and "setup" is taken in one call',
  answersAlone: '"answers" is taken only with "setup" at done',
}
