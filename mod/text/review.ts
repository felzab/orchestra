/** What the coordinator reads where `review` is called. */
export const reviewTexts = {
  // The fields
  stage:
    'slice: one piece of work before it lands. whole: everything the session changed, together. exercise: somebody uses what was built. final: the whole work at its end.',
  item: 'The item of the plan that is read, for a slice, and for an exercise of work that has not landed. Beside "end", the one whose stage is closed.',
  span: 'What is read in place of the change of the session or the item.',
  range: 'The range of commits, as git takes it.',
  paths: 'Those of its paths that are read. Left out, all are.',
  face: 'Whether a person sees what it changes.',
  flows: 'The names of the flows that run through it.',
  fix: 'The agent that mended what this stage found, or the commit that did: its readers then read that fix alone.',
  end: 'Closes each open stage of this kind whose readers have all reported and been judged.',

  // A call that is refused, each a clause in lower case without a full stop
  itemMissing: '"item" or "span" is missing, one of which the stage "slice" needs',
  foreign: (field: string, stage: string): string => `"${field}" is no field of the stage "${stage}"`,
  /** `field` closes the stage or names a fix, and `beside` is another field that was given. */
  notBeside: (field: string, beside: string): string => `"${field}" and "${beside}" exclude each other`,
}
