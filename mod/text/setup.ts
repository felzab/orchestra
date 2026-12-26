// The set-up: the questions of its dialogs, what is said after them, and the list of the values in force. The person
// reads all of it but the sentences under "For the coordinator".
import type { EntryName } from '../core/config.ts'
import { asOneLine } from '../core/order.ts'
import type { JsonValue } from '../core/types.ts'
import { listed } from './stop.ts'

/** The entries the set-up asks about, in the order of its questions: first how the work goes, then the rest. */
export const askable = [
  'usageStopPercent',
  'continueAfterReset',
  'thoroughness',
  'agentModel',
  'faultReports',
  'publishPages',
] as const satisfies readonly EntryName[]
export type AskedName = (typeof askable)[number]

interface SetUpQuestion {
  /** The ask tool takes 12 characters at most. */
  readonly header: string
  readonly question: string
  readonly options: readonly { readonly label: string; readonly description: string; readonly value: JsonValue }[]
}

const now = ' (now)'

const plain = (value: JsonValue): string => (typeof value === 'string' ? value : JSON.stringify(value))

/** Each command in backticks, of one text or of a list of steps. */
function commands(value: JsonValue): string {
  const steps = Array.isArray(value) ? value.map((step: { readonly command: string }) => step.command) : [value]
  const named = steps.filter((step) => typeof step === 'string').map((step) => `\`${asOneLine(step)}\``)
  return named.length === 0 ? 'none' : named.join(', ')
}

const ofCommands =
  (label: string) =>
  (value: JsonValue): string =>
    `${label}: ${commands(value)}`

/** What a word of a setting means. A word that is missing here is shown as it is. */
const said =
  (words: Readonly<Record<string, string>>) =>
  (value: JsonValue): string =>
    words[plain(value)] ?? plain(value)

/** With its first letter in upper case. */
const raised = (text: string): string => `${text.slice(0, 1).toUpperCase()}${text.slice(1)}`

const holds: Readonly<Record<AskedName, (value: JsonValue) => string>> = {
  usageStopPercent: (value) => `new work stops once ${plain(value)} % of the week's allowance is used`,
  continueAfterReset: said({
    true: 'work held back by the weekly stop goes on by itself after the reset',
    false: 'work held back by the weekly stop waits for you after the reset',
  }),
  thoroughness: said({
    auto: 'Claude chooses how thoroughly each piece of work is checked',
    thorough: 'work is checked thoroughly',
    simple: 'one other agent checks each piece of work',
  }),
  agentModel: (value) => `agents run on ${raised(plain(value))}`,
  faultReports: said({
    'show-first': 'reports of faults go out only if you send them',
    never: 'reports of faults stay on this computer',
  }),
  publishPages: said({
    always: 'pages go to your Claude account',
    ask: 'you are asked about each page',
    never: 'pages stay files',
  }),
}

/** The line of each entry in the list, or `null` where there is nothing to say of its value. */
const lines: Readonly<Record<EntryName, (value: JsonValue) => string | null>> = {
  usageStopPercent: (value) => `Weekly stop: ${plain(value)} % of the week's allowance`,
  continueAfterReset: said({
    true: 'Work held at the weekly stop: goes on by itself after the weekly reset, where that is at most 24 hours away',
    false: 'Work held at the weekly stop: waits for you after the weekly reset',
  }),
  faultReports: said({
    'show-first': 'Reports of faults in orchestra: shown to you, and only you can send them',
    never: 'Reports of faults in orchestra: stay on this computer',
  }),
  publishPages: said({
    always: 'Pages: go to your Claude account',
    ask: 'Pages: you are asked about each',
    never: 'Pages: stay files on this computer',
  }),
  thoroughness: (value) =>
    `How thoroughly work is checked: ${value === 'auto' ? 'Claude chooses for each piece of work' : plain(value)}`,
  reviewFixRounds: (value) => `Rounds of fixes before I ask you: ${plain(value)}`,
  agentModel: (value) => `Agents run on: ${raised(plain(value))}`,
  searchTimeLimitSeconds: (value) => `Searches are stopped after: ${plain(value)} seconds`,
  keepWorkingFilesDays: (value) => `Working files, and Git branches with discarded work, are kept for: ${plain(value)} days`,
  // Without a known branch the folder may have no Git at all, and nothing has explained Git by then.
  base: (value) => (value === null ? null : `Sessions start from the Git branch: ${asOneLine(plain(value))}`),
  gate: ofCommands("The project's own check"),
  'land.steps': ofCommands("Run before an agent's work is merged"),
  'tree.setup': ofCommands('Prepares a fresh copy of the project'),
}

const isUsed = (percent: number): string => `New work stops once ${String(percent)} % is used.`

const isReached = ' That much is used already, so no new agent would start until the week ends.'

/** The questions with the person's own value marked. `used` is the share of the week used so far. */
const questions: Readonly<Record<AskedName, (own: JsonValue, used: number) => SetUpQuestion>> = {
  usageStopPercent: (own, used) => {
    const offered = [
      { label: '95 %, fits Ultra', description: "New work stops once 95 % of the week's allowance is used.", value: 95 },
      { label: '90 %, fits Max', description: isUsed(90), value: 90 },
      {
        label: '80 %, fits Pro, or if you are not sure',
        description: 'The careful figure. You can change it at any time.',
        value: 80,
      },
    ]
    const other = { label: `${plain(own)} %`, description: isUsed(Number(own)), value: Number(own) }
    const isOffered = offered.some(({ value }) => value === own)
    return {
      header: 'Week',
      question:
        "The weekly stop. Orchestra can work for hours and use up your week's allowance. So it stops starting new work a " +
        'little before the allowance is used up, and lets what is running finish. On a smaller plan it has to stop ' +
        `earlier. This week ${String(used)} % is used so far. ` +
        "At how much of the week's allowance should it stop? You can also type a number of your own, such as 98.",
      options: marked(isOffered ? offered : [...offered, other], own).map((option) =>
        used >= Number(option.value) ? { ...option, description: `${option.description}${isReached}` } : option,
      ),
    }
  },
  continueAfterReset: (own) => ({
    header: 'Reset',
    question:
      'After the weekly reset. When the weekly stop holds work back, the rest can go on once your new week begins. For ' +
      'example, the stop comes on Monday evening with two tasks left, and your new week begins on Tuesday morning. ' +
      'Should orchestra then go on with the two tasks by itself, or wait until you write? It can go on by itself only ' +
      'where the reset is at most 24 hours away, this computer stays on and the conversation stays open.',
    options: marked(
      [
        {
          label: 'Wait for me',
          description: 'Nothing of the new week is used before you write. One message is enough, and the work goes on.',
          value: false,
        },
        {
          label: 'Go on by itself',
          description: 'The work can be done when you come back, and it has then used a part of your new week.',
          value: true,
        },
      ],
      own,
    ),
  }),
  thoroughness: (own) => ({
    header: 'Checking',
    question:
      'How thoroughly work is checked. Before a piece of work counts as done, other agents can read it and try it out to ' +
      "find mistakes. The more they check, the longer it takes and the more of your week's allowance it uses. For " +
      'example, a new word on a button needs little checking, and a change to who may sign in needs a lot. How ' +
      'thoroughly should work be checked where you say nothing else?',
    options: marked(
      [
        {
          label: 'Claude chooses (recommended)',
          description:
            'Little where a mistake is harmless and shows at once, a lot where it could do damage. Claude tells you ' +
            'before the work begins, and you can change it.',
          value: 'auto',
        },
        {
          label: 'Thorough',
          description:
            'A second agent also tries to make the worst mistake happen. Large work goes by a plan, and several agents ' +
            'read each part and the whole. It takes the longest and uses the most of your week.',
          value: 'thorough',
        },
        {
          label: 'Simple',
          description:
            'One agent that built none of it checks all of it once, and once more what was mended. It is faster and uses ' +
            'less of your week.',
          value: 'simple',
        },
      ],
      own,
    ),
  }),
  agentModel: (own) => ({
    header: 'Model',
    question:
      'The model of the agents. Orchestra hands parts of the work to agents, which are further Claudes that work beside ' +
      'this conversation. Claude comes in several models, and some are better at hard work than others. For example, one ' +
      'agent builds a page while another looks for mistakes in it, and both run on the model you choose here. The model ' +
      'of this conversation stays as it is. Which one should the agents run on?',
    options: marked(
      [
        {
          label: 'Opus (recommended)',
          description: 'Good at long and difficult work, which is most of what agents do. Orchestra is made for it.',
          value: 'opus',
        },
        {
          label: 'Sonnet',
          description: 'For lighter, clearly described tasks. Choose it where your account may not use Opus.',
          value: 'sonnet',
        },
        {
          label: 'Haiku',
          description: 'The fast one, for simple tasks. Much of what agents do here is harder than that.',
          value: 'haiku',
        },
        {
          label: 'Fable',
          description:
            "The most capable, for the hardest work. On some plans it is not part of the week's allowance and is paid " +
            'for on top, so look at your plan first.',
          value: 'fable',
        },
      ],
      own,
    ),
  }),
  faultReports: (own) => ({
    header: 'Faults',
    question:
      'Fault reports. Sometimes a part of orchestra breaks, mostly after an update of Claude Code. May orchestra then ' +
      'show you a finished report with a link, so that you can send it on GitHub and the fault gets fixed? Such a report ' +
      'is public and stands under your GitHub name. It holds version numbers, your operating system and the place of the ' +
      "fault in orchestra's own code. It holds no file, no project name and nothing you wrote.",
    options: marked(
      [
        {
          label: 'Show me each one first (recommended)',
          description: 'You read it, and it is published only if you send it yourself.',
          value: 'show-first',
        },
        {
          label: 'Never',
          description: 'You are told of the fault alone, and the report stays on this computer.',
          value: 'never',
        },
      ],
      own,
    ),
  }),
  publishPages: (own) => ({
    header: 'Pages',
    question:
      'Pages. Some things are easier to judge by looking than by reading, for example two versions of a screen. ' +
      'Orchestra then builds a page. May it put the page on your Claude account, so that you can open it on your phone? ' +
      "It is stored on Anthropic's servers, and only you see it unless you share it. A page can hold pictures of your " +
      'screens, with whatever they show at that moment.',
    options: marked(
      [
        {
          label: 'Yes (recommended)',
          description: 'Every such page opens on your phone and your computer.',
          value: 'always',
        },
        { label: 'Ask me each time', description: 'You decide page by page.', value: 'ask' },
        {
          label: 'No',
          description: 'The page stays a file on this computer, so you may not be able to see it on your phone.',
          value: 'never',
        },
      ],
      own,
    ),
  }),
}

const marked = (options: SetUpQuestion['options'], own: JsonValue): SetUpQuestion['options'] =>
  options.map((option) => (option.value === own ? { ...option, label: `${option.label}${now}` } : option))

const changesThat = '`/orchestra:setup` changes that.'

/** Behind a set-up in a start, whose next words to the person mostly stand in a dialog. */
const inNext =
  'What you write before a dialog may not reach the person. So open the first question of your next dialog with this, ' +
  'or your next message to them where that comes first:'

/** What holds, as one sentence, or nothing where nothing was asked. */
const sentence = (opening: string, parts: readonly string[]): string => {
  return parts.length === 0 ? '' : raised(`${opening}${listed(parts)}.`)
}

export const setUpTexts = {
  questions,

  // What is said after the dialogs
  holds,
  noLimit: 'I cannot read a limit on this account, so nothing stops by itself.',
  isSetUp: 'Orchestra is set up.',
  answered: (parts: readonly string[]): string => sentence('', parts),
  /** For an answer that a ruling with this reach comes before. */
  outranked: (chosen: string, reach: 'session' | 'work', inForce: string): string =>
    `Your choice is saved: ${chosen}. It counts once what you said for this ${reach} alone has ended; until then ${inForce}.`,
  /** The person sees it beside the reply, since the model need not tell what it saved. */
  saved: (parts: readonly string[]): string => `Saved from the set-up: ${listed(parts)}.`,
  closed: (parts: readonly string[], isChosen: boolean): string =>
    `${sentence(isChosen ? 'Nothing was changed: ' : 'I work with the careful defaults: ', parts)} ${changesThat}`,
  changesThat,

  // The list, under the headings of mod/text/config-setup.ts
  lines,
  /** In place of the weekly stop's line where the account has no weekly figure. It names no share, since none counts. */
  noStop: 'Weekly stop: none, since no limit can be read on this account',
  inOwnWords:
    'If you want anything else changed, just tell me. In another conversation, type `/orchestra:setup` and your wish ' +
    'behind it, for example `/orchestra:setup keep working files for 30 days`.',

  // For the coordinator
  due:
    'The set-up is due, since the person has not seen its questions on this computer yet. Put them before you ' +
    'call `open` or send out an agent, also where you ask nothing else: call `config` with "setup" at "questions".',
  onceMore: "The share of the week's allowance is not known yet. Call `config` once more in the same way, and it is.",
  put:
    'Put these questions unchanged into one dialog of the ask tool, with no other question beside them. In a chat held in ' +
    'another language translate them, and keep the order of the answers:',
  save:
    'Hand what the person chose to `config` with "setup" at "done" and "answers". Leave out what they did not answer. ' +
    'The values, in the order of the answers:',
  values: (header: string, name: AskedName, values: readonly JsonValue[]): string =>
    `- ${header}: "${name}" is ${values.map((value) => JSON.stringify(value)).join(', ')}` +
    (name === 'usageStopPercent' ? ', or the whole number from 1 to 100 that they typed' : ''),
  /** Behind the first dialog, where one does not take every question. */
  isFirst:
    'More questions apply than one dialog takes. So make that call right after the dialog, also where they answered none: ' +
    'it saves these answers and gives you a second dialog with the other questions.',
  isSecond: 'The answers of the first dialog are saved. The other questions follow at once, before anything else.',
  /** For what the person has to hear of the first dialog's answers, whatever comes of the second. */
  sayLater: (words: string): string =>
    `After the second dialog, answered or closed, say this too beside what you have to say then: ${words}`,
  /** `isInStart` is of a set-up that a start put first, and not of one the person typed. */
  ifClosed: (isInStart: boolean): string =>
    'Where they close the window, call nothing and do not put it again. ' +
    (isInStart ? inNext : 'Say this in your next reply, the list with it:'),
  say: (isInStart: boolean): string => (isInStart ? inNext : 'Say this in your reply, the list with it:'),
  ifFound:
    'Leave this part out, unless you found a command in this conversation that checks this project or prepares a fresh ' +
    'copy of it. Where you did, put the part into the list, before its last line, with the command you found in place of ' +
    'its "none" and "once you say yes" behind it:',
  nobodyTyped: 'Nobody typed the set-up here, so ask nothing and change nothing. These values are in force:',
  notSaved:
    'The answers were not saved, since the person did not type the set-up in this turn. Where they gave you these values ' +
    'in this conversation, call config with "set"',
}
