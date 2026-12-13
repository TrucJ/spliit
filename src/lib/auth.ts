import { env } from '@/lib/env'
import { prisma } from '@/lib/prisma'
import { PrismaAdapter } from '@auth/prisma-adapter'
import NextAuth from 'next-auth'
import Google from 'next-auth/providers/google'

const SESSION_MAX_AGE_SECONDS = 30 * 24 * 60 * 60 // FR-005: 30-day session lifetime

export const { handlers, auth, signIn, signOut } = NextAuth({
  adapter: PrismaAdapter(prisma),
  providers:
    env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
      ? [
          Google({
            clientId: env.GOOGLE_CLIENT_ID,
            clientSecret: env.GOOGLE_CLIENT_SECRET,
          }),
        ]
      : [],
  session: {
    strategy: 'database',
    maxAge: SESSION_MAX_AGE_SECONDS,
  },
  events: {
    async signIn({ user }) {
      if (!user.email) return
      // research.md Decision 7/9, FR-014: retroactively link any Participant
      // rows this email was added to before it ever signed in.
      await prisma.participant.updateMany({
        where: { email: user.email.toLowerCase(), userId: null },
        data: { userId: user.id },
      })
    },
  },
})
