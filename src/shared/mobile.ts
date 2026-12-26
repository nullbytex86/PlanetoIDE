/** Mobile projects: the phones an app is made for. */
export const MOBILE_PLATFORMS = ['android', 'ios'] as const
export type MobilePlatform = (typeof MOBILE_PLATFORMS)[number]

/** What a new project holds: nothing, an Expo app for these phones, or an Xcode project. */
export type ProjectContent = readonly MobilePlatform[] | 'swiftui'

/** Where the web version of the app is served for the phone preview inside the IDE. */
export const MOBILE_PREVIEW_PORT = 19006
export const MOBILE_PREVIEW_ORIGIN = `http://localhost:${MOBILE_PREVIEW_PORT}`

/**
 * The platforms of an Expo project, from the text of its `package.json` and `app.json`; none when it
 * is not one. `app.json` may be missing (`app.config.js`), which means both.
 */
export function mobilePlatformsOf(
  packageJson: string,
  appJson: string | null,
): readonly MobilePlatform[] {
  try {
    const manifest = JSON.parse(packageJson) as { dependencies?: Record<string, unknown> } | null
    if (typeof manifest?.dependencies?.['expo'] !== 'string') return []
  } catch {
    return []
  }
  try {
    const config = JSON.parse(appJson ?? '') as { expo?: { platforms?: unknown } } | null
    const listed = config?.expo?.platforms
    if (Array.isArray(listed)) {
      return MOBILE_PLATFORMS.filter((platform) => listed.includes(platform))
    }
  } catch {
    // Not readable: nothing narrows the choice.
  }
  return MOBILE_PLATFORMS
}

/** One or both platforms, each at most once. */
export function isMobilePlatforms(value: unknown): value is readonly MobilePlatform[] {
  return (
    Array.isArray(value) &&
    value.length >= 1 &&
    new Set(value).size === value.length &&
    value.every((entry) => MOBILE_PLATFORMS.some((platform) => platform === entry))
  )
}
