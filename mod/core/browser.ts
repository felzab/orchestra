// Which browser draws a page to a picture, and with which flags, and which flags have one compute on the graphics card. The
// script that tests the page of questions reads the first two here too, so nothing in this file needs Claude Code.
import type { Surroundings } from './paths.ts'

type System = Surroundings['system']

export interface BrowserPlace {
  /** As a person knows the browser. */
  readonly name: string
  readonly path: string
}

/**
 * Where each browser lies below a folder of programs, the first choice first. Windows keeps a copy of Edge under
 * `EdgeCore` where Edge itself was taken away (docs/platform.md, D25).
 */
const programs: Readonly<Record<System, readonly BrowserPlace[]>> = {
  windows: [
    { name: 'Edge', path: 'Microsoft/Edge/Application/msedge.exe' },
    { name: 'Edge', path: 'Microsoft/EdgeCore/*/msedge.exe' },
    { name: 'Chrome', path: 'Google/Chrome/Application/chrome.exe' },
  ],
  macos: [
    { name: 'Chrome', path: 'Google Chrome.app/Contents/MacOS/Google Chrome' },
    { name: 'Chromium', path: 'Chromium.app/Contents/MacOS/Chromium' },
    { name: 'Edge', path: 'Microsoft Edge.app/Contents/MacOS/Microsoft Edge' },
  ],
  linux: [
    { name: 'Chrome', path: 'google-chrome' },
    { name: 'Chrome', path: 'google-chrome-stable' },
    { name: 'Chromium', path: 'chromium' },
    { name: 'Chromium', path: 'chromium-browser' },
    { name: 'Edge', path: 'microsoft-edge' },
    { name: 'Edge', path: 'microsoft-edge-stable' },
  ],
}

/**
 * Each place to look for a browser, in the order in which they are to be taken. `folders` are those that hold programs: the
 * two of Windows and the person's own, the two for apps on macOS, and those of `PATH` on Linux. A `*` stands for the
 * version, of which the newest counts.
 */
export function browserPlaces(system: System, folders: readonly string[]): readonly BrowserPlace[] {
  return programs[system].flatMap(({ name, path }) => folders.map((folder) => ({ name, path: `${folder}/${path}` })))
}

/** The two looks a page can have by CSS's `prefers-color-scheme`. */
export type Scheme = 'light' | 'dark'

/**
 * Chromium's own numbers for the setting (`PreferredColorScheme`, in its file
 * `third_party/blink/public/mojom/css/preferred_color_scheme.mojom`). No page of Chrome's documentation holds the flag, and a
 * browser that does not know it says nothing, so whoever sets it looks at what `probePage` answers.
 */
const preferred: Readonly<Record<Scheme, number>> = { dark: 0, light: 1 }

/** A page whose text, printed by `--dump-dom`, holds the look the browser asks a page for. */
export const probePage =
  "data:text/html,<script>document.title=matchMedia('(prefers-color-scheme:dark)').matches?'dark':'light'</script>"
/** The look that the printed text of `probePage` names, or `null` where it is none. */
export const schemeIn = (printed: string): string | null => /<title>(light|dark)<\/title>/.exec(printed)?.[1] ?? null

/** How a page is laid out and drawn. */
export interface Setting {
  readonly width: number
  readonly height: number
  /** So many pixels of the picture stand for one of the page. */
  readonly scale: 1 | 2
  /** Without one a page gets the look this computer is set to. */
  readonly scheme?: Scheme | undefined
  /** Whether what is in the page may reach an address. Without it none does, not even one of this computer. */
  readonly isOnline?: boolean
}

/**
 * What keeps a page from every address: the first by name and by number
 * (https://www.chromium.org/developers/design-documents/network-stack/socks-proxy/), and the second for the packets that
 * WebRTC sends past it (https://chromeenterprise.google/policies/#WebRtcIPHandling). A browser that does not know one says
 * nothing, so scripts/page-test.ts tries both. The third keeps away the bar by which the browser warns of the first, and
 * which takes 43 pixels from the page's height. Their limit: a page in a file on Windows can still open a shared folder of
 * another computer, as `file://<computer>/<folder>`, for which Chromium has no flag.
 */
const offline = ['--host-resolver-rules=MAP * ~NOTFOUND', '--webrtc-ip-handling-policy=disable_non_proxied_udp', '--test-type']

/**
 * The flags of a run without a window, whose page is laid out at exactly this width and height. Whoever starts it adds what
 * is to come out, as `--screenshot=<file>`, and the address.
 *
 * The browser's virtual screen has the size, and its window fills it. `--window-size` stays out: with it no page is laid
 * out below about 500 pixels, and the picture is cut off without a word (docs/platform.md, D25;
 * https://developer.chrome.com/docs/automation-and-testing/headless-screen-config).
 */
export function browserFlags(
  system: System,
  profile: string,
  { width, height, scale, scheme, isOnline = false }: Setting,
): readonly string[] {
  const size = `${String(width * scale)}x${String(height * scale)}`
  return [
    '--headless',
    // The processor draws, since a fault of the card's driver can bring down the whole computer.
    '--disable-gpu',
    `--user-data-dir=${profile}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-extensions',
    // Without the first, Edge signs the new profile in to the person's Windows account. The other two keep the browser from
    // asking for the person's store of passwords.
    ...(system === 'windows'
      ? ['--disable-features=msImplicitSignin']
      : ['--password-store=basic', '--use-mock-keychain']),
    '--hide-scrollbars',
    `--screen-info={${size} devicePixelRatio=${String(scale)}}`,
    '--start-fullscreen',
    `--force-device-scale-factor=${String(scale)}`,
    ...(scheme === undefined ? [] : [`--blink-settings=preferredColorScheme=${String(preferred[scheme])}`]),
    ...(isOnline ? [] : offline),
  ]
}

/** By Chromium's own names. `swiftshader` is its driver that draws by the processor (its `docs/gpu/swiftshader.md`). */
const cardFlag =
  /(?<![\w-])--(?:enable-gpu(?![\w-])|use-(?:angle|gl)=(?!["']?swiftshader)[^\s"'`,;)\]]*|enable-features=["']?[^\s"'`;)\]]*vulkan)/gi

/** What a line of a script says to a reader alone, up to the line's end. */
const comment = /(?:^[^\S\n]*(?:\*|\/\*|rem\s|::)|(?:^|\s)(?:\/\/|#\s)).*$/gim

/**
 * Each flag in a script or in the words of a command, one to a line, that has a browser compute on the graphics card. ANGLE
 * takes its driver from `--use-angle`, so `--use-gl=angle` beside `--use-angle=swiftshader` is none.
 */
export function cardFlagsIn(text: string): readonly string[] {
  const code = text.replace(comment, '')
  const found = Array.from(code.matchAll(cardFlag), ([flag]) => flag.toLowerCase())
  const isByProcessor = /--use-angle=["']?swiftshader/i.test(code)
  return found.filter((flag) => !(isByProcessor && flag === '--use-gl=angle'))
}
