'use client'

import { useForm } from 'react-hook-form'
import Link from 'next/link'
import { PAGES } from '@/shared/configs/pages.config'
import { zodResolver } from '@hookform/resolvers/zod'
import { registerSchema } from '@/shared/schemes/auth.schema'
import AuthShell from '@/components/ui/AuthShell/AuthShell'
import FormField from '@/components/ui/FormField/FormField'
import SocialAuth from '@/components/ui/SocialAuth/SocialAuth'
import styles from './Register.module.scss'

const Register = () => {
  const {
    register,
    handleSubmit,
    formState: { errors, isValid, isSubmitting, isSubmitted },
  } = useForm({
    resolver: zodResolver(registerSchema),
    mode: 'onChange',
    defaultValues: {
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
        onSubmit={handleSubmit(() => alert('Форма регистрации отправлена'))}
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
            <button
              className={styles.policy}
              type="button"
              onClick={() =>
                alert(
                  'Документ об обработке персональных данных пока не добавлен'
                )
              }
            >
              обработку персональных данных
            </button>
          </span>
        </div>
        {isSubmitted && errors.consent && (
          <p id="consent-error" className={styles.consentError} role="alert">
            {errors.consent.message}
          </p>
        )}
        <button
          className={styles.button}
          aria-disabled={!isValid || isSubmitting}
          disabled={isSubmitting}
        >
          Зарегистрироваться
        </button>
      </form>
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
