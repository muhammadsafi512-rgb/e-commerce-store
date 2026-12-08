/**
 * Safety checks for the seed script (decision #51). Pure: no database, no prompts.
 *
 * The script writes to whatever database `DATABASE_URL` points at, and the same machine can hold the
 * address of the dev branch or of production. So it shows which database it found and refuses to go
 * on until the person types its name.
 */

export type DatabaseTarget = {
  /** The name the person must type to go on: the first part of the host, e.g. `ep-cool-123456`. */
  confirmWord: string
  /** The database name, e.g. `neondb`. */
  database: string
  host: string
}

/**
 * Reads the host and database name out of a connection string, never the user or password.
 * Returns null when the text is not a usable Postgres URL.
 */
export const describeDatabase = (connectionString: string | undefined): DatabaseTarget | null => {
  if (typeof connectionString !== 'string' || connectionString.trim().length === 0) return null

  let url: URL

  try {
    url = new URL(connectionString.trim())
  } catch {
    return null
  }

  if (url.protocol !== 'postgres:' && url.protocol !== 'postgresql:') return null
  if (url.hostname.length === 0) return null

  const host = url.hostname.toLowerCase()
  // Neon pooled and direct hosts share the first part apart from `-pooler`.
  const confirmWord = (host.split('.')[0] ?? host).replace(/-pooler$/, '')

  return {
    confirmWord,
    database: decodeURIComponent(url.pathname.replace(/^\//, '')) || '(default)',
    host,
  }
}

/** True only when what was typed is exactly the confirm word (ignoring surrounding spaces and case). */
export const isConfirmed = (typed: string | undefined, target: DatabaseTarget): boolean =>
  typeof typed === 'string' &&
  // Quote marks are ignored: the prompt shows the name in quotes and people type them.
  typed.trim().replace(/^["']+|["']+$/g, '').trim().toLowerCase() === target.confirmWord

export type CliOptions = {
  /** `confirm=<word>`: skips the question, for runs without a keyboard. */
  confirm?: string
  /** `dry-run`: look up what exists and say what would be created, change nothing. */
  dryRun: boolean
}

/**
 * Reads the options the script understands, written `dry-run` and `confirm=<word>`. A leading
 * `--` is accepted too, but `payload run` removes `--flags` before the script runs, so the plain
 * words are what works from `pnpm seed:catalog`. Unknown options are reported, not ignored.
 */
export const parseCliOptions = (argv: string[]): { errors: string[]; options: CliOptions } => {
  const options: CliOptions = { dryRun: false }
  const errors: string[] = []

  for (const raw of argv) {
    const arg = raw.replace(/^--/, '')

    if (arg === 'dry-run') options.dryRun = true
    else if (arg.startsWith('confirm=')) options.confirm = arg.slice('confirm='.length)
    else errors.push(`Unknown option: ${raw}`)
  }

  return { errors, options }
}

/** Where uploaded pictures will end up, for the summary the person confirms. */
export const describeImageStorage = (blobToken: string | undefined): string =>
  typeof blobToken === 'string' && blobToken.trim().length > 0
    ? 'Vercel Blob (the pictures will be public)'
    : 'the public/media folder on THIS computer (not deployed: a live site would show broken pictures)'