import { afterEach, expect, test } from 'bun:test'
import { GET, POST } from '../src/app/api/workspace/[...segments]/route'
import {
  isKnowledgeTurn,
  knowledgeChat,
} from '../src/services/knowledge-chat.service'
import { workspace } from '../src/services/workspace.service'
import { mockFetch } from './mock-fetch'

const originalFetch = globalThis.fetch
const conversationId = '8cf091ee-2b46-48e8-9126-9e104ff810ae'
const requestId = '600d7a27-9c46-44b3-b621-cf8ba5a8377d'
const messageId = '3a960335-bcf7-4af6-931e-cfd0fc6e9752'
const text = 'Какие меры установлены постановлением № 705?'
const pending = {
  type: 'knowledge_pending' as const,
  messageId,
  conversationId,
  text,
  createdAt: '2026-12-05T12:00:00.000Z',
}
const history = 'document-templates/chat/' + conversationId
const origin = 'https://frontend.example'
const root = origin + '/api/workspace/'
const cookie = 'better-auth.session_token=fixture; other=private'
const context = (path: string) => ({
  params: Promise.resolve({ segments: path.split('/') }),
})

afterEach(() => {
  globalThis.fetch = originalFetch
})

test('preserves both IDs and replays the same request after transport failure', async () => {
  const bodies: unknown[] = []
  globalThis.fetch = mockFetch(async (url, init) => {
    expect(init.credentials).toBe('include')
    if (init.method === 'GET') {
      expect(url).toBe('/api/workspace/' + history + '?offset=0')
      return Response.json({ items: [pending], nextOffset: null })
    }
    expect(url).toBe('/api/workspace/document-templates/suggest')
    bodies.push(await new Response(init.body).json())
    if (bodies.length === 1) throw new Error('Connection interrupted')
    return Response.json(pending, { status: 201 })
  })
  await expect(
    knowledgeChat.send(conversationId, { text, requestId })
  ).rejects.toMatchObject({ status: 503 })
  expect((await knowledgeChat.history(conversationId, 0)).items).toEqual([
    pending,
  ])
  const reply = await knowledgeChat.send(conversationId, { text, requestId })
  expect(isKnowledgeTurn(reply)).toBe(true)
  expect(reply).toEqual(pending)
  expect(bodies).toEqual([
    { text, conversationId, requestId },
    { text, conversationId, requestId },
  ])
})

test('keeps the existing template lookup contract', async () => {
  globalThis.fetch = mockFetch(async (_url, init) => {
    expect(await new Response(init.body).json()).toEqual({ text })
    return Response.json(
      { type: 'no_match', message: 'Нет шаблона' },
      { status: 201 }
    )
  })
  expect(await workspace.suggest(text)).toMatchObject({ type: 'no_match' })
})

test('falls back only when the old template API explicitly rejects the two chat fields', async () => {
  const bodies: unknown[] = []
  globalThis.fetch = mockFetch(async (_url, init) => {
    bodies.push(await new Response(init.body).json())
    return bodies.length === 1
      ? Response.json(
          {
            message: 'Invalid template metadata',
            issues: [
              {
                path: [],
                message: 'Unrecognized keys: "conversationId", "requestId"',
              },
            ],
          },
          { status: 400 }
        )
      : Response.json(
          { type: 'no_match', message: 'Нет шаблона' },
          { status: 201 }
        )
  })
  expect(
    await knowledgeChat.send(conversationId, { text, requestId })
  ).toMatchObject({ type: 'no_match' })
  expect(bodies).toEqual([{ text, conversationId, requestId }, { text }])

  globalThis.fetch = mockFetch(() => Response.json({}, { status: 409 }))
  await expect(
    knowledgeChat.send(conversationId, { text, requestId })
  ).rejects.toMatchObject({ status: 409 })
  expect(globalThis.fetch).toHaveBeenCalledTimes(1)
})

test('proxies authenticated chat history and preserves 403 and 409', async () => {
  globalThis.fetch = mockFetch<URL>(async (url, init) => {
    expect(init.headers.get('cookie')).toBe('better-auth.session_token=fixture')
    if (init.method === 'GET') {
      expect(url.pathname + url.search).toBe('/api/' + history + '?offset=10')
      return Response.json({ message: 'Недоступно' }, { status: 403 })
    }
    expect(await new Response(init.body).json()).toEqual({
      text,
      conversationId,
      requestId,
    })
    return Response.json({ message: 'Конфликт' }, { status: 409 })
  })
  const denied = await GET(new Request(root + history), context(history))
  expect(denied.status).toBe(401)
  const page = await GET(
    new Request(root + history + '?offset=10&userId=ignored', {
      headers: { cookie },
    }),
    context(history)
  )
  expect(page.status).toBe(403)
  expect(page.headers.get('cache-control')).toBe('private, no-store')
  const suggest = 'document-templates/suggest'
  const conflict = await POST(
    new Request(root + suggest, {
      method: 'POST',
      headers: { cookie, origin, 'content-type': 'application/json' },
      body: JSON.stringify({ text, conversationId, requestId }),
    }),
    context(suggest)
  )
  expect(conflict.status).toBe(409)
})
