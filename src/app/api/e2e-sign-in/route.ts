import { env } from '@/lib/env'
import { prisma } from '@/lib/prisma'
import { randomUUID } from 'crypto'
import { NextResponse } from 'next/server'
import { z } from 'zod'

const bodySchema = z.object({ email: z.string().min(1) })

// Fakes a signed-in session for the Playwright suite, without a real Google
// round trip. 404s unless E2E_TEST_AUTH is set, which only compose.e2e.yaml does.
export async function POST(req: Request) {
  if (!env.E2E_TEST_AUTH) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 })
  }

  const parsed = bodySchema.safeParse(await req.json())
  if (!parsed.success) {
    return NextResponse.json({ error: 'email is required' }, { status: 400 })
  }
  const { email } = parsed.data

  const user = await prisma.user.upsert({
    where: { email },
    update: {},
    create: { email, name: email },
  })

  const sessionToken = randomUUID()
  const expires = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)
  await prisma.session.create({
    data: { sessionToken, userId: user.id, expires },
  })

  const response = NextResponse.json({ ok: true })
  // Matches Auth.js's own default database-session cookie (no __Secure- prefix
  // over plain http, which is all the e2e stack serves).
  response.cookies.set('authjs.session-token', sessionToken, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    expires,
  })
  return response
}
