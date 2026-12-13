import { updateGroup } from '@/lib/api'
import { groupFormSchema } from '@/lib/schemas'
import { groupProcedure } from '@/trpc/routers/groups/group-procedure'
import { z } from 'zod'

export const updateGroupProcedure = groupProcedure
  .input(
    z.object({
      groupFormValues: groupFormSchema,
      participantId: z.string().optional(),
    }),
  )
  .mutation(async ({ input: { groupId, groupFormValues, participantId } }) => {
    await updateGroup(groupId, groupFormValues, participantId)
  })
