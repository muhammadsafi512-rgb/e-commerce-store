'use client'

import { FormError } from '@/components/forms/FormError'
import { FormItem } from '@/components/forms/FormItem'
import { Message } from '@/components/Message'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import React, { Fragment, useCallback, useState } from 'react'
import { useForm } from 'react-hook-form'

type FormData = {
  email: string
}

export const ForgotPasswordForm: React.FC = () => {
  const [error, setError] = useState('')
  const [success, setSuccess] = useState(false)

  const {
    formState: { errors, isSubmitting },
    handleSubmit,
    register,
  } = useForm<FormData>()

  const onSubmit = useCallback(async (data: FormData) => {
    const failed =
      'There was a problem while attempting to send you a password reset email. Please try again.'

    try {
      const response = await fetch('/api/users/forgot-password', {
        body: JSON.stringify(data),
        headers: {
          'Content-Type': 'application/json',
        },
        method: 'POST',
      })

      if (response.ok) {
        setSuccess(true)
        setError('')
      } else {
        setError(failed)
      }
    } catch {
      setError(failed)
    }
  }, [])

  return (
    <Fragment>
      {!success && (
        <React.Fragment>
          <h1 className="mb-3 text-4xl font-light">Forgot Password</h1>
          <div className="mb-8 text-muted-foreground">
            <p>Enter your email address and we will send you a link to choose a new password.</p>
          </div>
          <form onSubmit={handleSubmit(onSubmit)}>
            <Message className="mb-6 mt-0" error={error} />

            <FormItem className="mb-8">
              <Label htmlFor="email">
                Email address
              </Label>
              <Input
                id="email"
                {...register('email', { required: 'Please provide your email.' })}
                type="email"
              />
              {errors.email && <FormError message={errors.email.message} />}
            </FormItem>

            <Button className="h-13 w-full" disabled={isSubmitting} type="submit">
              {isSubmitting ? 'Sending' : 'Send reset link'}
            </Button>
          </form>
        </React.Fragment>
      )}
      {success && (
        <React.Fragment>
          <h1 className="mb-3 text-4xl font-light">Request submitted</h1>
          <div className="text-muted-foreground">
            <p>
              If an account exists for that address, we have sent it a link to reset the password.
              The link expires after one hour.
            </p>
          </div>
        </React.Fragment>
      )}
    </Fragment>
  )
}