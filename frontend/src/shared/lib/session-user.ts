export type SessionUser = { name: string; email: string }

export const getSessionUser = (value: unknown): SessionUser | null => {
  if (
    !value ||
    typeof value !== 'object' ||
    !('session' in value) ||
    !value.session ||
    !('user' in value)
  )
    return null
  const user = value.user
  if (
    !user ||
    typeof user !== 'object' ||
    !('name' in user) ||
    typeof user.name !== 'string' ||
    !('email' in user) ||
    typeof user.email !== 'string'
  )
    return null
  return { name: user.name, email: user.email }
}
