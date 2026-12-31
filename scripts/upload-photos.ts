/**
 * Puts the photos in `seed-assets/products/` on the catalog products in DATABASE_URL.
 *
 *   pnpm upload:photos dry-run       look only, change nothing
 *   pnpm upload:photos               upload (asks you to type the database name)
 *   pnpm upload:photos confirm=<db>  same, without the question
 */
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { createInterface } from 'node:readline/promises'

import { allPhotos, blobStoreId } from '../src/seed/catalog/photos'
import { describeDatabase, isConfirmed, parseCliOptions } from '../src/seed/catalog/safety'
import { uploadPhotos, type PhotoDb } from '../src/seed/catalog/uploadPhotos'

const fail = (message: string): never => {
  console.error(`\n${message}\n`)
  process.exit(1)
}

const main = async () => {
  const { errors, options } = parseCliOptions(process.argv.slice(2))

  if (errors.length > 0) fail(`${errors.join('\n')}\nOptions: dry-run, confirm=<database name>`)

  const folder = path.resolve(process.cwd(), 'seed-assets/products')
  const absent = allPhotos().filter((p) => !existsSync(path.join(folder, p.source)))

  if (absent.length > 0) {
    fail(`Missing in ${folder}:\n- ${absent.map((p) => p.source).join('\n- ')}`)
  }

  const target = describeDatabase(process.env.DATABASE_URL)

  if (!target) fail('DATABASE_URL is missing or is not a Postgres connection string.')

  const db = target as NonNullable<typeof target>
  const store = blobStoreId(process.env.BLOB_READ_WRITE_TOKEN)

  if (!store) fail('BLOB_READ_WRITE_TOKEN is missing or not a Blob token. Nothing was changed.')

  console.log('\nCartwright photo upload')
  console.log(`  Database   : ${db.database} on ${db.host}`)
  console.log(`  Blob store : ${store} (pictures will be public)`)
  console.log(`  Photos     : ${allPhotos().length}`)
  console.log(`  Mode       : ${options.dryRun ? 'DRY RUN (changes nothing)' : 'WRITE'}\n`)

  if (!options.dryRun) {
    let typed = options.confirm

    if (typed === undefined) {
      if (!process.stdin.isTTY) fail('No keyboard to ask on. Pass confirm=<database name> to go on.')

      const rl = createInterface({ input: process.stdin, output: process.stdout })

      typed = await rl.question(`Type "${db.confirmWord}" to change this database: `)
      rl.close()
    }

    if (!isConfirmed(typed, db)) fail('Not confirmed. Nothing was changed.')
  }

  // The schema comes from migrations, never from a script (#46).
  process.env.PAYLOAD_DB_PUSH = 'false'

  const [{ default: config }, { getPayload }] = await Promise.all([
    import('@payload-config'),
    import('payload'),
  ])
  const payload = await getPayload({ config })

  try {
    const summary = await uploadPhotos({
      db: payload as unknown as PhotoDb,
      dryRun: options.dryRun,
      log: (message) => console.log(message),
      read: (source) => readFileSync(path.join(folder, source)),
    })
    const would = options.dryRun ? 'to ' : ''

    console.log(`\npictures: ${summary.picturesUploaded} ${would}upload, ${summary.picturesExisting} already there`)
    console.log(`products: ${summary.productsUpdated} ${would}update, ${summary.productsDone} already done`)
    console.log(`skipped : ${summary.skipped.length}`)
    for (const reason of summary.skipped) console.log(`  - ${reason}`)
  } finally {
    await payload.destroy()
  }

  process.exit(0)
}

// Top-level await is required: `payload run` exits as soon as this file finishes loading.
try {
  await main()
} catch (error: unknown) {
  console.error('\nUpload failed. Fix the cause and run it again: finished work is skipped.\n')
  console.error(error)
  process.exit(1)
}