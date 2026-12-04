'use client'

import { useRouter } from 'next/navigation'
import { useTransition } from 'react'
import styles from './SessionStatus.module.scss'

export default function SessionStatus({
  unavailable = false,
}: {
  unavailable?: boolean
}) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  return (
    <section className={styles.status} aria-live="polite" aria-busy={pending}>
      <p>
        {unavailable
          ? 'Сервис авторизации временно недоступен. Не удалось проверить вход в аккаунт.'
          : 'Проверяем вход в аккаунт…'}
      </p>
      {unavailable && (
        <button
          disabled={pending}
          onClick={() => startTransition(() => router.refresh())}
        >
          {pending ? 'Проверяем…' : 'Повторить'}
        </button>
      )}
    </section>
  )
}
