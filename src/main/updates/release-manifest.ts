/**
 * What the official release of a version says its installer is. The source is fixed: nothing on
 * disk or in the settings can name another one. Pure module (no electron).
 */
const DOWNLOADS = 'https://github.com/nullbytex86/PlanetoIDE/releases/download'
/** electron-builder names the manifest after the channel of the version it was built for. */
const MANIFESTS = ['latest.yml', 'beta.yml', 'alpha.yml']
const VERSION = /^\d+\.\d+\.\d+(-[0-9A-Za-z]+(\.[0-9A-Za-z]+)*)?$/
const TIMEOUT_MS = 15_000

export type Fetch = (url: string, init: { signal: AbortSignal }) => Promise<Response>

/** The SHA-512 digests (base64) listed for `version`; rejects when they cannot be read. */
export async function publishedInstallerHashes(version: string, fetch: Fetch): Promise<string[]> {
  if (!VERSION.test(version)) throw new Error(`Not a version: ${version}`)
  for (const manifest of MANIFESTS) {
    const response = await fetch(`${DOWNLOADS}/v${version}/${manifest}`, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    if (response.status === 404) continue
    if (!response.ok) throw new Error(`The release could not be read (${response.status})`)
    const text = await response.text()
    const listed = /^version:\s*['"]?([^'"\s]+)/m.exec(text)?.[1]
    if (listed !== version) return []
    return [...text.matchAll(/^\s*sha512:\s*['"]?([A-Za-z0-9+/]+=*)/gm)].map(
      (match) => match[1] ?? '',
    )
  }
  throw new Error(`No published release of ${version} was found`)
}
