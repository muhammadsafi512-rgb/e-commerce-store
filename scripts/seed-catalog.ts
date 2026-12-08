/**
 * Adds the Cartwright demo catalog (14 ceramics products) to the database in DATABASE_URL.
 *
 *   pnpm seed:catalog dry-run       look only, change nothing
 *   pnpm seed:catalog               add what is missing (asks you to type the database name)
 *   pnpm seed:catalog confirm=<db>  same, without the question
 *
 * Write the options without dashes: `payload run` removes `--flags` before this file sees them.
 *
 * Additive and safe to run twice: it only creates, never updates or deletes (decision #51).
 * Run it against the `dev` branch first. For production, put the production DATABASE_URL and
 * BLOB_READ_WRITE_TOKEN in your terminal (not in a file you commit) and read the summary it prints.
 */
import { createInterface } from 'node:readline/promises'

import {
  describeDatabase,
  describeImageStorage,
  isConfirmed,
  parseCliOptions,
} from '../src/seed/catalog/safety'
import { CATALOG, validateCatalog } from '../src/seed/catalog/catalog'
import { formatSummary, seedCatalog, type SeedDb } from '../src/seed/catalog/seedCatalog'

const fail = (message: string): never => {
  console.error(`\n${message}\n`)
  process.exit(1)
}

const main = async () => {
  const { errors, options } = parseCliOptions(process.argv.slice(2))

  if (errors.length > 0) fail(`${errors.join('\n')}\nOptions: dry-run, confirm=<database name>`)

  const problems = validateCatalog(CATALOG)

  if (problems.length > 0) fail(`The catalog has mistakes:\n- ${problems.join('\n- ')}`)

  const target = describeDatabase(process.env.DATABASE_URL)

  if (!target) fail('DATABASE_URL is missing or is not a Postgres connection string.')

  const db = target as NonNullable<typeof target>

  console.log('\nCartwright catalog seed')
  console.log(`  Database : ${db.database} on ${db.host}`)
  console.log(`  Pictures : ${describeImageStorage(process.env.BLOB_READ_WRITE_TOKEN)}`)
  console.log(`  Products : ${CATALOG.length} (only missing ones are added; nothing is changed or deleted)`)
  console.log(`  Mode     : ${options.dryRun ? 'DRY RUN (changes nothing)' : 'WRITE'}\n`)

  if (!options.dryRun) {
    let typed = options.confirm

    if (typed === undefined) {
      if (!process.stdin.isTTY) fail('No keyboard to ask on. Pass confirm=<database name> to go on.')

      const rl = createInterface({ input: process.stdin, output: process.stdout })

      typed = await rl.question(`Type "${db.confirmWord}" to add the catalog to this database: `)
      rl.close()
    }

    if (!isConfirmed(typed, db)) fail('Not confirmed. Nothing was changed.')
  }

  // Never let Payload change the schema from a script: the schema comes from migrations (#46).
  process.env.PAYLOAD_DB_PUSH = 'false'

  const [{ default: config }, { getPayload }] = await Promise.all([
    import('@payload-config'),
    import('payload'),
  ])
  const payload = await getPayload({ config })

  try {
    const summary = await seedCatalog({
      db: payload as unknown as SeedDb,
      dryRun: options.dryRun,
      log: (message) => console.log(message),
    })

    console.log(`\n${formatSummary(summary, options.dryRun)}\n`)
  } finally {
    await payload.destroy()
  }

  process.exit(0)
}

// Top-level await is required: `payload run` exits as soon as this file finishes loading,
// so without it the script would stop at its first await and do nothing.
try {
  await main()
} catch (error: unknown) {
  console.error('\nSeed failed. Run it again after fixing the cause: it skips what already exists.\n')
  console.error(error)
  process.exit(1)
}