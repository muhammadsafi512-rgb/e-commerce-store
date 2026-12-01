// Runs `payload migrate` during a Vercel PRODUCTION build, before `next build`.
// Decision #36: schema reaches the database before the new code goes live.
//
// Safety rules:
// - Only runs when VERCEL_ENV === 'production'. Preview and local builds skip it,
//   so an unmerged branch can never change the production schema.
// - Refuses a pooled (-pooler) host: migrations need the direct connection.
// - Forces PAYLOAD_DB_PUSH=false so Payload cannot push the schema itself.
// - Never passes --force-accept-warning. If Payload ever asks about "dev mode",
//   the build must fail instead of agreeing to data loss.

import { spawnSync } from 'node:child_process'

const vercelEnv = process.env.VERCEL_ENV

if (vercelEnv !== 'production') {
    console.log(
        `[migrate] VERCEL_ENV="${vercelEnv ?? 'unset'}", skipping migrations they run only on production builds.`,
    )
    process.exit(0)
}

const url = process.env.DATABASE_URL
if(!url) {
    console.error('[migrate] DATABASE_URL is not set. Stopping the build.')
    process.exit(1)
}

let host
try {
    host = new URL(url).host
} catch {
    console.error('[migrate] DATABASE_URL is not a valid URL. Stopping the build.')
    process.exit(1)
}

if (host.includes('-pooler')) {
    console.error(
        `[migrate] DATABASE_URL points at a pooled host (${host}). Migrations require a direct connection. Stopping the build.`,
    )
    process.exit(1)
}

console.log(`[migrate] running payload migrate against ${host}`)

const MAX_ATTEMPTS = 3 // Neon can be asleep on the first connection (decision # 2)

for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const result = spawnSync('pnpm', ['payload', 'migrate'], {
        stdio: 'inherit',
        env: { ...process.env, PAYLOAD_DB_PUSH: 'false' },
        shell: process.platform === 'win32',
    })

    if (result.status === 0) {
        console.log('[migrate] done.')
        process.exit(0)
    }

    if (attempt < MAX_ATTEMPTS) {
        console.log(`[migrate] attempt ${attempt} failed, retrying in 5 seconds...`)
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5000)
    }
}

console.error(`[migrate] migrations failed after ${MAX_ATTEMPTS} attempts, stopping the build; the previous deployment stays live.`)
process.exit(1)