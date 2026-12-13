import { prisma } from '@/lib/prisma'

// Separated from auth.ts so this can be unit tested without constructing
// NextAuth's full config (adapter, providers, etc).
export async function linkParticipantsToUser(email: string, userId: string) {
  await prisma.participant.updateMany({
    where: { email: email.toLowerCase(), userId: null },
    data: { userId },
  })
}
