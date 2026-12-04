import { createAuthClient } from 'better-auth/react'
import { fetchAuth } from './auth-fetch'

export const authClient = createAuthClient({
  basePath: '/api/auth',
  fetchOptions: { credentials: 'include', customFetchImpl: fetchAuth },
})
