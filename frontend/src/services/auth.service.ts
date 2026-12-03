import { getAuthError } from '@/shared/lib/auth-errors'
import { authClient } from '@/shared/lib/auth-client'
import { PAGES } from '@/shared/configs/pages.config'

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
        callbackURL: new URL(PAGES.ACCOUNT, window.location.origin).href,
      },
      captchaOptions(captcha)
    ),
  social: (provider: 'google' | 'github') =>
    authClient.signIn.social({
      provider,
      callbackURL: new URL(PAGES.ACCOUNT, window.location.origin).href,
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

export { getAuthError } from '@/shared/lib/auth-errors'

export const requireAuthSuccess = <T>(result: {
  data: T
  error: { code?: string; message?: string; status?: number } | null
}) => {
  if (result.error) throw new Error(getAuthError(result.error))
  return result.data
}
