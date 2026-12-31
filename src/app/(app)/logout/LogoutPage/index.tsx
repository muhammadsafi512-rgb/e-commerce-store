'use client'

import { Button } from '@/components/ui/button'
import { useAuth } from '@/providers/Auth'
import Link from 'next/link'
import React, { Fragment, useEffect, useState } from 'react'

export const LogoutPage: React.FC = () => {
  const { logout } = useAuth()
  const [success, setSuccess] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    const performLogout = async () => {
      try {
        await logout()
        setSuccess('Logged out successfully.')
      } catch {
        setError('You are already logged out.')
      }
    }

    void performLogout()
  }, [logout])

  return (
    <Fragment>
      {(error || success) && (
        <div>
          <h1 className="mb-3 text-4xl font-light">{error || success}</h1>
          <p className="mb-8 text-muted-foreground">What would you like to do next?</p>
          <div className="flex flex-wrap gap-3">
            <Button asChild>
              <Link href="/shop">Continue shopping</Link>
            </Button>
            <Button asChild variant="outline">
              <Link href="/login">Log in again</Link>
            </Button>
          </div>
        </div>
      )}
    </Fragment>
  )
}