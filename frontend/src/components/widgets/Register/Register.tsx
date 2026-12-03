'use client'

import { useForm } from 'react-hook-form'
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
import Link from 'next/link'
import { PAGES } from '@/shared/configs/pages.config'
import { zodResolver } from '@hookform/resolvers/zod'
import { registerSchema } from '@/shared/schemes/auth.schema'
import AuthShell from '@/components/ui/AuthShell/AuthShell'
import FormField from '@/components/ui/FormField/FormField'
import SocialAuth from '@/components/ui/SocialAuth/SocialAuth'
import styles from './Register.module.scss'

const Register = () => {
  const captcha = useRef<RecaptchaHandle>(null)
  const router = useRouter()
  const [serverError, setServerError] = useState('')
  const [message, setMessage] = useState('')
  const {
    register,
    handleSubmit,
    formState: { errors, isValid, isSubmitting, isSubmitted },
  } = useForm({
    resolver: zodResolver(registerSchema),
    mode: 'onChange',
    defaultValues: {
      name: '',
      email: '',
      password: '',
      confirmPassword: '',
      consent: false,
    },
  })
  return (
    <AuthShell title="Регистрация">
      <form
        className={styles.form}
        noValidate
        onSubmit={(event) =>
          handleSubmit(async ({ name, email, password }) => {
            setServerError('')
            setMessage('')
            try {
              const data = requireAuthSuccess(
                await authService.signUp(
                  name,
                  email,
                  password,
                  captcha.current!.token()
                )
              )
              if (data?.token) router.replace(PAGES.ACCOUNT)
              else
                setMessage(
                  'Аккаунт создан. Если требуется подтверждение почты, перейдите по ссылке из письма, затем войдите.'
                )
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
          label="Имя"
          autoComplete="name"
          {...register('name')}
          error={errors.name?.message}
        />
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
          autoComplete="new-password"
          {...register('password', { deps: ['confirmPassword'] })}
          error={errors.password?.message}
          hint="Пароль должен содержать не менее 8 символов и не должен содержать пробелов"
        />
        <FormField
          showError={isSubmitted}
          label="Подтверждение пароля"
          type="password"
          autoComplete="new-password"
          {...register('confirmPassword')}
          error={errors.confirmPassword?.message}
        />
        <div className={styles.consent}>
          <span className={styles.checkboxWrapper}>
            <input
              id="consent"
              type="checkbox"
              className={styles.checkbox}
              {...register('consent')}
              aria-invalid={!!errors.consent}
              aria-describedby={
                isSubmitted && errors.consent ? 'consent-error' : undefined
              }
            />
            <svg
              className={styles.checkmark}
              viewBox="0 0 24 24"
              fill="none"
              aria-hidden="true"
            >
              <path
                d="m4 12 5 5L20 6"
                pathLength="1"
                stroke="currentColor"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </span>
          <span>
            <label htmlFor="consent">Согласен на </label>
            <Link
              className={styles.policy}
              href={PAGES.PRIVACY_POLICY}
              target="_blank"
              rel="noopener noreferrer"
            >
              обработку персональных данных
            </Link>
          </span>
        </div>
        {isSubmitted && errors.consent && (
          <p id="consent-error" className={styles.consentError} role="alert">
            {errors.consent.message}
          </p>
        )}
        <Recaptcha ref={captcha} />
        <button
          className={styles.button}
          aria-disabled={!isValid || isSubmitting}
          disabled={isSubmitting}
        >
          {isSubmitting ? 'Регистрация…' : 'Зарегистрироваться'}
        </button>
      </form>
      <AuthMessage message={serverError} error />
      <AuthMessage message={message} />
      <SocialAuth />
      <div className={styles.links}>
        <p className={styles.linkRow}>
          Уже есть аккаунт?
          <Link className={styles.link} href={PAGES.LOGIN}>
            Авторизоваться
          </Link>
        </p>
      </div>
    </AuthShell>
  )
}
export default Register
