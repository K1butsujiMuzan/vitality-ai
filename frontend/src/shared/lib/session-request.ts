import { copyAuthCookies, getAuthCookies, getAuthURL } from './auth-upstream'

export const hasSessionCookie = (cookie: string) =>
  cookie
    .split(';')
    .some((part) =>
      /^(?:__Secure-|__Host-)?better-auth\.session_token=.+$/.test(part.trim())
    )

export async function requestSession(cookie: string): Promise<Response> {
  if (!hasSessionCookie(cookie)) return Response.json(null)
  try {
    const response = await fetch(getAuthURL() + '/get-session', {
      headers: { cookie: getAuthCookies(cookie) },
      redirect: 'manual',
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
    })
    if (response.status === 401) return Response.json(null)
    if (!response.ok) return unavailable()
    const session = await response.json()
    if (session !== null && (!session?.user || !session?.session))
      return unavailable()
    const headers = new Headers({ 'cache-control': 'no-store' })
    copyAuthCookies(response.headers, headers)
    return Response.json(session, { headers })
  } catch {
    return unavailable()
  }
}

const unavailable = () =>
  Response.json(
    { message: 'Сервис авторизации временно недоступен. Попробуйте ещё раз.' },
    { status: 503, headers: { 'cache-control': 'no-store' } }
  )
