'use client'

import { useEffect, useRef, useState } from 'react'
import { useIsMounted } from '@/hooks/useIsMounted'
import {
  departmentAnalysis,
  validDepartmentFile,
  type AnalysisJob,
  type AnalysisUnit,
  type Competency,
} from '@/services/department-analysis.service'
import {
  errorStatus,
  errorText,
  WorkspaceError,
} from '@/services/workspace.service'
import { Loading, PanelError } from '../Dashboard/WorkspacePanels'
import styles from './DepartmentAnalysis.module.scss'

export const departmentAnalysisHref = '/?section=department-analysis'
export const profileReviewHref = '/department-analysis/profiles'
const jobPollInterval = 5000
const jobPollLimit = 5 * 60 * 1000

export function departmentMessage(error: unknown) {
  const status = errorStatus(error)
  if (status === 404) return 'Документ или задача недоступны.'
  if (status === 413)
    return 'Файл превышает лимит загрузки. Допустимый размер — до 10 МиБ.'
  if (error instanceof WorkspaceError && status === 400) {
    if (error.issues.length)
      return error.issues.map(({ message }) => message).join(' ')
    return /[а-яё]/i.test(error.message)
      ? error.message
      : 'Проверьте формат файла и обязательные поля.'
  }
  return errorText(error)
}

export function useDepartmentAction() {
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<{ message: string; status?: number }>()
  const active = useRef<AbortController | null>(null)
  useEffect(() => () => active.current?.abort(), [])

  async function run(
    action: (signal: AbortSignal) => Promise<void>,
    onConflict?: () => void
  ) {
    if (active.current) return
    const controller = new AbortController()
    active.current = controller
    setProblem(undefined)
    setBusy(true)
    try {
      await action(controller.signal)
    } catch (issue) {
      if (controller.signal.aborted) return
      const status = errorStatus(issue)
      if (status === 409) onConflict?.()
      setProblem({ status, message: departmentMessage(issue) })
    } finally {
      active.current = null
      if (!controller.signal.aborted) setBusy(false)
    }
  }

  return { busy, problem, run, clearProblem: () => setProblem(undefined) }
}

export function useDepartmentJob(id: string, kind: AnalysisJob['kind']) {
  const [job, setJob] = useState<AnalysisJob>()
  const [problem, setProblem] = useState<{ message: string; status?: number }>()
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    const deadline = Date.now() + jobPollLimit
    let timer: ReturnType<typeof setTimeout> | undefined

    async function check() {
      if (Date.now() >= deadline) {
        setProblem({
          message:
            'Анализ ещё не завершён. Автоматическая проверка приостановлена. Можно проверить статус той же задачи.',
        })
        return
      }
      try {
        const next = await departmentAnalysis.job(id, controller.signal)
        if (controller.signal.aborted) return
        setProblem(undefined)
        setJob(next)
        if (
          next.kind === kind &&
          (next.status === 'CREATED' || next.status === 'PROCESSING')
        )
          timer = setTimeout(check, jobPollInterval)
      } catch (issue) {
        if (!controller.signal.aborted)
          setProblem({
            message: departmentMessage(issue),
            status: errorStatus(issue),
          })
      }
    }

    void check()
    return () => {
      controller.abort()
      clearTimeout(timer)
    }
  }, [id, kind, attempt])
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

export function JobStatus({
  job,
  problem,
  reload,
  onRetry,
}: {
  job?: AnalysisJob
  problem?: { message: string; status?: number }
  reload: () => void
  onRetry: () => void
}) {
  if (problem)
    return (
      <PanelError
        message={problem.message}
        status={problem.status}
        retry={problem.status === 401 ? undefined : reload}
      />
    )
  if (job?.status === 'FAILED') {
    const code = typeof job.error === 'string' ? job.error : job.error?.code
    const message =
      code === 'NO_READABLE_TEXT'
        ? 'В документе нет доступного текста или его не удалось распознать.'
        : code === 'PROCESSING_INTERRUPTED'
          ? 'Обработка прервалась. Можно запустить анализ заново.'
          : 'Анализ завершился ошибкой. Можно запустить его заново.'
    return <PanelError message={message} retry={onRetry} />
  }
  if (job?.status === 'SUCCESS') {
    if (job.result) return null
    return <PanelError message="Результат задачи недоступен." retry={reload} />
  }
  if (job && job.status !== 'CREATED' && job.status !== 'PROCESSING')
    return (
      <PanelError
        message="Сервер вернул неизвестный статус. Можно проверить состояние задачи ещё раз."
        retry={reload}
      />
    )
  return (
    <Loading>
      {job?.status === 'CREATED'
        ? 'В очереди'
        : job?.status === 'PROCESSING'
          ? 'Анализируем документ'
          : 'Проверяем состояние задачи'}
    </Loading>
  )
}

export function DepartmentFileInput({
  file,
  onChange,
  label = 'Документ PDF или DOCX',
  disabled,
}: {
  file?: File
  onChange: (file?: File) => void
  label?: string
  disabled?: boolean
}) {
  const mounted = useIsMounted()
  const [error, setError] = useState('')
  return (
    <div className={styles.filePicker}>
      <label>
        <span>{label}</span>
        <input
          type="file"
          accept=".pdf,.docx"
          disabled={disabled || !mounted}
          onChange={(event) => {
            const selected = event.target.files?.[0]
            event.target.value = ''
            if (!selected) return
            if (!validDepartmentFile(selected)) {
              setError('Выберите PDF или DOCX размером до 10 МиБ.')
              return
            }
            setError('')
            onChange(selected)
          }}
        />
      </label>
      {file && (
        <div className={styles.row}>
          <span>
            {file.name} ·{' '}
            {(file.size / (1024 * 1024)).toLocaleString('ru-RU', {
              maximumFractionDigits: 2,
              minimumFractionDigits: 2,
            })}{' '}
            МиБ
          </span>
          <button
            type="button"
            disabled={disabled}
            onClick={() => onChange(undefined)}
          >
            Убрать файл
          </button>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  )
}

export function unitLabel(unit: Pick<AnalysisUnit, 'number' | 'page'>) {
  return [
    unit.number ? 'Пункт ' + unit.number : '',
    unit.page ? 'Страница ' + unit.page : '',
  ]
    .filter(Boolean)
    .join(' · ')
}

export function Warnings({
  warnings,
  compact,
}: {
  warnings: string[]
  compact?: boolean
}) {
  if (!warnings.length) return null
  if (compact)
    return <span className={styles.coverage}>Обработана часть документа</span>
  return (
    <aside className={styles.warning}>
      <strong>Анализ выполнен частично</strong>
      <ul>
        {warnings.map((warning, index) => (
          <li key={index}>{warning}</li>
        ))}
      </ul>
    </aside>
  )
}

export function Competencies({ items }: { items: Competency[] }) {
  if (!items.length) return null
  return (
    <ul className={styles.competencies}>
      {items.map((item) => (
        <li key={item.id}>
          <strong>{item.name}</strong>
          {unitLabel(item) && <small>{unitLabel(item)}</small>}
          {item.quote && <blockquote>{item.quote}</blockquote>}
        </li>
      ))}
    </ul>
  )
}
