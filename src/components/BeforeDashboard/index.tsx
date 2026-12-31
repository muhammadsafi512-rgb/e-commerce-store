import { Banner } from '@payloadcms/ui'
import React from 'react'

import './index.scss'

const baseClass = 'before-dashboard'

export const BeforeDashboard: React.FC = () => {
  return (
    <div className={baseClass}>
      <Banner className={`${baseClass}__banner`} type="success">
        <h4>Cartwright Ceramics admin</h4>
      </Banner>
      <ul className={`${baseClass}__instructions`}>
        <li>
          {'Orders marked "Needs attention" must be checked by hand: see the reason on the order.'}
        </li>
        <li>
          {'Before saving a variant, check that its stock number is current. This screen can show an old value after a sale.'}
        </li>
        <li>
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a href="/">Open the storefront</a>
        </li>
      </ul>
    </div>
  )
}