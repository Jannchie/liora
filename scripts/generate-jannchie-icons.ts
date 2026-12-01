/**
 * Vendor the subset of Jannchie Icons the app references.
 *
 * Scans `app/` for `jannchie:<name>` (stroke) and `jannchie-fill:<name>`
 * (solid) strings, pulls the matching icons out of the published
 * `@jannchie/iconify-json` collections and writes them to
 * `app/assets/icons/<prefix>.json`, which nuxt.config registers as custom
 * @nuxt/icon collections. Vendoring keeps the full 3,000-icon package out of
 * the dependency tree; rerun after using a new icon name.
 *
 * Usage: pnpm icons:generate [path/to/@jannchie/iconify-json]
 */
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import process from 'node:process'

const VERSION = '0.21.2'
const ROOT = join(import.meta.dirname, '..')

interface Collection {
  prefix: string
  /** File name inside the published package. */
  file: string
}

const COLLECTIONS: Collection[] = [
  { prefix: 'jannchie', file: 'icons.json' },
  { prefix: 'jannchie-fill', file: 'fill.json' },
]

// Jannchie Icons leave a wide margin on the 24 grid, so next to edge-to-edge
// brand logos (simple-icons) they read small. Crop the shared viewBox to 21.5
// so glyphs render ~12% larger in the same box. Every vendored icon, stroke
// included, stays within 1.5–22.5; recheck when adding an unusually wide one.
const CROP = { left: 1.25, top: 1.25, width: 21.5, height: 21.5 }

interface IconifyIcon {
  body: string
  width?: number
  height?: number
}
interface IconifyJSON {
  prefix: string
  icons: Record<string, IconifyIcon>
  aliases?: Record<string, { parent: string }>
  left?: number
  top?: number
  width?: number
  height?: number
}

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap(entry => {
    const path = join(dir, entry)
    return statSync(path).isDirectory() ? walk(path) : [path]
  })
}

const sources = walk(join(ROOT, 'app'))
  .filter(file => /\.(?:vue|ts)$/.test(file))
  .map(file => readFileSync(file, 'utf8'))

function collectNames(prefix: string): Set<string> {
  const names = new Set<string>()
  const pattern = new RegExp(String.raw`(?<![\w-])${prefix}:([a-z0-9-]+)`, 'g')
  for (const source of sources) {
    for (const match of source.matchAll(pattern)) {
      names.add(match[1]!)
    }
  }
  return names
}

async function loadSource(file: string): Promise<IconifyJSON> {
  const local = process.argv[2]
  if (local) {
    return JSON.parse(readFileSync(join(local, file), 'utf8')) as IconifyJSON
  }
  const url = `https://cdn.jsdelivr.net/npm/@jannchie/iconify-json@${VERSION}/${file}`
  const response = await fetch(url)
  if (!response.ok) {
    throw new Error(`Failed to fetch ${url}: ${response.status}`)
  }
  return (await response.json()) as IconifyJSON
}

for (const { prefix, file } of COLLECTIONS) {
  const source = await loadSource(file)
  const icons: Record<string, IconifyIcon> = {}
  const missing: string[] = []
  for (const name of [...collectNames(prefix)].toSorted()) {
    const resolved = source.icons[name] ?? source.icons[source.aliases?.[name]?.parent ?? '']
    if (resolved) {
      icons[name] = resolved
    } else {
      missing.push(name)
    }
  }

  if (missing.length > 0) {
    throw new Error(`Unknown ${prefix} icons: ${missing.join(', ')}`)
  }

  const output: IconifyJSON = { prefix, ...CROP, icons }
  const path = join(ROOT, `app/assets/icons/${prefix}.json`)
  writeFileSync(path, `${JSON.stringify(output, null, 2)}\n`)
  console.log(`Wrote ${Object.keys(icons).length} icons to ${relative(ROOT, path)}`)
}
