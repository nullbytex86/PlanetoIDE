/** The environment of a shell: the user's, without what belongs to the IDE's own runtime. */
export function shellEnvironment(
  env: Readonly<Record<string, string | undefined>>,
): Record<string, string> {
  const result: Record<string, string> = {}
  for (const [name, value] of Object.entries(env)) {
    // Windows variable names are case-insensitive.
    const upper = name.toUpperCase()
    if (value === undefined || upper.startsWith('ELECTRON_') || upper === 'NODE_OPTIONS') continue
    result[name] = value
  }
  return result
}
