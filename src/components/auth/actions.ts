'use server'

import { signIn, signOut } from '@/lib/auth'

// Thin wrappers so SignInButton (a 'use client' component) only ever
// receives plain `() => Promise<void>` server action references, never an
// import of '@/lib/auth' itself (constitution Principle II: that file
// transitively imports Prisma).
export async function signInAction() {
  await signIn('google')
}

export async function signOutAction() {
  await signOut()
}
