'use client'

import { useEffect, type ReactNode } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { authClient } from '@/shared/lib/auth-client'
import {
  getAccessRedirect,
  getRouteAccess,
} from '@/shared/configs/route-access.config'
import SessionStatus from '@/components/ui/SessionStatus/SessionStatus'

export default function RouteAccess({ children }: { children: ReactNode }) {
  const pathname = usePathname()
  const router = useRouter()
  const { data: session, isPending } = authClient.useSession()
  const destination = isPending
    ? null
    : getAccessRedirect(pathname, Boolean(session))
  useEffect(() => {
    if (destination) router.replace(destination)
  }, [destination, router])
  if (
    destination ||
    (isPending && getRouteAccess(pathname) === 'authenticated')
  )
    return <SessionStatus />
  return children
}
