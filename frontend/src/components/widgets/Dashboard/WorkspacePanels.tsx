'use client'

import { useEffect, useRef, useState, type FormEvent } from 'react'
import AppIcon from '@/components/ui/AppIcon/AppIcon'
import {
  errorText,
  fileURL,
  generationPending,
  poll,
  workspace,
  type Candidate,
  type Change,
  type Field,
  type Files,
  type Generation,
  type Manifest,
  type Rule,
  type Template,
  type Values,
} from '@/services/workspace.service'
import styles from './WorkspacePanels.module.scss'

export function useResource<T>(
  load: (signal: AbortSignal) => Promise<T>,
  key: string
) {
  const [result, setResult] = useState<{
    key: string
    data?: T
    error?: string
  }>()
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    void load(controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) setResult({ key, data })
      },
      (error: unknown) => {
        if (!controller.signal.aborted)
          setResult({ key, error: errorText(error) })
      }
    )
    return () => controller.abort()
  }, [load, key, attempt])
  return {
    data: result?.key === key ? result.data : undefined,
    error: result?.key === key ? result.error : undefined,
    reload: () => {
      setResult(undefined)
      setAttempt((value) => value + 1)
    },
  }
}

export function Loading({ children }: { children: string }) {
  return (
    <p className={styles.loading} role="status">
      <span aria-hidden="true" />
      {children}
    </p>
  )
}

export function PanelError({
  message,
  retry,
}: {
  message: string
  retry?: () => void
}) {
  return (
    <div className={styles.error} role="alert">
      <p>{message}</p>
      {retry && (
        <button type="button" onClick={retry}>
          Повторить
        </button>
      )}
    </div>
  )
}

export function TemplateList({
  items,
  choose,
}: {
  items: Template[]
  choose: (id: string) => void
}) {
  if (!items.length)
    return <p className={styles.muted}>Доступных утверждённых шаблонов нет.</p>
  return (
    <div className={styles.list}>
      {items.map((item) => (
        <button
          type="button"
          key={item.id}
          className={styles.item}
          onClick={() => choose(item.id)}
        >
          <AppIcon name="document" />
          <span>
            <strong>{item.title}</strong>
            <small>{item.description || item.kind}</small>
            {item.reason && <small>{item.reason}</small>}
          </span>
          <AppIcon name="chevron" />
        </button>
      ))}
    </div>
  )
}

const candidateStatuses: Record<string, string> = {
  CANDIDATE: 'Кандидат',
  REVIEW_REQUIRED: 'На проверке',
  APPROVED: 'Утверждён',
  REJECTED: 'Отклонён',
  ARCHIVED: 'В архиве',
}

export function CandidateList({ items }: { items: Candidate[] }) {
  if (!items.length)
    return <p className={styles.muted}>Нет доступных кандидатов.</p>
  return (
    <div className={styles.list}>
      {items.map((item) => (
        <details className={styles.panel} key={item.id}>
          <summary>
            {item.template.title} ·{' '}
            {candidateStatuses[item.status] || item.status}
          </summary>
          <p>
            {item.template.kind} · Версия {item.revision}
          </p>
          {item.provenance?.formedAt && (
            <p>
              Дата формирования:{' '}
              {new Date(item.provenance.formedAt).toLocaleDateString('ru-RU')}
            </p>
          )}
          {typeof item.provenance?.exampleCount === 'number' && (
            <p>Исходных документов: {item.provenance.exampleCount}</p>
          )}
          {item.provenance?.sources?.length ? (
            <ul>
              {item.provenance.sources.map((source, index) => (
                <li key={index}>{String(source.id || '')}</li>
              ))}
            </ul>
          ) : null}
          {item.status !== 'APPROVED' && (
            <p className={styles.muted}>
              Эта версия требует проверки перед использованием.
            </p>
          )}
        </details>
      ))}
    </div>
  )
}

function rules(field: Field): Rule {
  return field.validationRules || field
}

function Scalar({
  field,
  value,
  onChange,
  disabled,
}: {
  field: Field
  value: unknown
  onChange: (value: unknown) => void
  disabled: boolean
}) {
  const limit = rules(field)
  const numeric = field.type === 'NUMBER' || field.type === 'MONEY'
  const stringValue =
    typeof value === 'string' || typeof value === 'number' ? value : ''
  const common = { required: field.required, disabled }
  return (
    <label className={styles.field}>
      <span>
        {field.label || field.key}
        {field.required && ' *'}
      </span>
      {field.description && <small>{field.description}</small>}
      {field.type === 'BOOLEAN' ? (
        <select
          {...common}
          value={typeof value === 'boolean' ? String(value) : ''}
          onChange={(event) =>
            onChange(
              event.target.value === ''
                ? undefined
                : event.target.value === 'true'
            )
          }
        >
          <option value="">Не выбрано</option>
          <option value="true">Да</option>
          <option value="false">Нет</option>
        </select>
      ) : field.type === 'ENUM' ? (
        <select
          {...common}
          value={stringValue}
          onChange={(event) => onChange(event.target.value || undefined)}
        >
          <option value="">Выберите значение</option>
          {limit.choices?.map((choice) => (
            <option key={choice}>{choice}</option>
          ))}
        </select>
      ) : field.type === 'STRING' ? (
        <textarea
          {...common}
          rows={2}
          minLength={Math.max(1, limit.min ?? 1)}
          maxLength={Math.min(8000, limit.max ?? 8000)}
          value={stringValue}
          onChange={(event) => onChange(event.target.value || undefined)}
        />
      ) : (
        <input
          {...common}
          type={numeric ? 'number' : 'date'}
          min={numeric ? (limit.min ?? -1e12) : undefined}
          max={numeric ? (limit.max ?? 1e12) : undefined}
          step={field.type === 'MONEY' ? '0.01' : 'any'}
          value={stringValue}
          onChange={(event) =>
            onChange(
              event.target.value === ''
                ? undefined
                : numeric
                  ? event.target.valueAsNumber
                  : event.target.value
            )
          }
        />
      )}
    </label>
  )
}

function update(values: Values, key: string, value: unknown) {
  const next = { ...values }
  if (value === undefined) delete next[key]
  else
    Object.defineProperty(next, key, {
      value,
      enumerable: true,
      configurable: true,
      writable: true,
    })
  return next
}

function defaults(fields: Field[]) {
  return Object.fromEntries(
    fields
      .filter(
        (field) =>
          field.defaultValue !== undefined && field.defaultValue !== null
      )
      .map((field) => [field.key, field.defaultValue])
  )
}

function Group({
  field,
  value,
  onChange,
  disabled,
}: Parameters<typeof Scalar>[0]) {
  const limit = rules(field)
  const members = limit.members || []
  const rows = Array.isArray(value) ? (value as Values[]) : []
  return (
    <fieldset className={styles.group} disabled={disabled}>
      <legend>
        {field.label || field.key}
        {field.required && ' *'}
      </legend>
      {rows.map((row, index) => (
        <div className={styles.panel} key={index}>
          {members.map((member) => (
            <Scalar
              key={member.key}
              field={member}
              value={row[member.key]}
              disabled={disabled}
              onChange={(next) =>
                onChange(
                  rows.map((item, current) =>
                    current === index ? update(item, member.key, next) : item
                  )
                )
              }
            />
          ))}
          <button
            type="button"
            onClick={() =>
              onChange(rows.filter((_, current) => current !== index))
            }
          >
            Удалить строку {index + 1}
          </button>
        </div>
      ))}
      <button
        type="button"
        disabled={
          !members.length || rows.length >= Math.min(100, limit.max ?? 100)
        }
        onClick={() => onChange([...rows, defaults(members)])}
      >
        Добавить строку
      </button>
    </fieldset>
  )
}

export function TemplateForm({
  manifest,
  onResult,
  onCancel,
  initialResult,
}: {
  manifest: Manifest
  onResult?: (value: Generation) => void
  onCancel?: () => void
  initialResult?: Generation
}) {
  const fields = [...manifest.requiredFields, ...manifest.optionalFields]
  const [values, setValues] = useState<Values>(() => defaults(fields))
  const [error, setError] = useState('')
  const [stage, setStage] = useState('')
  const [canRetry, setCanRetry] = useState(false)
  const [result, setResult] = useState<Generation | undefined>(initialResult)
  const lock = useRef(false)
  const operation = useRef<{ key: string; body: string }>(null)
  const abort = useRef<AbortController>(null)
  useEffect(() => () => abort.current?.abort(), [])

  async function run(event?: FormEvent) {
    event?.preventDefault()
    if (lock.current) return
    const invalid = fields.find((field) => {
      const value = values[field.key]
      if (field.type === 'GROUP') {
        const minimum = Math.max(field.required ? 1 : 0, rules(field).min ?? 0)
        return value !== undefined || field.required
          ? !Array.isArray(value) || value.length < minimum
          : false
      }
      return (
        field.required &&
        (value === undefined ||
          value === null ||
          (typeof value === 'string' && !value.trim()))
      )
    })
    if (!result && invalid)
      return setError(
        'Заполните поле «' + (invalid.label || invalid.key) + '».'
      )
    lock.current = true
    const controller = new AbortController()
    abort.current = controller
    setError('')
    try {
      let next = result
      if (!next || next.retryable) {
        setStage('Проверяем данные шаблона…')
        const preview = await workspace.preview(manifest, values)
        controller.signal.throwIfAborted()
        if (preview.type !== 'ready_for_confirmation')
          throw new Error(
            preview.validation?.issues
              ?.map((issue) => issue.path.join('.') + ': ' + issue.message)
              .join(' · ') || 'Проверьте значения полей.'
          )
        const body = JSON.stringify(values)
        if (operation.current?.body !== body)
          operation.current = { body, key: crypto.randomUUID() }
        setCanRetry(true)
        setStage('Формируем документ…')
        next = await workspace.generate(manifest, values, operation.current.key)
        controller.signal.throwIfAborted()
        setResult(next)
        onResult?.(next)
      }
      if (generationPending(next)) {
        const generationId = next.generationId
        setStage('Сервер формирует PDF и DOCX…')
        next = await poll(
          () => workspace.generation(generationId, controller.signal),
          generationPending,
          controller.signal
        )
        controller.signal.throwIfAborted()
        setResult(next)
        onResult?.(next)
      }
    } catch (issue) {
      if (!controller.signal.aborted) setError(errorText(issue))
    } finally {
      lock.current = false
      if (!controller.signal.aborted) setStage('')
    }
  }

  return (
    <div className={styles.panel}>
      <h3>{manifest.title}</h3>
      <p className={styles.muted}>
        Утверждённый шаблон · Версия {manifest.revision}
      </p>
      {manifest.description && <p>{manifest.description}</p>}
      {!result && (
        <form className={styles.form} onSubmit={run}>
          {fields.map((field) => {
            const Input = field.type === 'GROUP' ? Group : Scalar
            return (
              <Input
                key={field.key}
                field={field}
                value={values[field.key]}
                disabled={!!stage}
                onChange={(value) =>
                  setValues((current) => update(current, field.key, value))
                }
              />
            )
          })}
          <button type="submit" className={styles.primary} disabled={!!stage}>
            Сформировать документ
          </button>
        </form>
      )}
      {onCancel &&
        !stage &&
        (!result || (!generationPending(result) && !result.document)) && (
          <button type="button" onClick={onCancel}>
            Выбрать другой шаблон
          </button>
        )}
      {stage && <Loading>{stage}</Loading>}
      {error && <PanelError message={error} />}
      {result && !stage && (
        <GenerationResult
          result={result}
          resume={result.retryable && !canRetry ? undefined : () => void run()}
        />
      )}
    </div>
  )
}

export function GenerationResult({
  result,
  resume,
  standalone,
}: {
  result: Generation
  resume?: () => void
  standalone?: boolean
}) {
  if (result.document)
    return (
      <div className={styles.result}>
        <p>Документ готов · Версия {result.document.revision}</p>
        <FileActions files={result.document.files} />
        <button
          type="button"
          onClick={() =>
            window.history.pushState(
              null,
              '',
              '/?document=' + encodeURIComponent(result.document!.id)
            )
          }
        >
          Открыть документ
        </button>
      </div>
    )
  if (!generationPending(result))
    return (
      <PanelError
        message="Не удалось сформировать документ."
        retry={result.retryable ? resume : undefined}
      />
    )
  return (
    <div className={styles.result}>
      <p>Генерация продолжается на сервере.</p>
      {!standalone && (
        <a
          href={'/?generation=' + encodeURIComponent(result.generationId)}
          target="_blank"
          rel="noopener noreferrer"
        >
          Открыть статус в отдельной вкладке
        </a>
      )}
      {resume && (
        <button type="button" onClick={resume}>
          Проверить статус
        </button>
      )}
    </div>
  )
}

export function FileActions({ files }: { files?: Files }) {
  const pdf = fileURL(files?.pdf, 'pdf')
  const docx = fileURL(files?.docx, 'docx')
  return (
    <div className={styles.fileActions}>
      {pdf && (
        <a href={pdf + '?preview=1'} target="_blank" rel="noopener noreferrer">
          Открыть PDF
        </a>
      )}
      {pdf && <a href={pdf}>Скачать PDF</a>}
      {docx && <a href={docx}>Скачать DOCX</a>}
    </div>
  )
}

const display = (value: unknown) =>
  value === null || value === undefined
    ? '—'
    : typeof value === 'object'
      ? JSON.stringify(value)
      : typeof value === 'boolean'
        ? value
          ? 'Да'
          : 'Нет'
        : String(value)

export function Diff({ changes }: { changes: Change[] }) {
  return (
    <div className={styles.diff}>
      {changes.map((change, index) => (
        <div key={index}>
          <strong>{change.key}</strong>
          <del>{display(change.before)}</del>
          <ins>{display(change.after)}</ins>
          {change.reason && <small>{change.reason}</small>}
        </div>
      ))}
    </div>
  )
}
