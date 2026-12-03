'use client'

import Link from 'next/link'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { loginSchema } from '@/shared/schemes/auth.schema'
import { PAGES } from '@/shared/configs/pages.config'
import AuthShell from '@/components/ui/AuthShell/AuthShell'
import FormField from '@/components/ui/FormField/FormField'
import SocialAuth from '@/components/ui/SocialAuth/SocialAuth'
import styles from './LogIn.module.scss'

const LogIn = () => {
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
        onSubmit={handleSubmit(() => alert('Форма авторизации отправлена'))}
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
        <button
          className={styles.button}
          aria-disabled={!isValid || isSubmitting}
          disabled={isSubmitting}
        >
          Войти
        </button>
      </form>
      <SocialAuth />
      <div className={styles.links}>
        <p className={styles.linkRow}>
          Впервые у нас?
          <Link className={styles.link} href={PAGES.REGISTER}>
            Зарегистрироваться
          </Link>
        </p>
        <p className={styles.linkRow}>
          Забыли пароль?
          <Link className={styles.link} href={PAGES.RESET_PASSWORD}>
            Восстановить
          </Link>
        </p>
      </div>
    </AuthShell>
  )
}
export default LogIn
