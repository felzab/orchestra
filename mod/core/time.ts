// The forms a moment, a digest and a random name have in orchestra's files.

/** ISO 8601 to the second, with an offset from UTC in minutes: that of this computer's clock where none is given. */
export function timeAt(milliseconds: number, offset = -new Date(milliseconds).getTimezoneOffset()): string {
  const local = new Date(milliseconds + offset * 60_000).toISOString().slice(0, 19)
  const part = (minutes: number): string => String(Math.floor(minutes)).padStart(2, '0')
  return `${local}${offset < 0 ? '-' : '+'}${part(Math.abs(offset) / 60)}:${part(Math.abs(offset) % 60)}`
}

/** The moment in UTC as a file's name can hold it, without the colons Windows refuses: `20260102T030405Z`. */
function stampAt(milliseconds: number): string {
  return `${new Date(milliseconds).toISOString().slice(0, 19).replace(/[-:]/g, '')}Z`
}

/** The name of an entry in a folder of entries, without its ending: the moment and eight random hex digits. */
export function entryId(milliseconds: number): string {
  return `${stampAt(milliseconds)}-${randomHex()}`
}

function toHex(bytes: Uint8Array): string {
  return [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

/** The SHA-256 of a text or of bytes, as hex digits. */
export async function digestOf(content: string | Uint8Array<ArrayBuffer>): Promise<string> {
  const bytes = typeof content === 'string' ? new TextEncoder().encode(content) : content
  return toHex(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)))
}

/** Eight random lower-case hex digits. */
export function randomHex(): string {
  return toHex(crypto.getRandomValues(new Uint8Array(4)))
}
