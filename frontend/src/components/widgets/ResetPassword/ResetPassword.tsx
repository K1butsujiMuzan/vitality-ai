'use client'

import { useState } from 'react'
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
  const [sent, setSent] = useState(false)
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
            Инструкция по восстановлению пароля отправлена на вашу почту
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
          onSubmit={handleSubmit(() => {
            alert('Форма восстановления пароля отправлена')
            setSent(true)
          })}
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
          <button
            className={styles.button}
            aria-disabled={!isValid || isSubmitting}
            disabled={isSubmitting}
          >
            Подтвердить
          </button>
        </form>
      )}
      {!sent && (
        <div className={styles.links}>
          <p className={styles.linkRow}>
            Впервые у нас?
            <Link className={styles.link} href={PAGES.REGISTER}>
              Зарегистрироваться
            </Link>
          </p>
          <p className={styles.linkRow}>
            Уже есть аккаунт?
            <Link className={styles.link} href={PAGES.LOGIN}>
              Авторизоваться
            </Link>
          </p>
        </div>
      )}
    </AuthShell>
  )
}
export default ResetPassword
