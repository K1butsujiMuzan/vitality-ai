import { requestSession } from '@/shared/lib/session-request'

export async function GET(request: Request) {
  const response = await requestSession(request.headers.get('cookie') || '')
  response.headers.set('cache-control', 'no-store')
  if (response.ok) {
    const session = await response.json()
    if (session?.session) delete session.session.token
    return Response.json(session, { headers: response.headers })
  }
  return response
}
