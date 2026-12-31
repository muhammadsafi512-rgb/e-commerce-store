'use client'

import { FormError } from '@/components/forms/FormError'
import { FormItem } from '@/components/forms/FormItem'
import { Message } from '@/components/Message'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useAuth } from '@/providers/Auth'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import React, { useState } from 'react'
import { useForm } from 'react-hook-form'

import { MIN_PASSWORD_LENGTH, requestPasswordReset } from './resetPassword'

type FormData = {
  password: string
  passwordConfirm: string
}

export const ResetPasswordForm: React.FC<{ token: string }> = ({ token }) => {
  const { setUser } = useAuth()
  const router = useRouter()
  const [failure, setFailure] = useState<'link' | 'other' | null>(null)

  const {
    formState: { errors, isSubmitting },
    handleSubmit,
    register,
  } = useForm<FormData>()

  const onSubmit = async ({ password }: FormData) => {
    setFailure(null)
    const result = await requestPasswordReset({ password, token })

    if (!result.ok) {
      setFailure(result.reason)
      return
    }

    setUser(result.user)
    router.push(`/account?success=${encodeURIComponent('Your password has been changed.')}`)
    router.refresh()
  }

  if (!token || failure === 'link') {
    return (
      <div>
        <h1 className="mb-3 text-4xl font-light">Link not valid</h1>
        <p className="mb-8 text-muted-foreground">This password reset link is invalid, already used or expired.</p>
        <Button asChild className="h-13 w-full">
          <Link href="/forgot-password">Request a new link</Link>
        </Button>
      </div>
    )
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)}>
      <h1 className="mb-3 text-4xl font-light">Choose a new password</h1>

      <Message
        className="mb-6 mt-0"
        error={failure ? 'Your password could not be changed. Please try again.' : null}
      />

      <div className="my-8 flex flex-col gap-6">
        <FormItem>
          <Label htmlFor="password">
            New password
          </Label>
          <Input
            id="password"
            type="password"
            autoComplete="new-password"
            {...register('password', {
              required: 'Password is required.',
              minLength: {
                value: MIN_PASSWORD_LENGTH,
                message: `Use at least ${MIN_PASSWORD_LENGTH} characters.`,
              },
            })}
          />
          {errors.password && <FormError message={errors.password.message} />}
        </FormItem>

        <FormItem>
          <Label htmlFor="passwordConfirm">
            Confirm password
          </Label>
          <Input
            id="passwordConfirm"
            type="password"
            autoComplete="new-password"
            {...register('passwordConfirm', {
              required: 'Please confirm your password.',
              validate: (value, values) => value === values.password || 'The passwords do not match.',
            })}
          />
          {errors.passwordConfirm && <FormError message={errors.passwordConfirm.message} />}
        </FormItem>
      </div>

      <Button className="h-13 w-full" disabled={isSubmitting} type="submit">
        {isSubmitting ? 'Saving' : 'Change password'}
      </Button>
    </form>
  )
}