// The set-up: the questions of its dialogs, what the reply after them says, and the list of the values in force. The person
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
    normal: 'work is checked normally',
    quick: 'work is checked quickly',
  }),
  agentModel: (value) => `agents run on ${raised(plain(value))}`,
  faultReports: said({
    'show-first': 'faults are shown to you before anything is sent',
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
    'show-first': 'Reports of faults in orchestra: shown to you before anything is sent',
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

/** The questions with the person's own value marked. `used` is the share of the week used so far, where it is known. */
const questions: Readonly<Record<AskedName, (own: JsonValue, used: number | null) => SetUpQuestion>> = {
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
        `earlier. ${used === null ? '' : `This week ${String(used)} % is used so far. `}` +
        "At how much of the week's allowance should it stop? You can also type a number of your own, such as 98.",
      options: marked(isOffered ? offered : [...offered, other], own).map((option) =>
        used !== null && used >= Number(option.value)
          ? { ...option, description: `${option.description}${isReached}` }
          : option,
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
            'Several agents read each part and the whole, and try out what was made. It takes the longest and uses the ' +
            'most of your week.',
          value: 'thorough',
        },
        {
          label: 'Normal',
          description:
            'One agent reads each part, and one the whole where there are several. It takes longer than quick and uses ' +
            'more of your week.',
          value: 'normal',
        },
        {
          label: 'Quick',
          description:
            "Only the project's own tests run, and no other agent reads the work. It is the fastest and uses the least " +
            'of your week, but you may find a mistake yourself.',
          value: 'quick',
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
      'report the fault on GitHub, so that it gets fixed? Such a report is public and stands under your GitHub name. It ' +
      "holds version numbers, your operating system, the place of the fault in orchestra's own code and what kinds of " +
      'steps came just before it. It holds no file, no project name and nothing you wrote.',
    options: marked(
      [
        {
          label: 'Show me each one first (recommended)',
          description: 'You read it and say yes or no. Nothing is sent before that.',
          value: 'show-first',
        },
        { label: 'Never', description: 'The report stays on this computer.', value: 'never' },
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

/** What holds, as one sentence, or nothing where nothing was asked. */
const sentence = (opening: string, parts: readonly string[]): string => {
  return parts.length === 0 ? '' : raised(`${opening}${listed(parts)}.`)
}

export const setUpTexts = {
  questions,

  // The reply after the dialogs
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
    `${sentence(isChosen ? 'Nothing was changed: ' : 'I work with the careful defaults: ', parts)} ` +
    '`/orchestra:setup` changes that.',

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
  /** In its place where there are more questions than one dialog takes. */
  putFirst:
    'These questions come in two dialogs of the ask tool, since one takes four at most. Put them unchanged, with no ' +
    'other question beside them. In a chat held in another language translate them, and keep the order of the answers. ' +
    'The first dialog:',
  putSecond: 'The second dialog, right after the first was answered, with nothing in between:',
  save:
    'Hand what the person chose to `config` with "setup" at "done" and "answers". Leave out what they did not answer. ' +
    'The values, in the order of the answers:',
  values: (header: string, name: AskedName, values: readonly JsonValue[]): string =>
    `- ${header}: "${name}" is ${values.map((value) => JSON.stringify(value)).join(', ')}` +
    (name === 'usageStopPercent' ? ', or the whole number from 1 to 100 that they typed' : ''),
  saveBoth: 'Make that call once, after the second dialog, with the answers of both.',
  ifSecondClosed:
    'Where they close the second dialog, the answers of the first still count: make that call with them alone. Where ' +
    'closing it ended your turn, call `config` with "set" and these answers first thing in your next turn.',
  ifClosed:
    'Where they close the window, call nothing and do not put it again. Say this in your next reply, the list with it:',
  /** In its place where there are two dialogs. */
  ifFirstClosed:
    'Where they close the first dialog, the set-up is over: do not open the second, call nothing and put neither again. ' +
    'Say this in your next reply, the list with it:',
  say: 'Say this in your reply, the list with it:',
  ifFound:
    'Where you found a command in this conversation that checks this project or prepares a fresh copy of it, put this ' +
    'into the list, before its last line, with the command you found in place of its "none" and "once you say yes" ' +
    'behind it, and otherwise leave it out:',
  nobodyTyped: 'Nobody typed the set-up here, so ask nothing and change nothing. These values are in force:',
  notSaved:
    'The answers were not saved, since the person did not type the set-up in this turn. Where they gave you these values ' +
    'in this conversation, call config with "set"',
}
