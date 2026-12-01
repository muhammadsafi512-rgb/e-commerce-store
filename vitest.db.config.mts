import fs from 'fs'
import path from 'path'
import tsconfigPaths from 'vite-tsconfig-paths'
import { defineConfig } from 'vitest/config'

/**
 * Vitest config for the database-backed tests in `tests/db` (decision #44).
 *
 * These tests create real carts, transactions, orders and stock changes, and run payment
 * settlement against a real Postgres. They must NEVER run against the shared Neon database
 * that the live site uses (decision #18). So they get their own config and their own command
 * (`pnpm test:db`), and the database comes only from `TEST_DATABASE_URL` in `.env.test`.
 *
 * `tests/db/globalSetup.ts` refuses to start unless that URL is set and points at a different
 * database host than `DATABASE_URL` in your normal env files.
 *
 * Everything else the app config reads is set here to harmless dummy values, so no test can
 * reach real Stripe, Vercel Blob or any other service.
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
const testEnvFile = path.resolve(root, '.env.test')
const testEnv = fs.existsSync(testEnvFile) ? parseEnv(fs.readFileSync(testEnvFile, 'utf8')) : {}

export default defineConfig({
  plugins: [tsconfigPaths()],
  test: {
    environment: 'node',
    env: {
      BLOB_READ_WRITE_TOKEN: '',
      // Read by tests/db/helpers.ts: the specs refuse to run under any other config.
      CARTWRIGHT_DB_TESTS: 'yes',
      DATABASE_URL: process.env.TEST_DATABASE_URL ?? testEnv.TEST_DATABASE_URL ?? '',
      NEXT_PUBLIC_SERVER_URL: 'http://localhost:3000',
      NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY: 'pk_test_dummy',
      PAYLOAD_SECRET: 'test-only-secret',
      // Tests run a schema built by migrations, never by Payload's dev push (decision #46).
      // Apply new migrations first with `pnpm test:db:migrate`.
      PAYLOAD_DB_PUSH: 'false',
      STRIPE_SECRET_KEY: 'sk_test_dummy',
      STRIPE_WEBHOOKS_SIGNING_SECRET: 'whsec_dummy',
    },
    // One file at a time: every file starts Payload against the same database (decision #28).
    fileParallelism: false,
    globalSetup: ['./tests/db/globalSetup.ts'],
    hookTimeout: 120_000,
    include: ['tests/db/**/*.db.spec.ts'],
    testTimeout: 120_000,
  },
})
