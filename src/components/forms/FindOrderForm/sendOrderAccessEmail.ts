'use server'

import configPromise from '@payload-config'
import { after } from 'next/server'
import { getPayload } from 'payload'

import { hasEmailProvider } from '@/email/emailAdapter'
import { sendOrderAccessLink } from '@/email/orderAccessEmail'
import { getServerSideURL } from '@/utilities/getURL'

type SendOrderAccessEmailArgs = {
  email: string
  orderID: string
}

type SendOrderAccessEmailResult = {
  success: boolean
  error?: string
}

export async function sendOrderAccessEmail({
  email,
  orderID,
}: SendOrderAccessEmailArgs): Promise<SendOrderAccessEmailResult> {
  // The lookup and the send run after the response, so a matching and a
  // non-matching request answer alike and take about the same time.
  after(async () => {
    const payload = await getPayload({ config: configPromise })

    await sendOrderAccessLink({
      payload,
      email,
      orderID,
      serverURL: getServerSideURL(),
      logLink: process.env.NODE_ENV === 'development' && !hasEmailProvider(),
    })
  })

  return { success: true }
}