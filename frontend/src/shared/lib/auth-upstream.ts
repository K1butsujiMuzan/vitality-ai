export const getAuthURL = () => {
  const url = new URL(
    process.env.AUTH_API_URL || 'https://vitality-ai.duckdns.org/api/auth'
  )
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  if (url.protocol !== 'https:' && !(local && url.protocol === 'http:'))
    throw new Error('Для сервера авторизации требуется HTTPS.')
  if (url.username || url.password || url.search || url.hash)
    throw new Error('Некорректный адрес сервера авторизации.')
  return url.href.replace(/\/$/, '')
}

const authCookie = /^(?:__Secure-|__Host-)?better-auth\.[\w.-]+=/

export const getAuthCookies = (cookie: string) =>
  cookie
    .split(';')
    .map((part) => part.trim())
    .filter((part) => authCookie.test(part))
    .join('; ')

export const copyAuthCookies = (source: Headers, target: Headers) => {
  for (const cookie of source.getSetCookie()) {
    if (!authCookie.test(cookie)) continue
    const parts = cookie.split(';').map((part) => part.trim())
    const attributes = parts
      .slice(1)
      .filter((part) => !/^(?:domain|path|samesite)=/i.test(part))
    if (!attributes.some((part) => /^httponly$/i.test(part)))
      attributes.push('HttpOnly')
    if (
      /^__(?:Secure|Host)-/.test(parts[0]) &&
      !attributes.some((part) => /^secure$/i.test(part))
    )
      attributes.push('Secure')
    target.append(
      'set-cookie',
      [parts[0], ...attributes, 'Path=/', 'SameSite=Lax'].join('; ')
    )
  }
}
