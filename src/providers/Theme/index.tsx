'use client'

import React, { createContext, useContext } from 'react'

import type { ThemeContextType } from './types'

/**
 * The storefront design is light only (decisions #57), so the theme is fixed. The hook is
 * kept because the checkout page and the toaster read it.
 */
const value: ThemeContextType = {
  setTheme: () => null,
  theme: 'light',
}

const ThemeContext = createContext(value)

export const ThemeProvider = ({ children }: { children: React.ReactNode }) => (
  <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
)

export const useTheme = (): ThemeContextType => useContext(ThemeContext)