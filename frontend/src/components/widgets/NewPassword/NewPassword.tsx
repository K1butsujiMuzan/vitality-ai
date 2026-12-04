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
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { newPasswordSchema } from '@/shared/schemes/auth.schema'
import { PAGES } from '@/shared/configs/pages.config'
import AuthShell from '@/components/ui/AuthShell/AuthShell'
import FormField from '@/components/ui/FormField/FormField'
import styles from './NewPassword.module.scss'

const NewPassword = () => {
  const captcha = useRef<RecaptchaHandle>(null)
  const [captchaVerified, setCaptchaVerified] = useState(false)
  const [saved, setSaved] = useState(false)
  const [serverError, setServerError] = useState('')
  const {
    register,
    handleSubmit,
    formState: { errors, isValid, isSubmitting, isSubmitted },
  } = useForm({
    resolver: zodResolver(newPasswordSchema),
    mode: 'onChange',
    defaultValues: { password: '', confirmPassword: '' },
  })
  return (
    <AuthShell title={saved ? 'Пароль обновлён' : 'Смена пароля'}>
      {saved ? (
        <div className={styles.success} role="status">
          <p className={styles.description}>
            Теперь вы можете войти с новым паролем
          </p>
          <Image
            className={styles.illustration}
            src="/images/auth/lock.gif"
            alt="Замок с галочкой"
            width={225}
            height={225}
            unoptimized
          />
          <Link prefetch={false} className={styles.button} href={PAGES.LOGIN}>
            На страницу авторизации
          </Link>
        </div>
      ) : (
        <form
          className={styles.form}
          noValidate
          onSubmit={(event) =>
            handleSubmit(async ({ password }) => {
              setServerError('')
              const params = new URLSearchParams(window.location.search)
              const token = params.get('token')
              if (!token || params.has('error')) {
                setServerError(
                  'Ссылка восстановления недействительна. Запросите новое письмо.'
                )
                return
              }
              try {
                requireAuthSuccess(
                  await authService.resetPassword(
                    password,
                    token,
                    captcha.current!.token()
                  )
                )
                window.history.replaceState(null, '', PAGES.NEW_PASSWORD)
                setSaved(true)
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
            label="Новый пароль"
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
          <Recaptcha ref={captcha} onVerifiedChange={setCaptchaVerified} />
          <button
            className={styles.button}
            aria-disabled={!isValid || !captchaVerified || isSubmitting}
            disabled={!isValid || !captchaVerified || isSubmitting}
          >
            {isSubmitting ? 'Сохранение…' : 'Сохранить'}
          </button>
        </form>
      )}
      <AuthMessage message={serverError} error />
      {serverError && (
        <Link
          prefetch={false}
          className={styles.retry}
          href={PAGES.RESET_PASSWORD}
        >
          Запросить новое письмо
        </Link>
      )}
    </AuthShell>
  )
}
export default NewPassword
