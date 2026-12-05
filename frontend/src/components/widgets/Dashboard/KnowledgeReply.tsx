'use client'

import { useEffect, useRef, useState } from 'react'
import { archivePath } from '@/services/document-history.service'
import type {
  KnowledgeAnswer,
  KnowledgeSource,
} from '@/services/knowledge-chat.service'
import {
  errorStatus,
  errorText,
  fileURL,
  workspaceResponse,
} from '@/services/workspace.service'
import { archiveDate, archiveValidity } from './DocumentHistoryCatalog'
import { ExtractedPage } from './DocumentHistoryResult'
import { PanelError } from './WorkspacePanels'
import styles from './KnowledgeReply.module.scss'

type Reference = Pick<
  KnowledgeSource,
  'documentId' | 'pageUrl' | 'originalUrl'
> & {
  sectionId?: string | null
}

function SourceFiles({ reference }: { reference: Reference }) {
  const [expanded, setExpanded] = useState(false)
  const [missing, setMissing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<{ status?: number; message: string }>()
  const original = archivePath(
    reference.originalUrl,
    reference.documentId,
    true
  )
  const generated =
    fileURL(reference.originalUrl ?? undefined, 'pdf') ??
    fileURL(reference.originalUrl ?? undefined, 'docx')
  const page = archivePath(reference.pageUrl, reference.documentId)

  async function download(path: string) {
    setBusy(true)
    setProblem(undefined)
    try {
      const response = await workspaceResponse(path)
      const blob = await response.blob()
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download =
        reference.documentId +
        (blob.type === 'application/pdf'
          ? '.pdf'
          : blob.type.endsWith('wordprocessingml.document')
            ? '.docx'
            : '')
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (issue) {
      const status = errorStatus(issue)
      if (status === 404 && page) setMissing(true)
      else setProblem({ status, message: errorText(issue) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <div className={styles.actions}>
        {!missing && (original || generated) && (
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              void download(
                original ?? generated!.slice('/api/workspace'.length)
              )
            }
          >
            {busy ? 'Загружаем файл…' : 'Открыть оригинал'}
          </button>
        )}
        {page && (
          <button
            type="button"
            aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}
          >
            {expanded
              ? 'Свернуть извлечённый текст'
              : 'Открыть извлечённый текст'}
          </button>
        )}
      </div>
      {problem && (
        <PanelError message={problem.message} status={problem.status} />
      )}
      {expanded && page && (
        <ExtractedPage path={page} sectionId={reference.sectionId} />
      )}
    </>
  )
}

export default function KnowledgeReply({ reply }: { reply: KnowledgeAnswer }) {
  const [selectedId, setSelectedId] = useState<string>()
  const quote = useRef<HTMLElement>(null)
  const source = reply.sources.find(({ id }) => id === selectedId)
  const byCitation = new Map(
    reply.sources.map((item) => [item.citationNumber, item])
  )
  const byId = new Map(reply.sources.map((item) => [item.id, item]))

  useEffect(() => {
    const element = quote.current
    if (selectedId && element) element.scrollIntoView({ block: 'nearest' })
  }, [selectedId])

  function citationText(value: string) {
    return value.split(/(\[\d+\])/).map((part, index) => {
      const match = /^\[(\d+)\]$/.exec(part)
      const item = match && byCitation.get(Number(match[1]))
      return item ? (
        <button
          type="button"
          className={styles.citation}
          key={index}
          aria-label={'Источник ' + item.citationNumber}
          aria-pressed={selectedId === item.id}
          onClick={() => setSelectedId(item.id)}
        >
          {part}
        </button>
      ) : (
        part
      )
    })
  }

  return (
    <div className={styles.reply}>
      {reply.state === 'PARTIAL' && <strong>Частичный ответ</strong>}
      {reply.state === 'CLARIFICATION' && <strong>Уточнение</strong>}
      {reply.summary && reply.summary !== reply.answer && (
        <p>{citationText(reply.summary)}</p>
      )}
      <p>{citationText(reply.answer)}</p>
      {reply.state === 'PARTIAL' && !!reply.warnings.length && (
        <ul>
          {reply.warnings.map((warning, index) => (
            <li key={index}>{warning}</li>
          ))}
        </ul>
      )}
      {reply.state !== 'GENERAL' &&
        reply.documents.map((card, index) => {
          const used = card.sourceIds.flatMap((id) => {
            const item = byId.get(id)
            return item ? [item] : []
          })
          const edition =
            card.documentVersionId ?? used[0]?.sha256 ?? String(index)
          const metadata = [
            card.kind,
            card.documentNumber && '№ ' + card.documentNumber,
            card.documentDate && archiveDate(card.documentDate),
          ]
            .filter(Boolean)
            .join(' · ')
          return (
            <article
              className={styles.card}
              key={card.documentId + '/' + edition}
            >
              <strong>{card.title || metadata || 'Документ'}</strong>
              {card.title && metadata && <small>{metadata}</small>}
              <div className={styles.actions}>
                {used.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSelectedId(item.id)}
                  >
                    [{item.citationNumber}]{' '}
                    {item.sectionNumber
                      ? 'Пункт ' + item.sectionNumber
                      : 'Страница ' + item.page}
                  </button>
                ))}
              </div>
              <SourceFiles reference={card} />
            </article>
          )
        })}
      {source && (
        <article
          ref={quote}
          className={styles.card}
          key={source.id}
          aria-label={'Цитата ' + source.citationNumber}
        >
          <div className={styles.actions}>
            <strong>
              [{source.citationNumber}] {source.title || 'Источник'}
            </strong>
            <button type="button" onClick={() => setSelectedId(undefined)}>
              Закрыть цитату
            </button>
          </div>
          <small>
            {[
              source.sectionNumber && 'Пункт ' + source.sectionNumber,
              'Страница ' + source.page,
              archiveValidity(source.validity),
            ]
              .filter(Boolean)
              .join(' · ')}
          </small>
          <blockquote>{source.quote}</blockquote>
          <SourceFiles reference={source} />
        </article>
      )}
    </div>
  )
}
