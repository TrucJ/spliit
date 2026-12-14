import { assertKeepsAtLeastOneAdmin, getGroup, updateGroup } from '@/lib/api'
import { groupFormSchema } from '@/lib/schemas'
import { groupProcedure } from '@/trpc/routers/groups/group-procedure'
import { isGatedDiff } from '@/trpc/routers/groups/is-gated-diff'
import { TRPCError } from '@trpc/server'
import { z } from 'zod'

export const updateGroupProcedure = groupProcedure
  .input(
    z.object({
      groupFormValues: groupFormSchema,
      participantId: z.string().optional(),
    }),
  )
  .mutation(
    async ({ ctx, input: { groupId, groupFormValues, participantId } }) => {
      const existingGroup = await getGroup(groupId)
      if (!existingGroup) {
        throw new TRPCError({ code: 'NOT_FOUND', message: 'Invalid group ID' })
      }

      if (
        !ctx.participant.isAdmin &&
        isGatedDiff(existingGroup, groupFormValues, ctx.participant.id)
      ) {
        throw new TRPCError({
          code: 'FORBIDDEN',
          message: 'Requires the Admin role.',
        })
      }

      const removedAdminIds = existingGroup.participants
        .filter(
          (p) =>
            p.isAdmin &&
            !groupFormValues.participants.some((p2) => p2.id === p.id),
        )
        .map((p) => p.id)
      if (removedAdminIds.length > 0) {
        await assertKeepsAtLeastOneAdmin(groupId, removedAdminIds)
      }

      await updateGroup(groupId, existingGroup, groupFormValues, participantId)
    },
  )
