// What is said of the settings: the questions of the set-up, a change of one, and the list of the values in force. The person
// reads the questions, what holds, and the line on a change; Claude reads the rest.
import { asOneLine, onOneLine } from '../core/one-line.ts'
import type { PersonSettings, SettingName } from '../core/settings.ts'
import type { JsonValue } from '../core/types.ts'
import { projectFile } from './gate.ts'

export type PersonSetting = keyof PersonSettings

interface SetUpQuestion {
  /** The ask tool takes 12 characters at most. */
  readonly header: string
  readonly question: string
  readonly options: readonly { readonly label: string; readonly description: string; readonly value: JsonValue }[]
}

const plain = (value: JsonValue): string => (typeof value === 'string' ? value : JSON.stringify(value))

/** What a word of a setting means. A word that is missing here is shown as it is. */
const said =
  (words: Readonly<Record<string, string>>) =>
  (value: JsonValue): string =>
    words[plain(value)] ?? plain(value)

/** With its first letter in upper case. */
const raised = (text: string): string => `${text.slice(0, 1).toUpperCase()}${text.slice(1)}`

/** What holds by a value, as a part of a sentence. */
const holds: Readonly<Record<PersonSetting, (value: JsonValue) => string>> = {
  usageStopPercent: (value) => `no new work begins once ${plain(value)} % of your weekly limit is used`,
  continueAfterReset: said({
    true: 'work held back by the weekly stop goes on by itself once the limit starts anew',
    false: 'work held back by the weekly stop waits for you',
  }),
  thoroughness: said({
    auto: 'Claude chooses how thoroughly work is checked',
    thorough: 'work is checked thoroughly',
    simple: 'one fresh agent checks the work and two check a large one',
  }),
  agentModel: (value) => `agents use ${raised(plain(value))}`,
  faultReports: said({
    'show-first': 'fault reports go out only if you send them',
    never: 'fault reports stay on this computer',
  }),
  publishPages: said({
    always: 'pages go to your Claude account',
    ask: 'you are asked about each page',
    never: 'pages stay files on this computer',
  }),
}

const isUsed = (percent: number): string => `No new work begins once ${String(percent)} % is used.`

const isReached = ' That much is used already, so no new work would begin until the limit starts anew.'

/** The questions with the value in force marked. `used` is the share of the week used so far. */
const questions: Readonly<Record<PersonSetting, (own: JsonValue, used: number) => SetUpQuestion>> = {
  usageStopPercent: (own, used) => {
    const offered = [
      { label: '95 %, fits Ultra', description: 'No new work begins once 95 % of your weekly limit is used.', value: 95 },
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
        'The weekly stop. Your Claude plan has a weekly limit, which you find under Settings > Usage. Orchestra can work ' +
        'for hours, so a little before the limit it begins nothing new: agents at work finish, and what Claude builds ' +
        `itself is saved and waits. Nothing you have is lost by that. This week ${String(used)} % is used so far. At how many ` +
        'percent should it stop? You can also type a number of your own, such as 98.',
      options: marked(isOffered ? offered : [...offered, other], own).map((option) =>
        used >= Number(option.value) ? { ...option, description: `${option.description}${isReached}` } : option,
      ),
    }
  },
  continueAfterReset: (own) => ({
    header: 'Reset',
    question:
      "When the weekly limit starts anew. That happens once a week, at a time of your account's own, and work that the " +
      'weekly stop held back can then go on. For example, the stop comes on Monday evening with two tasks left, and your ' +
      'limit starts anew on Tuesday morning. Should orchestra then go on with the two tasks by itself, or wait until you ' +
      'write? It can go on by itself only if you leave this computer on and this conversation open, and only if the ' +
      'limit starts anew within 24 hours.',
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
      'How thoroughly work is checked. Before a piece of work counts as done, other agents, which are further copies of ' +
      'Claude working in the background, can read it and try it out to find mistakes. The more they check, the longer it ' +
      'takes and the more of your weekly limit it uses. For example, a notice for the door needs little checking, and the ' +
      'total of an invoice needs a lot. How thoroughly should work be checked where you say nothing else?',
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
            'A second agent also looks for the one mistake that would do the most harm. It takes longer and uses more ' +
            'of your weekly limit.',
          value: 'thorough',
        },
        {
          label: 'Simple',
          description:
            'One agent that made none of it checks all of it once, and once more what was corrected. It is faster and uses ' +
            'less of your weekly limit.',
          value: 'simple',
        },
      ],
      own,
    ),
  }),
  agentModel: (own) => ({
    header: 'Model',
    question:
      'The model of the agents. Orchestra has the work checked by agents, the further copies of Claude that work in the ' +
      'background. Claude comes in several models, and some are better at hard work than others. For example, Claude makes ' +
      'a page in this conversation, and an agent looks for mistakes in it with the model you choose here. The model of ' +
      'this conversation stays as it is. Which one should the agents use?',
    options: marked(
      [
        {
          label: 'Opus (recommended)',
          description: 'Good at long and difficult work, which is most of what agents do. Orchestra is made for it.',
          value: 'opus',
        },
        {
          label: 'Sonnet',
          description: 'For lighter, clearly described tasks. Choose it if Claude has told you that your account may not use Opus.',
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
            'The most capable, for the hardest work. On some plans it is not part of the weekly limit and is paid for on ' +
            'top, so check first what your plan includes.',
          value: 'fable',
        },
      ],
      own,
    ),
  }),
  faultReports: (own) => ({
    header: 'Reports',
    question:
      'Fault reports. If a part of orchestra breaks, mostly after an update of Claude Code, it can write a report for the ' +
      'people who make it. Do you want to see such a report, so that you can send it yourself? You send it on GitHub, a ' +
      'public website for programs, and need an account there. Without one, choose "Never". The report is public and ' +
      'stands under your GitHub name. It holds version numbers, your operating system and the place of the fault in ' +
      "orchestra's own code. It holds no file, no project name and nothing you wrote.",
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
  options.map((option) => (option.value === own ? { ...option, label: `${option.label} (current setting)` } : option))

const listed = (parts: readonly string[]): string =>
  parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} and ${parts.slice(-1).join('')}`

/** A value on one line, since a project could word a line of ours in a text of several. */
const shown = (value: JsonValue): string => {
  if (value === null) return 'none'
  return typeof value === 'string' ? asOneLine(value) : onOneLine(value)
}

export const setUpTexts = {
  questions,

  due:
    'The set-up is due, since the person has not seen its questions on this computer yet. Put them before you call `open` or ' +
    'send out an agent, also where you ask nothing else: call `config` with "setup" at "questions".',
  onceMore: 'How much of the weekly limit is used is not known yet. Call `config` once more in the same way, and it is.',

  put:
    'Put these questions unchanged into one dialog of the ask tool, with no other question beside them. In a chat held in ' +
    'another language translate them, addressing the person as they address you, and keep the order of the answers:',
  /** In front of the first question, for a person who came with a work and not for the set-up. */
  opening:
    'First a few questions about orchestra itself. They come only once, and you can change every answer later. Then your ' +
    'own work goes on.\n\n',
  /** In front of the first question of a second dialog, which holds `count`. */
  lastOnes: (count: number): string => `${count === 1 ? 'One last question' : 'The last questions'} about orchestra.\n\n`,
  save:
    'Hand what the person chose to `config` with "setup" at "done", in "set". Leave out what they did not answer. The values, ' +
    'in the order of the answers:',
  values: (header: string, name: PersonSetting, values: readonly JsonValue[]): string =>
    `- ${header}: "${name}" is ${values.map((value) => JSON.stringify(value)).join(', ')}` +
    (name === 'usageStopPercent' ? ', or the whole number from 1 to 100 that they typed' : ''),
  /** Behind the first dialog, where one does not take every question. */
  isFirst:
    'More questions apply than one dialog takes. So make that call right after the dialog, also where they answered none: ' +
    'it saves these answers and gives you a second dialog with the other questions.',
  isSecond: 'The answers of the first dialog are saved. The other questions follow at once, before anything else.',
  ifClosed: 'Where they close the window, call nothing and do not put it again.',
  say:
    'Open your next message to the person with this, as a paragraph of its own. Where a dialog of yours comes first, open its ' +
    'first question with it, since what you write before a dialog may not reach them:',
  noLimit: 'I cannot read a limit on this account, so nothing stops by itself.',
  holds: (parts: readonly string[]): string => `Orchestra is set up: ${listed(parts)}. To change any of it, type \`/orchestra:setup\`.`,
  part: (name: PersonSetting, value: JsonValue): string => holds[name](value),
}

export const configTexts = {
  set:
    'The settings and their new values, such as {"usageStopPercent": 90}; null gives a default back. Say in your reply what each ' +
    'value was and what it is now. A `gate` is one command, and orchestra asks the person itself before it first runs.',
  setup: 'For the set-up: `questions` gives what to ask the person, and `done` saves in `set` what they chose.',
  forThisWork: 'True where they said it for this work alone: it takes usageStopPercent and continueAfterReset.',

  heading: 'The settings in force:',
  line: (name: SettingName, value: JsonValue): string => `${name}: ${shown(value)}`,
  forWork: (name: SettingName, value: JsonValue): string => `${name}: ${shown(value)}, for this work alone`,

  changed: (name: SettingName, old: JsonValue, now: JsonValue): string => `${name}: was ${shown(old)}, is now ${shown(now)}`,
  /** Behind `changed`, where it was said for the work alone. */
  whileOpen: ', for this work alone',
  /** Behind `changed`, where a word for the work comes before it. */
  outranked: (inForce: JsonValue): string => `, but ${shown(inForce)} stays in force for this work, since they said it for this work alone`,
  /** What the person is shown of a change. */
  byClaude: (line: string): string => `Claude changed a setting of orchestra's. ${line}`,

  notForWork: 'Only usageStopPercent and continueAfterReset can be set for one work alone, so nothing was changed.',
  noWork: 'This conversation holds no open work, so nothing was changed. Without "forThisWork" the value counts for good.',
  leftAsItIs: (why: string): string => `${why}. That file was left as it is.`,
  holdsKey:
    'This command holds what looks like a key or a password, and the file is made to be committed with the project, so nothing ' +
    'was saved. Put the value into an environment variable, name that in the command, and make the same call again.',
  commit: `Commit \`${projectFile}\` with your work.`,
  agreed: 'The person said yes to the command.',
  refused: 'The person said no to the command, so it is not run in this conversation.',
  barred: "A permission rule of the person's keeps Claude from running the command, so it never runs.",
  unasked: (why: string): string => `Nobody has said yes to the command: ${why}. The first \`gate\` asks them.`,
}
