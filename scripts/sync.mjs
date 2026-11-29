import { cp, mkdir, readdir } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import addonConfig from '../addon.config.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const name = addonConfig.directoryName
if (!name || name === '.' || name === '..' || /[\\/:]/.test(name)) throw new Error('Invalid directoryName')
const source = path.join(root, 'dist', name)
const base = process.env.PULSESYNC_ADDONS_DIR || path.join(
  process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), 'PulseSync', 'addons',
)
const target = path.resolve(base, name)
if (path.dirname(target) !== path.resolve(base)) throw new Error('Invalid addon target')
const files = await readdir(source)
for (const required of ['metadata.json', 'script.js']) {
  if (!files.includes(required)) throw new Error(`Missing build output: ${required}`)
}
await mkdir(target, { recursive: true })
for (const file of files) await cp(path.join(source, file), path.join(target, file), { recursive: true, force: true })
console.log(`Installed ${name} at ${target}. Restart PulseSync if it does not appear.`)
