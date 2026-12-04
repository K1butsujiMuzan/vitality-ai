export const hasSessionCookie = (cookie: string) =>
  cookie
    .split(';')
    .some((part) => /^[^=]*[.]session_token=.+$/.test(part.trim()))

export async function requestSession(cookie: string): Promise<Response> {
  if (!hasSessionCookie(cookie)) return Response.json(null)
  const base = (
    process.env.AUTH_API_URL || 'http://vitality-ai.duckdns.org/api/auth'
  ).replace(/\/$/, '')
  try {
    const response = await fetch(base + '/get-session', {
      headers: { cookie },
      redirect: 'manual',
      cache: 'no-store',
      signal: AbortSignal.timeout(3000),
    })
    if (response.status === 401) return Response.json(null)
    if (!response.ok) return unavailable()
    const session = await response.json()
    if (session !== null && (!session?.user || !session?.session))
      return unavailable()
    const headers = new Headers({ 'cache-control': 'no-store' })
    for (const cookie of response.headers.getSetCookie())
      headers.append('set-cookie', cookie)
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
