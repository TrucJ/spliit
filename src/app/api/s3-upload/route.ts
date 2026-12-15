import { randomId } from '@/lib/api'
import { auth } from '@/lib/auth'
import { env } from '@/lib/env'
import { NextRequest, NextResponse } from 'next/server'
import { POST as route } from 'next-s3-upload/route'

const uploadHandler = route.configure({
  key(req, filename) {
    const [, extension] = filename.match(/(\.[^\.]*)$/) ?? [null, '']
    const timestamp = new Date().toISOString()
    const random = randomId()
    return `document-${timestamp}-${random}${extension.toLowerCase()}`
  },
  endpoint: env.S3_UPLOAD_ENDPOINT,
  // forcing path style is only necessary for providers other than AWS
  forcePathStyle: !!env.S3_UPLOAD_ENDPOINT,
})

// Every legitimate caller (attaching a receipt, scanning one into an expense)
// is already signed in by the time it reaches a group's expense form — this
// just closes the route to anyone calling it directly without a session.
export async function POST(req: NextRequest) {
  const session = await auth()
  if (!session?.user?.email) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  return uploadHandler(req)
}
