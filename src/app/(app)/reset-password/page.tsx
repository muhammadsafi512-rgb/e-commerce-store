import type { Metadata } from 'next'

import { ResetPasswordForm } from '@/components/forms/ResetPasswordForm'
import { mergeOpenGraph } from '@/utilities/mergeOpenGraph'
import React from 'react'

type Props = {
  searchParams: Promise<{ token?: string | string[] }>
}

export default async function ResetPasswordPage({ searchParams }: Props) {
  const { token } = await searchParams

  return (
    <div className="container flex min-h-[60vh] justify-center pb-20 pt-12">
      <div className="w-full max-w-md">
        <ResetPasswordForm token={typeof token === 'string' ? token : ''} />
      </div>
    </div>
  )
}

export const metadata: Metadata = {
  description: 'Choose a new password for your account.',
  openGraph: mergeOpenGraph({
    title: 'Reset Password',
    url: '/reset-password',
  }),
  // The address holds the reset token: do not send it to other sites, do not index the page.
  referrer: 'no-referrer',
  robots: { index: false, follow: false },
  title: 'Reset Password',
}