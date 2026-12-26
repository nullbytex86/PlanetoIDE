/**
 * Runs after `npm install`. The npm package of node-pty ships its macOS helper without the right
 * to execute it, and then no terminal can start. The packaged app copies the file with its rights.
 */
import { chmodSync, existsSync } from 'node:fs'

if (process.platform === 'darwin') {
  for (const arch of ['arm64', 'x64']) {
    const helper = `node_modules/node-pty/prebuilds/darwin-${arch}/spawn-helper`
    if (existsSync(helper)) chmodSync(helper, 0o755)
  }
}
