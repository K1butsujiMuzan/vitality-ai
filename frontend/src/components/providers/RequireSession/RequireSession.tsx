import 'server-only'
import type { ReactNode } from 'react'
import { io } from 'next/cache'
import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { PAGES } from '@/shared/configs/pages.config'
import { requestSession } from '@/shared/lib/session-request'
import { getSessionUser, type SessionUser } from '@/shared/lib/session-user'
import SessionStatus from '@/components/ui/SessionStatus/SessionStatus'

export default async function RequireSession({
  children,
}: {
  children: (user: SessionUser) => ReactNode
}) {
  await io()
  const requestHeaders = await headers()
  const response = await requestSession(requestHeaders.get('cookie') || '')
  if (!response.ok) return <SessionStatus unavailable />
  const session: unknown = await response.json()
  if (!session) redirect(PAGES.WELCOME)
  const user = getSessionUser(session)
  if (!user) return <SessionStatus unavailable />
  return children(user)
}
