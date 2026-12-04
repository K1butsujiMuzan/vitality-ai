'use client'

import Link from 'next/link'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import styles from '../Dashboard/Dashboard.module.scss'

type Value = string | number | boolean | Record<string, Value>[]
type Values = Record<string, Value>
type Field = {
  key: string
  label: string
  type: string
  required: boolean
  defaultValue?: Value | null
  validationRules?: {
    description?: string
    format?: string
    min?: number
    max?: number
    choices?: string[]
    members?: Field[]
  }
  choices?: string[]
  description?: string
  min?: number
  max?: number
}
type Template = {
  id: string
  title: string
  kind: string
  description?: string
  revision?: number
}
type Schema = {
  title: string
  description?: string
  revision: number
  templateVersionId: string
  requiredFields: Field[]
  optionalFields: Field[]
}
type Result = {
  generationId: string
  status: string
  error?: unknown
  document?: { files: { pdf: string; docx: string }; revision: number }
}
type Suggestion = {
  type: string
  message?: string
  candidates?: (Template & { reason: string })[]
}

async function api<T>(
  path: string,
  input?: unknown,
  signal?: AbortSignal
): Promise<T> {
  const response = await fetch('/api' + path, {
    credentials: 'include',
    signal,
    ...(input === undefined
      ? {}
      : {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(input),
        }),
  })
  if (!response.ok) {
    const body = await response.json().catch(() => null)
    if (response.status === 401) throw Error('Сессия истекла. Войдите снова.')
    if (response.status === 403)
      throw Error('Недостаточно прав для этой операции.')
    throw Error(
      body?.issues
        ?.map(
          (issue: { path: string[]; message: string }) =>
            issue.path.join('.') + ': ' + issue.message
        )
        .join('; ') ||
        body?.message ||
        'Ошибка API ' + response.status
    )
  }
  return response.json()
}

export function TemplateCatalog() {
  const [items, setItems] = useState<Template[] | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    api<{ items: Template[] }>(
      '/document-templates',
      undefined,
      controller.signal
    ).then(
      async (result) => {
        const items = await Promise.all(
          result.items.map(async (item) => {
            try {
              const schema = await api<Schema>(
                '/document-templates/' + item.id + '/generation-fields',
                undefined,
                controller.signal
              )
              return { ...item, revision: schema.revision }
            } catch {
              return item
            }
          })
        )
        if (!controller.signal.aborted) setItems(items)
      },
      (err) => {
        if (!controller.signal.aborted) setError(err.message)
      }
    )
    return () => controller.abort()
  }, [])
  return (
    <section className={styles.documentList}>
      {error && <p role="alert">{error}</p>}
      {!items && !error && <p role="status">Загружаем шаблоны…</p>}
      {items?.length === 0 && <p>Нет доступных утверждённых шаблонов.</p>}
      {items?.map((item) => (
        <article key={item.id}>
          <h2>{item.title}</h2>
          <p>{item.description}</p>
          <p>
            {item.kind} · Доступен
            {item.revision !== undefined && ' · Версия ' + item.revision}
          </p>
          <Link href={'/templates/' + item.id}>Создать документ</Link>
        </article>
      ))}
    </section>
  )
}

function Fields({
  fields,
  values,
  onChange,
}: {
  fields: Field[]
  values: Values
  onChange: (values: Values) => void
}) {
  const set = (key: string, value: Value | undefined) => {
    const next = { ...values }
    if (value === undefined) delete next[key]
    else next[key] = value
    onChange(next)
  }
  return fields.map((field) => {
    const rules = field.validationRules ?? field
    const value = values[field.key]
    const rows = Array.isArray(value) ? value : []
    if (field.type === 'GROUP')
      return (
        <fieldset key={field.key}>
          <legend>
            {field.label}
            {field.required && ' *'}
          </legend>
          {rules.description && <p>{rules.description}</p>}
          {rows.map((row, index) => (
            <fieldset key={index}>
              <legend>Строка {index + 1}</legend>
              <Fields
                fields={field.validationRules?.members ?? []}
                values={row}
                onChange={(next) =>
                  set(
                    field.key,
                    rows.map((item, i) => (i === index ? next : item))
                  )
                }
              />
              <button
                type="button"
                onClick={() =>
                  set(
                    field.key,
                    rows.filter((_, i) => i !== index)
                  )
                }
              >
                Убрать строку
              </button>
            </fieldset>
          ))}
          <button
            type="button"
            disabled={rows.length >= (rules.max ?? 100)}
            onClick={() => set(field.key, [...rows, {}])}
          >
            Добавить строку
          </button>
        </fieldset>
      )
    const raw =
      typeof value === 'string' || typeof value === 'number' ? value : ''
    const numeric = field.type === 'NUMBER' || field.type === 'MONEY'
    return (
      <label key={field.key} style={{ display: 'block' }}>
        {field.label}
        {field.required && ' *'}
        {rules.description && <small>{rules.description}</small>}
        {field.type === 'BOOLEAN' || field.type === 'ENUM' ? (
          <select
            required={field.required}
            value={typeof value === 'boolean' ? String(value) : raw}
            onChange={(e) =>
              set(
                field.key,
                e.target.value === ''
                  ? undefined
                  : field.type === 'BOOLEAN'
                    ? e.target.value === 'true'
                    : e.target.value
              )
            }
          >
            <option value="">Выберите</option>
            {(field.type === 'BOOLEAN'
              ? [
                  ['true', 'Да'],
                  ['false', 'Нет'],
                ]
              : (rules.choices ?? []).map((choice) => [choice, choice])
            ).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        ) : field.type === 'STRING' ? (
          <textarea
            required={field.required}
            minLength={rules.min}
            maxLength={rules.max}
            value={raw}
            onChange={(e) => set(field.key, e.target.value || undefined)}
          />
        ) : (
          <input
            required={field.required}
            value={raw}
            type={numeric ? 'number' : field.type === 'DATE' ? 'date' : 'text'}
            step={field.type === 'MONEY' ? '0.01' : 'any'}
            min={numeric ? rules.min : undefined}
            max={numeric ? rules.max : undefined}
            onChange={(e) =>
              set(
                field.key,
                e.target.value === ''
                  ? undefined
                  : numeric
                    ? e.target.valueAsNumber
                    : e.target.value
              )
            }
          />
        )}
      </label>
    )
  })
}

export function TemplateForm({ templateId }: { templateId: string }) {
  const [schema, setSchema] = useState<Schema | null>(null)
  const [values, setValues] = useState<Values>({})
  const [result, setResult] = useState<Result | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const retry = useRef<{ key: string; body: string } | null>(null)
  useEffect(() => {
    const c = new AbortController()
    api<Schema>(
      '/document-templates/' + templateId + '/generation-fields',
      undefined,
      c.signal
    ).then(
      (s) => {
        setSchema(s)
        setValues(
          Object.fromEntries(
            [...s.requiredFields, ...s.optionalFields].flatMap((f) =>
              f.defaultValue == null ? [] : [[f.key, f.defaultValue]]
            )
          )
        )
      },
      (err) => {
        if (!c.signal.aborted) setError(err.message)
      }
    )
    return () => c.abort()
  }, [templateId])
  useEffect(() => {
    if (
      !result ||
      !['QUEUED', 'CREATED', 'SENT', 'PROCESSING'].includes(result.status)
    )
      return
    const c = new AbortController()
    const timer = setTimeout(() => {
      api<Result>(
        '/draft-generations/' + result.generationId,
        undefined,
        c.signal
      ).then(setResult, (err) => {
        if (!c.signal.aborted) setError(err.message)
      })
    }, 1400)
    return () => {
      clearTimeout(timer)
      c.abort()
    }
  }, [result])
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!schema || busy) return
    setBusy(true)
    setError('')
    try {
      const payload = { templateVersionId: schema.templateVersionId, values }
      const preview = await api<{
        type: string
        validation?: { issues: { path: string[]; message: string }[] }
      }>('/document-templates/' + templateId + '/creation-preview', payload)
      if (preview.type !== 'ready_for_confirmation')
        throw Error(
          preview.validation?.issues
            .map((i) => i.path.join('.') + ': ' + i.message)
            .join('; ') || 'Проверьте значения.'
        )
      const body = JSON.stringify(payload)
      if (retry.current?.body !== body)
        retry.current = { body, key: crypto.randomUUID() }
      setResult(
        await api<Result>('/draft-generations/templates/' + templateId, {
          ...payload,
          requestKey: retry.current.key,
        })
      )
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка генерации')
    } finally {
      setBusy(false)
    }
  }
  const active =
    result &&
    ['QUEUED', 'CREATED', 'SENT', 'PROCESSING'].includes(result.status)
  return (
    <>
      {error && <p role="alert">{error}</p>}
      {!schema && !error && <p role="status">Загружаем схему шаблона…</p>}
      {schema && (
        <form onSubmit={submit}>
          <h2>{schema.title}</h2>
          <p>{schema.description}</p>
          <p>Версия {schema.revision}</p>
          <fieldset disabled={busy || Boolean(active)}>
            <Fields
              fields={[...schema.requiredFields, ...schema.optionalFields]}
              values={values}
              onChange={setValues}
            />
            <button type="submit">
              {busy ? 'Проверяем поля…' : 'Сформировать документ'}
            </button>
          </fieldset>
        </form>
      )}
      {active && (
        <p role="status">
          {result.status === 'PROCESSING'
            ? 'Формируем документ…'
            : 'Документ в очереди…'}
        </p>
      )}
      {result?.status === 'FAILED' && (
        <p role="alert">Генерация завершилась ошибкой.</p>
      )}
      {result?.document && (
        <p>
          <Link href={'/generation/' + result.generationId}>
            Открыть документ
          </Link>
          {' · '}
          <a href={result.document.files.pdf}>PDF</a>
          {' · '}
          <a href={result.document.files.docx}>DOCX</a>
        </p>
      )}
    </>
  )
}

export function ChatCreation({ text }: { text: string }) {
  const [response, setResponse] = useState<Suggestion | null>(null)
  const [selected, setSelected] = useState('')
  const [error, setError] = useState('')
  useEffect(() => {
    const c = new AbortController()
    api<Suggestion>('/document-templates/suggest', { text }, c.signal).then(
      setResponse,
      (err) => {
        if (!c.signal.aborted) setError(err.message)
      }
    )
    return () => c.abort()
  }, [text])
  if (error) return <p role="alert">{error}</p>
  if (!response) return <p role="status">Подбираем утверждённые шаблоны…</p>
  return (
    <>
      <p>
        {response.message ||
          (response.type === 'error'
            ? 'AI-подбор временно недоступен.'
            : 'Уточните запрос.')}
      </p>
      {response.candidates?.map((item) => (
        <p key={item.id}>
          <button type="button" onClick={() => setSelected(item.id)}>
            {item.title}
          </button>{' '}
          {item.reason}
        </p>
      ))}
      {selected && <TemplateForm key={selected} templateId={selected} />}
    </>
  )
}

export function GenerationResult({ id }: { id: string }) {
  const [data, setData] = useState<Result | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    const c = new AbortController()
    api<Result>('/draft-generations/' + id, undefined, c.signal).then(
      setData,
      (err) => {
        if (!c.signal.aborted) setError(err.message)
      }
    )
    return () => c.abort()
  }, [id])
  async function preview() {
    try {
      const r = await fetch(data!.document!.files.pdf, {
        credentials: 'include',
      })
      if (!r.ok) throw Error('PDF недоступен')
      const blob = URL.createObjectURL(await r.blob())
      window.location.assign(blob)
    } catch {
      setError('Не удалось открыть PDF. Проверьте сессию.')
    }
  }
  return (
    <main>
      <Link href="/templates">Шаблоны</Link>
      <h1>Результат генерации</h1>
      {error && <p role="alert">{error}</p>}
      {data?.document ? (
        <>
          <p>Версия {data.document.revision}</p>
          <p>
            <button type="button" onClick={preview}>
              Просмотреть PDF
            </button>
            {' · '}
            <a href={data.document.files.pdf} download>
              Скачать PDF
            </a>
            {' · '}
            <a href={data.document.files.docx} download>
              Скачать DOCX
            </a>
          </p>
        </>
      ) : (
        !error && <p>{data?.status ?? 'Загружаем результат…'}</p>
      )}
    </main>
  )
}
