import { TRPCError } from '@trpc/server'

export type ParticipantRole = { id: string; isAdmin: boolean }

// Every Admin-only action in this feature calls this first. Kept dependency-free
// so it's unit-testable under jest, which can't load this repo's ESM-only trpc/auth module graph.
export function requireAdmin(ctx: { participant: ParticipantRole }) {
  if (!ctx.participant.isAdmin) throw new TRPCError({ code: 'FORBIDDEN' })
}
