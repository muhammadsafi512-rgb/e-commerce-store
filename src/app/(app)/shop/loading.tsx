import React from 'react'

export default function Loading() {
  return (
    <div aria-busy="true" className="container pb-24 pt-12 md:pt-16">
      <div className="h-12 w-56 animate-pulse bg-card" />
      <ul className="mt-16 grid grid-cols-2 gap-x-3 gap-y-8 lg:grid-cols-4 lg:gap-x-6">
        {Array.from({ length: 8 }, (_, index) => (
          <li className="aspect-square animate-pulse bg-card" key={index} />
        ))}
      </ul>
    </div>
  )
}