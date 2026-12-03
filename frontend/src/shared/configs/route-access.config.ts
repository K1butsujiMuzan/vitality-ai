import { PAGES } from './pages.config'

const guestOnlyPaths: Set<string> = new Set([
  PAGES.WELCOME,
  PAGES.LOGIN,
  PAGES.REGISTER,
  PAGES.RESET_PASSWORD,
  PAGES.NEW_PASSWORD,
])

export const getRouteAccess = (pathname: string) => {
  const path = pathname.replace(/\/+$/, '') || '/'
  if (path === PAGES.PRIVACY_POLICY) return 'public'
  if (guestOnlyPaths.has(path)) return 'guest'
  return 'authenticated'
}

export const getAccessRedirect = (pathname: string, authenticated: boolean) => {
  const access = getRouteAccess(pathname)
  if (authenticated && access === 'guest') return PAGES.MAIN
  if (!authenticated && access === 'authenticated') return PAGES.WELCOME
  return null
}
