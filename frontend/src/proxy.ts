import { NextResponse, type NextRequest } from 'next/server'
import {
  getAccessRedirect,
  getRouteAccess,
} from '@/shared/configs/route-access.config'
import { requestSession } from '@/shared/lib/session-request'

export async function proxy(request: NextRequest) {
  if (getRouteAccess(request.nextUrl.pathname) === 'public')
    return NextResponse.next()
  const sessionResponse = await requestSession(
    request.headers.get('cookie') || ''
  )
  if (!sessionResponse.ok) {
    const response = NextResponse.next()
    response.headers.set('cache-control', 'private, no-store')
    return response
  }
  const session = sessionResponse.ok ? await sessionResponse.json() : null
  const destination = getAccessRedirect(
    request.nextUrl.pathname,
    Boolean(session)
  )
  const response = destination
    ? NextResponse.redirect(new URL(destination, request.url))
    : NextResponse.next()
  for (const cookie of sessionResponse.headers.getSetCookie())
    response.headers.append('set-cookie', cookie)
  response.headers.set('cache-control', 'private, no-store')
  return response
}

export const config = {
  matcher: [
    '/((?!api(?:/|$)|_next(?:/|$)|images(?:/|$)|fonts(?:/|$)|favicon.ico$|robots.txt$|sitemap.xml$).*)',
  ],
}
