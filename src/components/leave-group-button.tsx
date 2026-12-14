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
import { LogOut } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useRouter } from 'next/navigation'
import { useState } from 'react'

type Props = {
  groupId: string
}

export function LeaveGroupButton({ groupId }: Props) {
  const { mutateAsync } = trpc.groups.leave.useMutation()
  const utils = trpc.useUtils()
  const t = useTranslations('LeaveGroupButton')
  const { toast } = useToast()
  // Covers the redirect as well as the mutation.
  const [isSubmitting, setIsSubmitting] = useState(false)
  const router = useRouter()

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button type="button" title={t('title')} variant="outline">
          <LogOut className="w-4 h-4 mr-2" /> {t('title')}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start">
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
              await mutateAsync({ groupId })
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
              setIsSubmitting(false)
              return
            }
            await utils.groups.invalidate()
            router.push('/groups')
          }}
        >
          <p>{t('description')}</p>
          <Button
            type="submit"
            variant="destructive"
            disabled={isSubmitting}
          >
            {t('title')}
          </Button>
        </form>
      </PopoverContent>
    </Popover>
  )
}
