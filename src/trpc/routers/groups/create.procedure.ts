import { createGroup } from '@/lib/api'
import { groupFormSchema } from '@/lib/schemas'
import { authedProcedure } from '@/trpc/routers/groups/group-procedure'
import { z } from 'zod'

export const createGroupProcedure = authedProcedure
  .input(
    z.object({
      groupFormValues: groupFormSchema,
    }),
  )
  .mutation(async ({ ctx, input: { groupFormValues } }) => {
    const group = await createGroup(groupFormValues, ctx.email)
    return { groupId: group.id }
  })
