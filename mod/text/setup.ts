// The set-up: the questions of its window, what the reply after it says, and the list of the values in force. The person
// reads all of it but the sentences under "For the coordinator".
import type { EntryName } from '../core/config.ts'
import { asOneLine } from '../core/order.ts'
import type { JsonValue } from '../core/types.ts'

/** The entries the window asks about. */
export type AskedName = 'usageStopPercent' | 'faultReports' | 'publishPages'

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

/** `a`, `a and b`, or `a, b, and c`. */
function joined(parts: readonly string[]): string {
  if (parts.length < 3) return parts.join(' and ')
  return `${parts.slice(0, -1).join(', ')}, and ${parts.at(-1) ?? ''}`
}

const holds: Readonly<Record<AskedName, (value: JsonValue) => string>> = {
  usageStopPercent: (value) => `new work stops once ${plain(value)} % of the week's allowance is used`,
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

const lines: Readonly<Record<EntryName, (value: JsonValue) => string>> = {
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
  fixFindings: said({
    'in-session': 'Problems found: fixed in the same session',
    ask: 'Problems found: the important ones are fixed, and you are asked about the rest',
    'important-only': 'Problems found: the important ones are fixed, and the rest is written down for later',
  }),
  strongestModelFor: said({
    nothing: 'Strongest model used for: nothing',
    'plans-and-designs': 'Strongest model used for: plans and designs',
    'plans-designs-and-riskiest-review': 'Strongest model used for: plans, designs and the riskiest review',
  }),
  agentModel: (value) => `Agents run on: ${raised(plain(value))}`,
  searchTimeLimitSeconds: (value) => `Searches are stopped after: ${plain(value)} seconds`,
  keepWorkingFilesDays: (value) => `Working files, and Git branches with discarded work, are kept for: ${plain(value)} days`,
  base: (value) => `Sessions start from the Git branch: ${value === null ? 'none is known' : asOneLine(plain(value))}`,
  gate: ofCommands("The project's own check"),
  'land.steps': ofCommands("Run before an agent's work is merged"),
  'tree.setup': ofCommands('Prepares a fresh copy of the project'),
}

const isUsed = (percent: number): string => `New work stops once ${String(percent)} % is used.`

/** The questions with the person's own value marked. */
const questions: Readonly<Record<AskedName, (own: JsonValue) => SetUpQuestion>> = {
  usageStopPercent: (own) => {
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
        "earlier. At how much of the week's allowance should it stop? You can also type a number of your own, such as 98.",
      options: marked(isOffered ? offered : [...offered, other], own),
    }
  },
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
  return parts.length === 0 ? '' : raised(`${opening}${joined(parts)}.`)
}

export const setUpTexts = {
  questions,

  // The reply after the window
  holds,
  noLimit: 'I cannot read a limit on this account, so nothing stops by itself.',
  isSetUp: 'Orchestra is set up.',
  answered: (parts: readonly string[]): string => sentence('', parts),
  /** For an answer that a ruling with this reach comes before. */
  outranked: (chosen: string, reach: 'session' | 'work', inForce: string): string =>
    `Your choice is saved: ${chosen}. It counts once what you said for this ${reach} alone has ended; until then ${inForce}.`,
  /** The person sees it beside the reply, since the model need not tell what it saved. */
  saved: (parts: readonly string[]): string => `Saved from the set-up window: ${joined(parts)}.`,
  closed: (parts: readonly string[], isChosen: boolean): string =>
    `${sentence(isChosen ? 'Nothing was changed: ' : 'I work with the careful defaults: ', parts)} ` +
    '`/orchestra:setup` changes that.',

  // The list, under the headings of mod/text/config-setup.ts
  lines,
  /** In place of the weekly stop's line where the account has no weekly figure. It names no share, since none counts. */
  noStop: 'Weekly stop: none, since no limit can be read on this account',
  inOwnWords:
    'To change a setting, type `/orchestra:setup` and your wish behind it, in any conversation, for example ' +
    '`/orchestra:setup keep working files for 30 days`. In a conversation where orchestra works, just say it.',

  // For the coordinator
  due:
    'The set-up is due, since the person has not seen its window on this computer yet. Put it before you ' +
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
  ifClosed:
    'Where they close the window, call nothing and do not put it again. Say this in your next reply, the list with it:',
  noWindow: 'No question applies here, so open no window. Say this in your reply, the list with it:',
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
