'use client'

import { useEffect, useRef, useState } from 'react'
import {
  knowledgeChat,
  type KnowledgeTurn,
} from '@/services/knowledge-chat.service'
import { errorStatus, errorText } from '@/services/workspace.service'

type Snapshot = {
  id: string
  items: KnowledgeTurn[]
  hasMore?: boolean
  problem?: { message: string; status?: number }
}

const noItems: KnowledgeTurn[] = []

export function useKnowledgeHistory(id: string | undefined) {
  const [snapshot, setSnapshot] = useState<Snapshot>()
  const [version, setVersion] = useState(0)
  const [limits, setLimits] = useState<Record<string, number>>({})
  const expected = useRef(new Map<string, KnowledgeTurn>())
  const limit = id ? (limits[id] ?? 1) : 1

  useEffect(() => {
    if (!id) return
    const refreshVisible = () => {
      if (!document.hidden) setVersion((value) => value + 1)
    }
    document.addEventListener('visibilitychange', refreshVisible)
    return () => {
      document.removeEventListener('visibilitychange', refreshVisible)
      setSnapshot((previous) => (previous?.id === id ? undefined : previous))
    }
  }, [id])

  useEffect(() => {
    if (!id) return
    const conversationId = id
    const controller = new AbortController()
    const deadline = Date.now() + 210000
    let timer: ReturnType<typeof setTimeout> | undefined

    async function read() {
      try {
        const messages = new Map<string, KnowledgeTurn>()
        let offset: number | null = 0
        for (let page = 0; page < limit && offset !== null; page++) {
          const batch = await knowledgeChat.history(
            conversationId,
            offset,
            controller.signal
          )
          controller.signal.throwIfAborted()
          for (const item of batch.items) {
            if (
              item.conversationId === conversationId &&
              !messages.has(item.messageId)
            )
              messages.set(item.messageId, item)
          }
          offset =
            batch.nextOffset !== null && batch.nextOffset > offset
              ? batch.nextOffset
              : null
        }
        for (const [messageId, item] of expected.current) {
          if (item.conversationId !== conversationId) continue
          const current = messages.get(messageId)
          if (current && current.type !== 'knowledge_pending') {
            expected.current.delete(messageId)
          } else if (!current) {
            messages.set(messageId, item)
            if (Date.now() >= deadline) expected.current.delete(messageId)
          }
        }
        const items = [...messages.values()].reverse()
        const pending = items.some(({ type }) => type === 'knowledge_pending')
        const paused = pending && Date.now() >= deadline
        setSnapshot({
          id: conversationId,
          items,
          hasMore: offset !== null,
          problem: paused
            ? {
                message: 'Ответ ещё готовится. Статус можно проверить вручную.',
              }
            : undefined,
        })
        if (pending && !paused) timer = setTimeout(read, 5000)
      } catch (issue) {
        if (controller.signal.aborted) return
        const status = errorStatus(issue)
        setSnapshot({
          id: conversationId,
          items: [],
          problem:
            status === 404 ? undefined : { status, message: errorText(issue) },
        })
      }
    }

    void read()
    return () => {
      controller.abort()
      clearTimeout(timer)
    }
  }, [id, limit, version])

  const current = snapshot?.id === id ? snapshot : undefined
  return {
    items: current?.items ?? noItems,
    problem: current?.problem,
    hasMore: current?.hasMore,
    loaded: Boolean(current),
    seeReply: (reply: KnowledgeTurn) => {
      if (reply.type === 'knowledge_pending')
        expected.current.set(reply.messageId, reply)
      setSnapshot((previous) => ({
        id: reply.conversationId,
        items: [
          ...(previous?.id === reply.conversationId
            ? previous.items.filter(
                ({ messageId }) => messageId !== reply.messageId
              )
            : []),
          reply,
        ],
        hasMore: previous?.id === reply.conversationId && previous.hasMore,
      }))
      setVersion((value) => value + 1)
    },
    refresh: () => setVersion((value) => value + 1),
    loadMore: () => {
      if (id)
        setLimits((previous) => ({
          ...previous,
          [id]: (previous[id] ?? 1) + 1,
        }))
    },
  }
}
