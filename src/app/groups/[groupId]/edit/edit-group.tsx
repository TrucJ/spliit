'use client'

import { GroupForm } from '@/components/group-form'
import { useToast } from '@/components/ui/use-toast'
import { RuntimeFeatureFlags } from '@/lib/featureFlags'
import { trpc } from '@/trpc/client'
import { TRPCClientError } from '@trpc/client'
import { useTranslations } from 'next-intl'
import { useCurrentGroup } from '../current-group-context'

export const EditGroup = ({
  runtimeFeatureFlags,
}: {
  runtimeFeatureFlags: RuntimeFeatureFlags
}) => {
  const { groupId } = useCurrentGroup()
  const { data, isLoading } = trpc.groups.getDetails.useQuery({ groupId })
  const { mutateAsync } = trpc.groups.update.useMutation()
  const utils = trpc.useUtils()
  const t = useTranslations('GroupForm.ErrorToast')
  const { toast } = useToast()

  if (isLoading) return <></>

  return (
    <GroupForm
      group={data?.group}
      onSubmit={async (groupFormValues, participantId) => {
        try {
          await mutateAsync({ groupId, participantId, groupFormValues })
        } catch (error) {
          const code =
            error instanceof TRPCClientError ? error.data?.code : undefined
          toast({
            title: t('title'),
            description:
              code === 'FORBIDDEN'
                ? t('forbiddenDescription')
                : code === 'CONFLICT'
                  ? t('conflictDescription')
                  : t('description'),
            variant: 'destructive',
          })
          return
        }
        await utils.groups.invalidate()
      }}
      protectedParticipantIds={data?.participantsWithExpenses}
      enableGroupDeletion={runtimeFeatureFlags.enableGroupDeletion}
      viewerIsAdmin={data?.viewerIsAdmin}
      viewerParticipantId={data?.viewerParticipantId}
    />
  )
}
