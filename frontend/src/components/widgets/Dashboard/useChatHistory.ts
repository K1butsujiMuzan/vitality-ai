'use client'

import { useMemo, useSyncExternalStore } from 'react'

const empty = '[]'
const serverSnapshot = () => empty

function parse<T>(snapshot: string): T[] {
  try {
    const data: unknown = JSON.parse(snapshot)
    return Array.isArray(data) ? data : []
  } catch {
    return []
  }
}

function createStore<T>(email: string) {
  const key = 'vitality.chats.' + encodeURIComponent(email.toLowerCase())
  let temporary: string | undefined
  const listeners = new Set<() => void>()
  const read = () => {
    try {
      return temporary ?? localStorage.getItem(key) ?? empty
    } catch {
      return temporary ?? empty
    }
  }
  return {
    read,
    subscribe(listener: () => void) {
      const sync = (event: StorageEvent) => {
        if (event.key === key || event.key === null) listener()
      }
      listeners.add(listener)
      window.addEventListener('storage', sync)
      return () => {
        listeners.delete(listener)
        window.removeEventListener('storage', sync)
      }
    },
    update(change: (chats: T[]) => T[]) {
      const next = JSON.stringify(change(parse<T>(read())))
      try {
        localStorage.setItem(key, next)
        temporary = undefined
      } catch {
        temporary = next
      }
      listeners.forEach((listener) => listener())
    },
  }
}

export function useChatHistory<T>(email: string) {
  const store = useMemo(() => createStore<T>(email), [email])
  const snapshot = useSyncExternalStore(
    store.subscribe,
    store.read,
    serverSnapshot
  )
  return [useMemo(() => parse<T>(snapshot), [snapshot]), store.update] as const
}
