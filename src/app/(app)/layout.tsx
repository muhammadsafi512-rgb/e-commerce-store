import type { ReactNode } from 'react'

import { AdminBar } from '@/components/AdminBar'
import { Footer } from '@/components/Footer'
import { Header } from '@/components/Header'
import { LivePreviewListener } from '@/components/LivePreviewListener'
import { Providers } from '@/providers'
import { Jost, Karla } from 'next/font/google'
import React from 'react'
import './globals.css'

// Storefront fonts (decisions #57). next/font downloads them at build time and self-hosts them.
const jost = Jost({ subsets: ['latin'], variable: '--font-jost', display: 'swap' })
const karla = Karla({ subsets: ['latin'], variable: '--font-karla', display: 'swap' })

export default async function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      className={`${jost.variable} ${karla.variable}`}
      data-theme="light"
      lang="en"
      suppressHydrationWarning
    >
      <head>
        <link href="/favicon.ico" rel="icon" sizes="32x32" />
        <link href="/favicon.svg" rel="icon" type="image/svg+xml" />
      </head>
      <body>
        <Providers>
          <AdminBar />
          <LivePreviewListener />

          <Header />
          <main>{children}</main>
          <Footer />
        </Providers>
      </body>
    </html>
  )
}