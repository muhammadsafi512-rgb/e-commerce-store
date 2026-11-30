import fs from 'fs'
import path from 'path'

/**
 * Safety guard for the database-backed tests (decision #44). Runs once, before any test file.
 *
 * It stops the run unless `TEST_DATABASE_URL` is set (in `.env.test` or the environment) and its
 * host differs from the host of every `DATABASE_URL` in your normal env files (`.env`, `.env.local`,
 * `.env.development`, `.env.production`). On Neon every branch has its own host, so a test branch
 * passes and the branch the live site uses is refused (the pooled and direct hosts of one branch count as
 * the same host).
 *
 * It never connects to anything and never prints a password.
 */

const root = process.cwd()

/** Reads simple KEY=value lines (comments, `export`, quotes). Needs no extra package, so no version or typing problems. */
const parseEnv = (text: string): Record<string, string> => {
  const result: Record<string, string> = {}

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (line === '' || line.startsWith('#')) continue

    const match = line.match(/^(?:export\s+)?([\w.-]+)\s*=\s*(.*)$/)
    if (!match) continue

    let value = (match[2] ?? '').trim()
    const quote = value[0]

    if ((quote === '"' || quote === "'") && value.length >= 2 && value.endsWith(quote)) {
      value = value.slice(1, -1)
    } else {
      value = value.replace(/\s+#.*$/, '')
    }

    result[match[1] as string] = value
  }

  return result
}

const readEnvFile = (file: string): Record<string, string> => {
  const full = path.resolve(root, file)

  return fs.existsSync(full) ? parseEnv(fs.readFileSync(full, 'utf8')) : {}
}

const hostOf = (url: string | undefined): null | string => {
  if (!url) return null

  try {
    // Neon's pooled and direct connection strings of the same branch differ only by "-pooler".
    return new URL(url).host.toLowerCase().replace(/-pooler(?=\.)/, '') || null
  } catch {
    return null
  }
}

export default function setup(): void {
  const testHost = hostOf(process.env.TEST_DATABASE_URL || readEnvFile('.env.test').TEST_DATABASE_URL)

  if (!testHost) {
    throw new Error(
      'TEST_DATABASE_URL is missing or is not a valid URL. Put the connection string of your Neon TEST branch in ' +
        '.env.test (see .env.test.example). The database tests never use DATABASE_URL.',
    )
  }

  for (const file of ['.env', '.env.local', '.env.development', '.env.production']) {
    if (hostOf(readEnvFile(file).DATABASE_URL) === testHost) {
      throw new Error(
        `Refusing to run: TEST_DATABASE_URL points at ${testHost}, the same host as DATABASE_URL in ${file}. ` +
          'Use a separate Neon branch for tests (decision #18).',
      )
    }
  }

  // Shown once, so you can see which database the run is about to use.
  console.log(`[tests/db] using test database host: ${testHost}`)
}