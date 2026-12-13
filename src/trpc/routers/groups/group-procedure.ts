import { auth } from '@/lib/auth'
import { env } from '@/lib/env'
import { prisma } from '@/lib/prisma'
import { baseProcedure } from '@/trpc/init'
import { TRPCError } from '@trpc/server'
import { z } from 'zod'

export async function isGroupParticipant(
  groupId: string,
  email: string,
): Promise<boolean> {
  const participant = await prisma.participant.findFirst({
    where: { groupId, email: email.toLowerCase() },
    select: { id: true },
  })
  return participant !== null
}

export type GroupAccessResult =
  | { status: 'not-configured' }
  | { status: 'signed-out' }
  | { status: 'forbidden' }
  | { status: 'ok' }

// Used by layout.tsx (T017) and list.procedure.ts/getGroups (T036), which
// need the signed-out/forbidden/not-configured distinction for UI purposes
// that groupProcedure's single UNAUTHORIZED/FORBIDDEN split doesn't carry.
export async function checkGroupAccess(
  groupId: string,
): Promise<GroupAccessResult> {
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET || !env.AUTH_SECRET) {
    return { status: 'not-configured' }
  }
  const session = await auth()
  const email = session?.user?.email
  if (!email) return { status: 'signed-out' }
  return (await isGroupParticipant(groupId, email))
    ? { status: 'ok' }
    : { status: 'forbidden' }
}

export const groupProcedure = baseProcedure
  .input(z.object({ groupId: z.string().min(1) }))
  .use(async ({ ctx, input, next }) => {
    const email = ctx.session?.user?.email
    if (!email) throw new TRPCError({ code: 'UNAUTHORIZED' })
    if (!(await isGroupParticipant(input.groupId, email))) {
      throw new TRPCError({ code: 'FORBIDDEN' })
    }
    return next()
  })
