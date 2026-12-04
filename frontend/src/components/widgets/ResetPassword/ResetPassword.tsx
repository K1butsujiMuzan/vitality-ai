'use client'

import { useRef, useState } from 'react'
import {
  authService,
  getAuthError,
  requireAuthSuccess,
} from '@/services/auth.service'
import Recaptcha, {
  type RecaptchaHandle,
} from '@/components/ui/Recaptcha/Recaptcha'
import AuthMessage from '@/components/ui/AuthMessage/AuthMessage'
import Image from 'next/image'
import Link from 'next/link'
import { PAGES } from '@/shared/configs/pages.config'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { resetPasswordSchema } from '@/shared/schemes/auth.schema'
import AuthShell from '@/components/ui/AuthShell/AuthShell'
import FormField from '@/components/ui/FormField/FormField'
import styles from './ResetPassword.module.scss'

const ResetPassword = () => {
  const captcha = useRef<RecaptchaHandle>(null)
  const [captchaVerified, setCaptchaVerified] = useState(false)
  const [sent, setSent] = useState(false)
  const [serverError, setServerError] = useState('')
  const {
    register,
    handleSubmit,
    formState: { errors, isValid, isSubmitting, isSubmitted },
  } = useForm({
    resolver: zodResolver(resetPasswordSchema),
    mode: 'onChange',
    defaultValues: { email: '' },
  })
  return (
    <AuthShell title={sent ? 'Проверьте почту' : 'Восстановление пароля'}>
      {sent ? (
        <div className={styles.success} role="status">
          <p className={styles.description}>
            Если аккаунт с этой почтой существует, на неё придёт инструкция по
            восстановлению пароля.
          </p>
          <Image
            className={styles.illustration}
            src="/images/auth/envelope.gif"
            alt="Письмо"
            width={225}
            height={225}
            unoptimized
          />
          <button
            className={styles.button}
            type="button"
            onClick={() => setSent(false)}
          >
            Вернуться
          </button>
        </div>
      ) : (
        <form
          className={styles.form}
          noValidate
          onSubmit={(event) =>
            handleSubmit(async ({ email }) => {
              setServerError('')
              try {
                requireAuthSuccess(
                  await authService.requestReset(
                    email,
                    captcha.current!.token()
                  )
                )
                setSent(true)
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
            hint="Введите почту, которую указали при регистрации"
          />
          <Recaptcha ref={captcha} onVerifiedChange={setCaptchaVerified} />
          <button
            className={styles.button}
            aria-disabled={!isValid || !captchaVerified || isSubmitting}
            disabled={!isValid || !captchaVerified || isSubmitting}
          >
            {isSubmitting ? 'Отправка…' : 'Подтвердить'}
          </button>
        </form>
      )}
      <AuthMessage message={serverError} error />
      {!sent && (
        <div className={styles.links}>
          <p className={styles.linkRow}>
            Впервые у нас?
            <Link
              prefetch={false}
              className={styles.link}
              href={PAGES.REGISTER}
            >
              Зарегистрироваться
            </Link>
          </p>
          <p className={styles.linkRow}>
            Уже есть аккаунт?
            <Link prefetch={false} className={styles.link} href={PAGES.LOGIN}>
              Авторизоваться
            </Link>
          </p>
        </div>
      )}
    </AuthShell>
  )
}
export default ResetPassword
