import { auth } from '@/lib/auth'
import { env } from '@/lib/env'
import { prisma } from '@/lib/prisma'
import { baseProcedure } from '@/trpc/init'
import { TRPCError } from '@trpc/server'
import { z } from 'zod'

export type ParticipantRole = { id: string; isAdmin: boolean }

export async function findGroupParticipant(
  groupId: string,
  email: string,
): Promise<ParticipantRole | null> {
  return prisma.participant.findFirst({
    where: { groupId, email: email.toLowerCase() },
    select: { id: true, isAdmin: true },
  })
}

export async function isGroupParticipant(
  groupId: string,
  email: string,
): Promise<boolean> {
  return (await findGroupParticipant(groupId, email)) !== null
}

export type GroupAccessResult =
  | { status: 'not-configured' }
  | { status: 'signed-out' }
  | { status: 'forbidden' }
  | { status: 'ok' }

// Used by layout.tsx and list.procedure.ts/getGroups, which need the
// signed-out/forbidden/not-configured split that groupProcedure doesn't carry.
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
    const participant = await findGroupParticipant(input.groupId, email)
    if (!participant) throw new TRPCError({ code: 'FORBIDDEN' })
    return next({ ctx: { ...ctx, participant } })
  })

// Every Admin-only action in this feature calls this first.
export function requireAdmin(ctx: { participant: ParticipantRole }) {
  if (!ctx.participant.isAdmin) throw new TRPCError({ code: 'FORBIDDEN' })
}

// Group creation has no groupId yet, so groupProcedure's per-group lookup
// doesn't apply — this only needs "is anyone signed in".
export const authedProcedure = baseProcedure.use(async ({ ctx, next }) => {
  const email = ctx.session?.user?.email
  if (!email) throw new TRPCError({ code: 'UNAUTHORIZED' })
  return next({ ctx: { ...ctx, email } })
})
