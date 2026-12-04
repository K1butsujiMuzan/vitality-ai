'use client'

import { useEffect } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { authClient } from '@/shared/lib/auth-client'
import { getAccessRedirect } from '@/shared/configs/route-access.config'

export default function RouteAccess() {
  const pathname = usePathname()
  const router = useRouter()
  const { data: session, isPending, error } = authClient.useSession()
  const destination =
    isPending || error ? null : getAccessRedirect(pathname, Boolean(session))
  useEffect(() => {
    if (destination) router.replace(destination)
  }, [destination, router])
  return null
}
