import { resendAdapter } from '@payloadcms/email-resend'

type EmailEnv = Record<string, string | undefined>

export const DEFAULT_FROM_ADDRESS = 'onboarding@resend.dev'
export const DEFAULT_FROM_NAME = 'Cartwright'

export const hasEmailProvider = (env: EmailEnv = process.env): boolean =>
  Boolean(env.RESEND_API_KEY?.trim())

/**
 * Resend when a key is set, otherwise undefined, so Payload keeps its console
 * adapter (local development, tests and CI need no key).
 */
export const emailAdapter = (env: EmailEnv = process.env) => {
  if (!hasEmailProvider(env)) return undefined

  return resendAdapter({
    apiKey: env.RESEND_API_KEY!.trim(),
    defaultFromAddress: env.EMAIL_FROM_ADDRESS?.trim() || DEFAULT_FROM_ADDRESS,
    defaultFromName: env.EMAIL_FROM_NAME?.trim() || DEFAULT_FROM_NAME,
  })
}