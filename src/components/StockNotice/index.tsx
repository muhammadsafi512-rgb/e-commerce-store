import { stockNoticeText, type LineAvailability } from '@/pricing/cartAvailability'

type Props = {
    availability: LineAvailability | null | undefined
    className?: string
}

/** Red not under a cart line that is sold out or short on stock (decision #50).
 * Renders nothing for a line that is fine. Display only: the server refuses the payment.
 */

export const    StockNotice: React.FC<Props> = ({ availability, className }) => {
    const text = stockNoticeText(availability)

    if (!text) return null

    return (
        <p
          className={['text-sm font-medium text-red-600 dark:text-red-400', className]
            .filter(Boolean).join(' ')}
            data-testid="stock-notice"
            role="status"
          >
            {text}
          </p>
    )
}