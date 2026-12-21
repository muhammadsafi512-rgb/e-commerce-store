import type { Config, EmailAdapter } from 'payload'

import { after } from 'next/server'

import { PASSWORD_RESET_SUBJECT } from './passwordResetEmail'

type Task = () => Promise<void>
export type Schedule = (task: Task) => void

const afterResponse: Schedule = (task) => {
  try {
    after(task)
  } catch {
    // Not inside a Next.js request (a script, for example): run it now, without waiting.
    void task()
  }
}

/**
 * Sends the password reset email after the response, and only logs a failure.
 *
 * Why: Payload awaits this send inside "forgot password". An error (Resend refuses other
 * recipients until a domain is verified) or a slow send would otherwise show a visitor
 * which email addresses have an account. Every other email is passed through unchanged.
 */
export function deferPasswordReset(
  adapter: Config['email'],
  schedule: Schedule = afterResponse,
): Config['email'] {
  if (!adapter) return undefined
  if (adapter instanceof Promise) return adapter.then((ready) => wrap(ready, schedule))

  return wrap(adapter, schedule)
}

function wrap(adapter: EmailAdapter, schedule: Schedule): EmailAdapter {
  return (args) => {
    const base = adapter(args)

    return {
      ...base,
      sendEmail: async (message) => {
        if (message.subject !== PASSWORD_RESET_SUBJECT) return base.sendEmail(message)

        schedule(async () => {
          try {
            await base.sendEmail(message)
          } catch (err) {
            args.payload.logger.error({ err, msg: 'Password reset email could not be sent' })
          }
        })

        return undefined
      },
    }
  }
}