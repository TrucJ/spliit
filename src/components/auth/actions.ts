'use server'

import { signIn, signOut } from '@/lib/auth'

// Thin wrappers so the 'use client' SignInButton never imports '@/lib/auth'
// itself (Principle II: that file transitively imports Prisma).
export async function signInAction() {
  await signIn('google')
}

export async function signOutAction() {
  await signOut()
}
