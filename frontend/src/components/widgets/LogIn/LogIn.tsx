'use client'

import Link from 'next/link'
import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  authService,
  getAuthError,
  requireAuthSuccess,
} from '@/services/auth.service'
import Recaptcha, {
  type RecaptchaHandle,
} from '@/components/ui/Recaptcha/Recaptcha'
import AuthMessage from '@/components/ui/AuthMessage/AuthMessage'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { loginSchema } from '@/shared/schemes/auth.schema'
import { PAGES } from '@/shared/configs/pages.config'
import AuthShell from '@/components/ui/AuthShell/AuthShell'
import FormField from '@/components/ui/FormField/FormField'
import SocialAuth from '@/components/ui/SocialAuth/SocialAuth'
import styles from './LogIn.module.scss'

const LogIn = () => {
  const captcha = useRef<RecaptchaHandle>(null)
  const [captchaVerified, setCaptchaVerified] = useState(false)
  const router = useRouter()
  const [serverError, setServerError] = useState('')
  const {
    register,
    handleSubmit,
    formState: { errors, isValid, isSubmitting, isSubmitted },
  } = useForm({
    resolver: zodResolver(loginSchema),
    mode: 'onChange',
    defaultValues: { email: '', password: '' },
  })
  return (
    <AuthShell title="Авторизация">
      <form
        className={styles.form}
        noValidate
        onSubmit={(event) =>
          handleSubmit(async ({ email, password }) => {
            setServerError('')
            try {
              const data = requireAuthSuccess(
                await authService.signIn(
                  email,
                  password,
                  captcha.current!.token()
                )
              )
              if (
                data &&
                'twoFactorRedirect' in data &&
                data.twoFactorRedirect
              ) {
                throw new Error(
                  'Вход в этот аккаунт требует дополнительного подтверждения. Обратитесь в поддержку.'
                )
              }
              router.replace(PAGES.MAIN)
            } catch (error) {
              setServerError(getAuthError(error))
            } finally {
              captcha.current?.reset()
            }
          })(event)
        }
      >
        <FormField
          showError={isSubmitted}
          label="Почта"
          type="email"
          autoComplete="email"
          {...register('email')}
          error={errors.email?.message}
        />
        <FormField
          showError={isSubmitted}
          label="Пароль"
          type="password"
          autoComplete="current-password"
          {...register('password')}
          error={errors.password?.message}
        />
        <Recaptcha ref={captcha} onVerifiedChange={setCaptchaVerified} />
        <button
          className={styles.button}
          aria-disabled={!isValid || !captchaVerified || isSubmitting}
          disabled={!isValid || !captchaVerified || isSubmitting}
        >
          {isSubmitting ? 'Вход…' : 'Войти'}
        </button>
      </form>
      <AuthMessage message={serverError} error />
      <SocialAuth />
      <div className={styles.links}>
        <p className={styles.linkRow}>
          Впервые у нас?
          <Link prefetch={false} className={styles.link} href={PAGES.REGISTER}>
            Зарегистрироваться
          </Link>
        </p>
        <p className={styles.linkRow}>
          Забыли пароль?
          <Link
            prefetch={false}
            className={styles.link}
            href={PAGES.RESET_PASSWORD}
          >
            Восстановить
          </Link>
        </p>
      </div>
    </AuthShell>
  )
}
export default LogIn
