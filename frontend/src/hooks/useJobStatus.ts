'use client'

import { useEffect, useState } from 'react'
import { errorStatus, errorText } from '@/services/workspace.service'

const interval = 5000
const maxChecks = 60

export function useJobStatus<T extends { status: string }>({
  id,
  read,
  isPending,
  describeError = errorText,
  maxUnchanged = maxChecks,
}: {
  id: string
  read: (id: string, signal: AbortSignal) => Promise<T>
  isPending: (job: T) => boolean
  describeError?: (error: unknown) => string
  maxUnchanged?: number
}) {
  const [job, setJob] = useState<T>()
  const [problem, setProblem] = useState<{ message: string; status?: number }>()
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout> | undefined
    let previous: string | undefined
    let unchanged = 0
    let checks = 0

    async function check() {
      try {
        const next = await read(id, controller.signal)
        if (controller.signal.aborted) return
        setJob(next)
        if (!isPending(next)) return

        checks++
        unchanged = next.status === previous ? unchanged + 1 : 1
        previous = next.status
        if (unchanged >= maxUnchanged || checks >= maxChecks) {
          setProblem({
            message:
              'Сервер пока возвращает тот же статус. Автоматическая проверка приостановлена. Нажмите «Повторить», чтобы проверить эту задачу ещё раз.',
          })
          return
        }
        timer = setTimeout(check, interval)
      } catch (issue) {
        if (!controller.signal.aborted)
          setProblem({
            message: describeError(issue),
            status: errorStatus(issue),
          })
      }
    }

    void check()
    return () => {
      controller.abort()
      clearTimeout(timer)
    }
  }, [id, attempt, read, isPending, describeError, maxUnchanged])

  return {
    job,
    problem,
    update: setJob,
    reload: () => {
      setProblem(undefined)
      setAttempt((value) => value + 1)
    },
  }
}
