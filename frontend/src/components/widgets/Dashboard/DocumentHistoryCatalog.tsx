'use client'

import { useCallback, useState } from 'react'
import {
  documentHistory,
  type ArchiveCard,
  type ArchiveFilters,
} from '@/services/document-history.service'
import { Loading, PanelError, useResource } from './WorkspacePanels'
import styles from './DocumentHistory.module.scss'

const emptyFilters = { q: '', number: '', issuedOn: '', issuer: '', kind: '' }
const fields = [
  { key: 'q', label: 'Название или текст', type: 'search', maxLength: 240 },
  { key: 'number', label: 'Номер акта', type: 'text', maxLength: 80 },
  { key: 'issuedOn', label: 'Дата акта', type: 'date', maxLength: undefined },
  { key: 'issuer', label: 'Орган', type: 'text', maxLength: 160 },
  { key: 'kind', label: 'Вид акта', type: 'text', maxLength: 100 },
] as const

export function archiveTitle(document: Pick<ArchiveCard, 'title' | 'number'>) {
  return (
    document.title ||
    (document.number ? 'Акт № ' + document.number : 'Документ без названия')
  )
}

export function archiveDate(value: string) {
  const date = value.slice(0, 10)
  return /^\d{4}-\d{2}-\d{2}$/.test(date)
    ? date.split('-').reverse().join('.')
    : value
}

export function archiveValidity(value: string) {
  const labels: Record<string, string> = {
    ACTIVE: 'Действует',
    VALID: 'Действует',
    REPEALED: 'Утратил силу',
    EXPIRED: 'Срок действия истёк',
    UNKNOWN: 'Актуальность не подтверждена',
    UNVERIFIED: 'Актуальность не подтверждена',
  }
  return labels[value] || value
}

export function ArchiveCardList({
  items,
  onChoose,
  busy,
}: {
  items: ArchiveCard[]
  onChoose: (item: ArchiveCard) => void
  busy: boolean
}) {
  return (
    <ul className={styles.cardList}>
      {items.map((item) => (
        <li key={item.id}>
          <strong>{archiveTitle(item)}</strong>
          <small>
            {[
              item.kind,
              item.number && '№ ' + item.number,
              item.issuedOn && archiveDate(item.issuedOn),
              item.issuer,
              archiveValidity(item.validity),
            ]
              .filter(Boolean)
              .join(' · ')}
          </small>
          <button type="button" disabled={busy} onClick={() => onChoose(item)}>
            Выбрать
          </button>
        </li>
      ))}
    </ul>
  )
}

export default function DocumentHistoryCatalog({
  onChoose,
  onClose,
  busy,
}: {
  onChoose: (item: ArchiveCard) => void
  onClose: () => void
  busy: boolean
}) {
  const [draft, setDraft] = useState<ArchiveFilters>(emptyFilters)
  const [search, setSearch] = useState({ filters: emptyFilters, offsets: [0] })
  const offset = search.offsets.at(-1) ?? 0
  const load = useCallback(
    (signal: AbortSignal) =>
      documentHistory.documents(search.filters, offset, signal),
    [search.filters, offset]
  )
  const { data, error, status, reload } = useResource(
    load,
    JSON.stringify(search)
  )
  const next = data?.nextOffset

  return (
    <section className={styles.panel} aria-label="Поиск по базе документов">
      <header className={styles.row}>
        <h2>Выбрать из базы</h2>
        <button type="button" onClick={onClose}>
          Закрыть поиск
        </button>
      </header>
      <form
        className={styles.filters}
        onSubmit={(event) => {
          event.preventDefault()
          if (offset === 0 && search.filters === draft) reload()
          else setSearch({ filters: draft, offsets: [0] })
        }}
      >
        {fields.map(({ key, label, type, maxLength }) => (
          <label key={key}>
            {label}
            <input
              type={type}
              value={draft[key]}
              maxLength={maxLength}
              onChange={(event) =>
                setDraft({ ...draft, [key]: event.target.value })
              }
            />
          </label>
        ))}
        <button className={styles.primary}>Найти в базе</button>
      </form>
      {error && (
        <PanelError
          message={error}
          status={status}
          retry={status === 401 ? undefined : reload}
        />
      )}
      {!data && !error && <Loading>Загружаем документы…</Loading>}
      {data &&
        (data.items.length ? (
          <ArchiveCardList items={data.items} onChoose={onChoose} busy={busy} />
        ) : (
          <p>Документы по этим фильтрам не найдены.</p>
        ))}
      {(offset > 0 || (typeof next === 'number' && next > offset)) && (
        <div className={styles.row}>
          <button
            type="button"
            disabled={!offset}
            onClick={() =>
              setSearch({ ...search, offsets: search.offsets.slice(0, -1) })
            }
          >
            Назад
          </button>
          <button
            type="button"
            disabled={typeof next !== 'number' || next <= offset}
            onClick={() => {
              if (typeof next === 'number' && next > offset)
                setSearch({ ...search, offsets: [...search.offsets, next] })
            }}
          >
            Следующая страница
          </button>
        </div>
      )}
    </section>
  )
}
