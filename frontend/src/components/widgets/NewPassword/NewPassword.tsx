'use client'

import { useState } from 'react'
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
  const [saved, setSaved] = useState(false)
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
          <Link className={styles.button} href={PAGES.LOGIN}>
            На страницу авторизации
          </Link>
        </div>
      ) : (
        <form
          className={styles.form}
          noValidate
          onSubmit={handleSubmit(() => {
            alert('Форма смены пароля отправлена')
            setSaved(true)
          })}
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
          <button
            className={styles.button}
            aria-disabled={!isValid || isSubmitting}
            disabled={isSubmitting}
          >
            Сохранить
          </button>
        </form>
      )}
    </AuthShell>
  )
}
export default NewPassword
