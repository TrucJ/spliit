import { Button } from '@/components/ui/button'
import { Reimbursement } from '@/lib/balances'
import { Currency } from '@/lib/currency'
import {
  getParticipantDisplayName,
  ParticipantForDisplay,
} from '@/lib/participant-display'
import { formatCurrency } from '@/lib/utils'
import { useLocale, useTranslations } from 'next-intl'
import Link from 'next/link'

type Props = {
  reimbursements: Reimbursement[]
  participants: ParticipantForDisplay[]
  currency: Currency
  groupId: string
}

export function ReimbursementList({
  reimbursements,
  participants,
  currency,
  groupId,
}: Props) {
  const locale = useLocale()
  const t = useTranslations('Balances.Reimbursements')
  if (reimbursements.length === 0) {
    return <p className="text-sm pb-6">{t('noImbursements')}</p>
  }

  const getParticipant = (id: string) => participants.find((p) => p.id === id)
  const getParticipantName = (id: string) => {
    const participant = getParticipant(id)
    return participant ? getParticipantDisplayName(participant) : ''
  }
  return (
    <div className="text-sm">
      {reimbursements.map((reimbursement, index) => (
        <div
          className="py-4 flex justify-between"
          key={index}
          data-testid="reimbursement-row"
          data-from={getParticipantName(reimbursement.from)}
          data-to={getParticipantName(reimbursement.to)}
        >
          <div className="flex flex-col gap-1 items-start sm:flex-row sm:items-baseline sm:gap-4">
            <div>
              {t.rich('owes', {
                from: getParticipantName(reimbursement.from),
                to: getParticipantName(reimbursement.to),
                strong: (chunks) => <strong>{chunks}</strong>,
              })}
            </div>
            <Button variant="link" asChild className="-mx-4 -my-3">
              <Link
                href={`/groups/${groupId}/expenses/create?reimbursement=yes&from=${reimbursement.from}&to=${reimbursement.to}&amount=${reimbursement.amount}`}
              >
                {t('markAsPaid')}
              </Link>
            </Button>
          </div>
          <div>{formatCurrency(currency, reimbursement.amount, locale)}</div>
        </div>
      ))}
    </div>
  )
}
