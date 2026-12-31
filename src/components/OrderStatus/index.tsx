import { OrderStatus as StatusOptions } from '@/payload-types'
import { cn } from '@/utilities/cn'

type Props = {
  status: StatusOptions
  className?: string
}

export const OrderStatus: React.FC<Props> = ({ status, className }) => {
  return (
    <div
      className={cn(
        'font-heading w-fit border px-2 py-0.5 text-xs font-medium uppercase tracking-[0.12em]',
        {
          'border-warning text-warning': status === 'processing',
          'border-brand text-brand': status === 'completed',
          'border-error text-error': status === 'cancelled',
          'text-muted-foreground': status === 'refunded',
        },
        className,
      )}
    >
      {status}
    </div>
  )
}