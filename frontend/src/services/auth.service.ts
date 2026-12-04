import { getAuthError } from '@/shared/lib/auth-errors'
import { authClient } from '@/shared/lib/auth-client'
import { PAGES } from '@/shared/configs/pages.config'
import { fetchAuth } from '@/shared/lib/auth-fetch'
import { getSessionUser } from '@/shared/lib/session-user'

const captchaOptions = (token: string) => ({
  headers: { 'x-recaptcha-token': token },
})

export const authService = {
  signIn: (email: string, password: string, captcha: string) =>
    authClient.signIn.email({ email, password }, captchaOptions(captcha)),
  signUp: (name: string, email: string, password: string, captcha: string) =>
    authClient.signUp.email(
      {
        name,
        email,
        password,
      },
      captchaOptions(captcha)
    ),
  social: (provider: 'google' | 'github') =>
    authClient.signIn.social({
      provider,
      callbackURL: new URL(PAGES.MAIN, window.location.origin).href,
      errorCallbackURL: new URL(PAGES.LOGIN, window.location.origin).href,
    }),
  requestReset: (email: string, captcha: string) =>
    authClient.requestPasswordReset(
      {
        email,
        redirectTo: new URL(PAGES.NEW_PASSWORD, window.location.origin).href,
      },
      captchaOptions(captcha)
    ),
  resetPassword: (newPassword: string, token: string, captcha: string) =>
    authClient.resetPassword({ newPassword, token }, captchaOptions(captcha)),
}

export const openAuthenticatedHome = async () => {
  const response = await fetchAuth('/api/auth/get-session', {
    credentials: 'include',
    cache: 'no-store',
  })
  if (!response.ok)
    throw new Error(
      'Сервис авторизации временно недоступен. Попробуйте ещё раз.'
    )
  if (!getSessionUser(await response.json()))
    throw new Error(
      'Не удалось сохранить вход. Проверьте, разрешены ли cookies, и попробуйте войти снова.'
    )
  window.location.replace(PAGES.MAIN)
}

export { getAuthError } from '@/shared/lib/auth-errors'

export const requireAuthSuccess = <T>(result: {
  data: T
  error: { code?: string; message?: string; status?: number } | null
}) => {
  if (result.error) throw new Error(getAuthError(result.error))
  return result.data
}
