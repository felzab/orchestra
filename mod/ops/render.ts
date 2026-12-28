// Renders a page to pictures at given widths, so that whoever builds or judges it sees it as a person would.
import type { EngineInterface } from 'claude-code'
import type { Scheme } from '../core/browser.ts'
import { isOffice, isPdf } from '../core/file-kinds.ts'
import { isFromPerson } from '../core/holder.ts'
import { capturesFolder, scratchFolder, sessionCacheFolder } from '../core/paths.ts'
import type { Call, JsonObject, Operation, Outcome, Section } from '../core/types.ts'
import { judgeFile } from '../events/file-rules.ts'
import { findStarted, ownTypeOf } from '../io/agents.ts'
import { ruleFor } from '../io/deny-rules.ts'
import { findLiveSession } from '../io/holder.ts'
import { addressOf, type Browser, type BrowserFound, findBrowser, isAddress, nameOf, type Picture, type Profile, showsScheme, takePicture } from '../io/render.ts'
import { reach } from '../io/store.ts'
import { endUnreadable, refuse, step } from '../io/work.ts'
import { spellOrNull } from '../io/workspace.ts'
import { renderSteps, renderTexts } from '../text/render.ts'
import { noteByHand } from '../text/work.ts'

export function render($: EngineInterface): Operation {
  return {
    name: 'render',
    summary: 'Renders a page to one picture for each width, and gives the path of each',
    input: {
      type: 'object',
      properties: {
        view: {
          type: 'string',
          minLength: 1,
          description: 'The absolute path of a local file, or an http or https address that needs no sign-in.',
        },
        widths: {
          type: 'array',
          items: { type: 'integer', minimum: 320, maximum: 3840 },
          minItems: 1,
          description: 'The widths the page is laid out at, in pixels, such as [390, 1280].',
        },
        height: {
          type: 'integer',
          minimum: 1,
          default: 900,
          description:
            'The height of the window, in pixels, times "scale" at most 16384. What lies below it is not in the picture, so give a long page more. ' +
            'A part sized by the window, such as 100vh, grows with it, and what follows that part is in no picture.',
        },
        scale: { enum: [1, 2], default: 1, description: 'How many pixels of the picture stand for one of the page.' },
        scheme: {
          enum: ['light', 'dark'],
          description: 'Whether the page is asked for its light or its dark look. Left out, it follows the setting of this computer.',
        },
      },
      required: ['view', 'widths'],
      additionalProperties: false,
    },
    findMisfit: (input) => {
      const { view, height = 0, scale = 1 } = givenOf(input)
      if (!isView(view)) return renderTexts.viewForm
      return height * scale > mostPixels ? renderTexts.tooHigh(mostPixels) : null
    },
    callers: ['coordinator', 'agent'],
    changes: 'nothing',
    handler: (call) => runRender($, call),
    byHand: [
      "Take the first of these browsers that is there. On Windows: Edge, then the newest msedge.exe under Microsoft\\EdgeCore\\<version> in the program folders, then Chrome. On macOS and Linux: Chrome, then Chromium, then Edge. Where there is none, say that the page was not rendered. Never open the desktop app's own browser pane for this.",
      'Run it once for each width, with a time limit of 20 seconds, and end every process it started where it takes longer: <browser> --headless --disable-gpu --user-data-dir=<a new folder> --no-first-run --no-default-browser-check --disable-extensions --hide-scrollbars "--screen-info={<width × scale>x<height × scale> devicePixelRatio=<scale>}" --start-fullscreen --force-device-scale-factor=<scale> --virtual-time-budget=5000 --screenshot=<file> <address>. Add --disable-features=msImplicitSignin on Windows, and --password-store=basic --use-mock-keychain elsewhere. Take no --window-size: it cuts a narrow page off. Ask for no picture of a PDF or of a file of Word, Excel or a slide program: open the PDF itself, or one made from the file.',
      'Where the light or the dark look is asked for, add --blink-settings=preferredColorScheme=1 for light or --blink-settings=preferredColorScheme=0 for dark. Run it first with --dump-dom in place of --screenshot, on a page of your own whose script writes whether (prefers-color-scheme: dark) matches, and call no picture light or dark where that page says otherwise.',
      'Write each picture under a name that is still free, into your scratch folder, or as the coordinator into captures/ in the folder of the session under the cache root. Render no file and no address that a permission rule keeps Claude from.',
      'Delete the new folder after each run, also after one that failed. Look at the width and height of each picture, delete one of another size than you asked for, and name the paths of the others.',
      `As an agent, name what you did in your report and leave out the rest of this step. As the coordinator: ${noteByHand}`,
    ],
  }
}

/** Edge 159 draws no picture higher than this, whatever is asked: it ends with 0 and cuts what is below. */
const mostPixels = 16_384

/** How long the look may take, in milliseconds. It takes a few of them. */
const longestLook = 3000

/** The browser that stands on this computer. Nothing hangs on it: where the look breaks or takes long, it is `null`. */
export function lookForBrowser($: EngineInterface): Promise<BrowserFound | null> {
  return new Promise((resolve) => {
    const timer = $.clock.after(longestLook, () => {
      resolve(null)
    })
    void findBrowser($)
      .catch(() => null)
      .then((found) => {
        timer.cancel()
        resolve(found)
      })
  })
}

/** Which browser `render` will take, for the start of new work, so that nobody looks for one by hand and the playback names what is missing. */
export function browserSection($: EngineInterface): Section {
  return {
    name: 'browser',
    lines: async () => {
      const found = await lookForBrowser($)
      if (found === null) return []
      return [found.kind === 'missing' ? renderTexts.noneHere(found.names) : renderTexts.willUse(found.browser.name, found.browser.path)]
    },
  }
}

interface Given {
  readonly view: string
  readonly widths: readonly number[]
  readonly height?: number
  readonly scale?: 1 | 2
  readonly scheme?: Scheme
}

/** The dispatch has held the fields to the schema, so each has its type here. */
const givenOf = (input: JsonObject): Given => input as unknown as Given

const isView = (view: string): boolean => (isAddress(view) ? URL.canParse(view) : isAbsolute(view))

async function runRender($: EngineInterface, call: Call): Promise<Outcome> {
  const { view, widths, height = 900, scale = 1, scheme } = givenOf(call.input)
  const folder = await step(renderSteps.findFolder, () => findFolder($, call))
  if (typeof folder !== 'string') return folder
  const address = await step(renderSteps.findView, () => (isAddress(view) ? findPage($, call, view) : findFile($, call, view)))
  if (typeof address !== 'string') return address
  const found = await step(renderSteps.findBrowser, () => findBrowser($))
  if (found.kind === 'missing') return { kind: 'failed', text: renderTexts.noBrowser(found.names) }
  const { browser } = found
  const stayedOf = (all: readonly Profile[]): readonly string[] =>
    all.flatMap(({ profile, stayed }) => (stayed === null ? [] : [renderTexts.stayed(profile, stayed)]))
  const seen = scheme === undefined ? null : await step(renderSteps.tryScheme, () => showsScheme($, browser, folder, scheme))
  if (scheme !== undefined && seen?.isShown === false) {
    const why = (seen.isLate ? renderTexts.lateScheme : renderTexts.noScheme)(browser.name, browser.path, scheme)
    return { kind: 'failed', text: [why, ...stayedOf([seen])].join('\n') }
  }
  const shot = { address, name: nameOf(view), folder, height, scale, scheme }
  // At once, so that a call whose pages never end takes no longer than one of them.
  const pictures = await step(renderSteps.render, () =>
    Promise.all([...new Set(widths)].map((width) => takePicture($, browser, { ...shot, width }))),
  )
  return {
    kind: pictures.every(({ kind }) => kind === 'taken') ? 'ran' : 'failed',
    text: [
      renderTexts.browser(browser.name, browser.path),
      ...pictures.map((picture) => tell(picture, browser, scheme)),
      ...stayedOf([...(seen === null ? [] : [seen]), ...pictures]),
    ].join('\n'),
  }
}

/** The folder the caller's pictures go into, or the outcome that ends the call. */
async function findFolder($: EngineInterface, call: Call): Promise<string | Outcome> {
  const { roots } = call.place
  if (call.agentId === null) {
    const live = await findLiveSession($, call)
    if (live === null) return { kind: 'failed', text: renderTexts.noSession }
    return capturesFolder(sessionCacheFolder(roots, live.work, live.session.name))
  }
  const started = await findStarted($, call.agentId)
  if (started.kind === 'unreadable') return endUnreadable(started.file)
  const type = started.kind === 'found' ? ownTypeOf(started.value.type) : null
  // The rule on callers knows agents and not their types, and a reviewer changes no file.
  if (started.kind === 'missing' || (type !== 'writer' && type !== 'runner')) return refuse(renderTexts.notForAgent)
  const { work, session, name } = started.value
  return scratchFolder(sessionCacheFolder(roots, work, session), name)
}

/**
 * The address itself, or the outcome that ends the call where the person's rules bar Claude from it. One of this computer
 * is not asked about, so that a rule against the web leaves the project's own pages.
 */
async function findPage($: EngineInterface, call: Call, view: string): Promise<string | Outcome> {
  const { hostname, pathname } = new URL(view)
  if (!['localhost', '127.0.0.1', '[::1]'].includes(hostname)) {
    const { decision, rule } = await $.tool.check({ tool: 'WebFetch', input: { url: view, prompt: '' } })
    if (decision === 'deny') return refuse(renderTexts.barred(view))
    // Without a rule Claude Code gives `ask` for each address no rule names.
    if (decision === 'ask' && rule !== undefined && !isFromPerson(call.origin)) return refuse(renderTexts.asksToOpen(view))
  }
  return undrawn(pathname) ?? view
}

/**
 * What ends the call for a file that no browser draws, or `null`. The browser's own viewer of a PDF is often still empty as
 * the picture is taken, and a file of an office program it never opens.
 */
function undrawn(path: string): Outcome | null {
  if (isPdf(path)) return { kind: 'failed', text: renderTexts.ofPdf }
  return isOffice(path) ? { kind: 'failed', text: renderTexts.ofOffice } : null
}

/** The address of a local file, or the outcome that ends the call. The browser would open what Claude may not read. */
async function findFile($: EngineInterface, call: Call, view: string): Promise<string | Outcome> {
  const path = await spellOrNull($, view)
  const rules = await rulesOn($, call, path === null ? [view] : [...new Set([view, path])])
  if (rules.includes('deny')) return refuse(renderTexts.denied(view))
  // No tool of a mod's draws Claude Code's question, and nobody has to be asked about what they typed.
  if (rules.includes('ask') && !isFromPerson(call.origin)) return refuse(renderTexts.asks(view))
  const stat = path === null ? null : await reach($, path, $.fs.stat(path))
  if (stat?.kind === 'unreadable') return endUnreadable(stat.file)
  if (path === null || stat?.kind !== 'found' || stat.value.kind !== 'file') return { kind: 'failed', text: renderTexts.noFile(view) }
  return undrawn(path) ?? addressOf(path)
}

/**
 * What the person's rules say of a file, by the path that was asked for and by the one it leads to, as Claude Code's own do
 * (https://code.claude.com/docs/en/permissions, "How rules match a symlinked path"), and where it is a copy in an agent's
 * tree, of the original.
 */
async function rulesOn(
  $: EngineInterface,
  call: Call,
  paths: readonly string[],
): Promise<readonly ('deny' | 'ask' | null)[]> {
  const found: ('deny' | 'ask' | null)[] = []
  for (const path of paths) {
    const copy = await judgeFile($, call, { tool: 'Read', path, isWrite: false, agentId: call.agentId })
    found.push(await ruleFor($, 'read', path), copy?.decision ?? null)
  }
  return found
}

function tell(picture: Picture, { name, system }: Browser, scheme: Scheme | undefined): string {
  switch (picture.kind) {
    case 'taken':
      return renderTexts.taken(picture.path, picture.size, scheme)
    case 'late':
      return renderTexts.late(picture.width, name)
    case 'none':
      return renderTexts.none(picture.width, name, name === 'Chromium' && system === 'linux')
    case 'misshapen':
      return renderTexts.misshapen(picture.width, name, picture.size)
    case 'broke':
      return renderTexts.broke(picture.width, name, picture.reason)
  }
}

/** A path that opens with a drive and a separator, or with a separator, as Git Bash's `/c/...` does. */
export const isAbsolute = (path: string): boolean => /^(?:[A-Za-z]:)?[\\/]/.test(path)
