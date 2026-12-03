import { requestSession } from '@/shared/lib/session-request'

export async function GET(request: Request) {
  const response = await requestSession(request.headers.get('cookie') || '')
  response.headers.set('cache-control', 'no-store')
  return response
}
