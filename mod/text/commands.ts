// What a person, the coordinator or an agent reads where an operation is called, whichever operation it is.
import type { Caller, Refusal } from '../core/types.ts'

const closed = (text: string): string => (/[.?]$/.test(text) ? text : `${text}.`)

/**
 * What the one who called does next. An agent is told of no way past a refusal, since passing one is not its choice. What
 * it is told has to be true behind every reason, as some name the right way to do it and some none.
 */
function nextStep({ instead, isPassable }: Refusal, caller: Caller): string {
  if (caller === 'agent') {
    return ' Where this says how to do it right, do that. Otherwise leave it out, say so in your answer, and look for no way round it.'
  }
  if (caller === 'person') {
    if (instead !== null) return ` Type ${instead} instead.`
    return isPassable
      ? ' To pass it once, type /orchestra:do override reason="<why>" and then the same command again.'
      : ''
  }
  return [
    instead === null ? '' : ` The person can type ${instead}.`,
    isPassable ? ' If the person agrees, call "override" with the reason, and then this operation again.' : '',
  ].join('')
}

/** One field of an operation, as its list for the person shows it. */
interface Field {
  readonly name: string
  readonly takes: string
  readonly isJson: boolean
  readonly isRequired: boolean
  readonly description: string
}

const withoutOrchestra =
  'Whatever orchestra does by itself Claude can also do by hand, and it says at the end what was not recorded. What was ' +
  'refused stays refused, and what is for the person alone stays theirs.'

export const commandStrings = {
  /** What the person is shown where a call of the model's passed a refusal. */
  passedOnce: (operation: string, refusal: string, reason: string): string =>
    `Claude called "${operation}", and a refusal of it was passed, once. The refusal: ${closed(refusal)} The reason given for the pass: ${JSON.stringify(reason)}.`,

  // What is listed
  operations: 'These are the operations of orchestra. Type "/orchestra:do <operation> ?" to see the fields of one.',
  operation: (name: string, summary: string): string => `- ${name}: ${summary}`,
  noFields: 'It takes no fields.',
  fields: `Its fields, each typed as name=value, and a list as name='["one", "two"]':`,
  field: ({ name, takes, isJson, isRequired, description }: Field): string =>
    [
      `- ${name}${isRequired ? ' (required)' : ''}: ${takes}${isJson ? ', typed as JSON in single quotes, with \\n for a line break' : ''}`,
      ...(description === '' ? [] : [description]),
    ].join('. '),

  // A call that does not run
  /** Without the word that was typed, since somebody may have put a secret there. */
  unknownOperation: 'Orchestra has no such operation; type /orchestra:do to see those it has.',
  malformed: (operation: string, reason: string, caller: Caller): string =>
    `"${operation}" did not run, and nothing was changed: ${closed(reason)}` +
    (caller === 'person' ? ` Type "/orchestra:do ${operation} ?" to see its fields.` : ''),
  refused: (operation: string, refusal: Refusal, caller: Caller): string =>
    `Orchestra refused "${operation}". ${closed(refusal.reason)}${nextStep(refusal, caller)}`,
  isForPerson: 'Only the person may call it',
  isForCoordinator: 'Only the main conversation and the person may call it',
  /** Where the conversation went to another work between the judging of a call and its pass. */
  workMoved: (work: string): string =>
    `The call was judged on the work "${work}", which this conversation no longer holds, so nothing was done. Make the same call again`,

  // A fault
  /** `told` is the sentence on the fault, which need not name the operation: a held file or a refused call is none. */
  broke: (operation: string, told: string, step: string | null): string =>
    [
      `"${operation}" did not finish. ${told}`,
      ...(step === null ? [] : [`It broke at this step: ${closed(step)}`]),
      `Make the same call once more. If it breaks again, the work goes on without it. ${withoutOrchestra}`,
    ].join('\n'),
  /** Where orchestra did not load, the pages of `start` and `status` say the same. */
  withoutOrchestra,
  sectionLeftOut: (name: string, told: string): string => `The part "${name}" broke and is left out. ${told}`,
}
