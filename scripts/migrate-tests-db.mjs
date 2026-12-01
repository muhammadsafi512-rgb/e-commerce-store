// Applies pending Payload migrations to the TEST database (decision #46).
// Run with: pnpm test:db:migrate
//
// The database comes only from TEST_DATABASE_URL (environment variable, or .env.test).
// Refuses to run when that URL is missing, is a pooled host, or has the same host as
// DATABASE_URL in your normal env files (the dev or production database).
// Never passes --force-accept-warning: if Payload ever asks about "dev mode", answer N.
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const root = process.cwd()

const parseEnv = (text) => {
  const result = {}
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
    result[match[1]] = value
  }
  return result
}

const readEnvFile = (name) => {
  const file = path.resolve(root, name)
  return fs.existsSync(file) ? parseEnv(fs.readFileSync(file, 'utf8')) : {}
}

const hostOf = (value) => {
  try {
    return new URL(value).host
  } catch {
    return null
  }
}

const sameDatabaseHost = (host) => host.replace('-pooler', '')

const fail = (message) => {
  console.error(`[test:db:migrate] ${message}`)
  process.exit(1)
}

const testUrl = process.env.TEST_DATABASE_URL || readEnvFile('.env.test').TEST_DATABASE_URL
if (!testUrl) fail('TEST_DATABASE_URL is not set (put it in .env.test). Nothing was done.')

const testHost = hostOf(testUrl)
if (!testHost) fail('TEST_DATABASE_URL is not a valid URL. Nothing was done.')
if (testHost.includes('-pooler')) {
  fail(`TEST_DATABASE_URL uses a pooled host (${testHost}). Use the direct connection string.`)
}

for (const name of ['.env', '.env.local', '.env.development', '.env.production']) {
  const other = readEnvFile(name).DATABASE_URL
  const otherHost = other ? hostOf(other) : null
  if (otherHost && sameDatabaseHost(otherHost) === sameDatabaseHost(testHost)) {
    fail(`Refusing to run: TEST_DATABASE_URL has the same host as DATABASE_URL in ${name}.`)
  }
}

console.log(`[test:db:migrate] applying migrations to test database host: ${testHost}`)

const result = spawnSync('pnpm', ['payload', 'migrate'], {
  stdio: 'inherit',
  env: { ...process.env, DATABASE_URL: testUrl, PAYLOAD_DB_PUSH: 'false' },
  shell: process.platform === 'win32',
})

process.exit(result.status ?? 1)