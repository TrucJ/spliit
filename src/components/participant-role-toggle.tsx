'use client'

import { Button } from '@/components/ui/button'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { useToast } from '@/components/ui/use-toast'
import { trpc } from '@/trpc/client'
import { TRPCClientError } from '@trpc/client'
import { Loader2, ShieldMinus, ShieldPlus } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useState } from 'react'

type Props = {
  groupId: string
  participantId: string
  isAdmin: boolean
}

export function ParticipantRoleToggle({
  groupId,
  participantId,
  isAdmin,
}: Props) {
  const { mutateAsync } = trpc.groups.setRole.useMutation()
  const utils = trpc.useUtils()
  const t = useTranslations('ParticipantRoleToggle')
  const { toast } = useToast()
  const [isSubmitting, setIsSubmitting] = useState(false)

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          type="button"
          title={isAdmin ? t('demote') : t('promote')}
        >
          {isAdmin ? (
            <ShieldMinus className="w-4 h-4" />
          ) : (
            <ShieldPlus className="w-4 h-4" />
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end">
        <form
          className="[&_p]:text-sm flex flex-col gap-3"
          onSubmit={async (event) => {
            event.preventDefault()
            // The popover is portaled out of the group form in the DOM, but
            // React still bubbles the submit event up to it.
            event.stopPropagation()
            if (isSubmitting) return
            setIsSubmitting(true)
            try {
              await mutateAsync({ groupId, participantId, isAdmin: !isAdmin })
              await utils.groups.invalidate()
            } catch (error) {
              const isSoleAdmin =
                error instanceof TRPCClientError &&
                error.data?.code === 'CONFLICT'
              toast({
                title: t('ErrorToast.title'),
                description: isSoleAdmin
                  ? t('ErrorToast.soleAdminDescription')
                  : t('ErrorToast.description'),
                variant: 'destructive',
              })
            } finally {
              setIsSubmitting(false)
            }
          }}
        >
          <p>{isAdmin ? t('demoteConfirm') : t('promoteConfirm')}</p>
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting && (
              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
            )}
            {isAdmin ? t('demote') : t('promote')}
          </Button>
        </form>
      </PopoverContent>
    </Popover>
  )
}
