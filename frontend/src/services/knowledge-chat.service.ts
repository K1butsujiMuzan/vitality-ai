import {
  request,
  workspace,
  WorkspaceError,
  type Suggestion,
} from './workspace.service'

export type KnowledgeSource = {
  id: string
  citationNumber: number
  documentId: string
  documentVersionId: string | null
  sha256: string
  title: string | null
  kind: string | null
  documentNumber: string | null
  documentDate: string | null
  sectionId: string | null
  sectionNumber: string | null
  page: number
  quote: string
  validity: string
  pageUrl: string | null
  originalUrl: string | null
}

export type KnowledgeCard = Pick<
  KnowledgeSource,
  | 'documentId'
  | 'documentVersionId'
  | 'title'
  | 'kind'
  | 'documentNumber'
  | 'documentDate'
  | 'originalUrl'
  | 'pageUrl'
> & { sourceIds: string[] }

type MessageInfo = {
  messageId: string
  conversationId: string
  text: string
  createdAt: string
}

export type KnowledgeAnswer = MessageInfo & {
  type: 'knowledge_answer'
  state: 'ANSWERED' | 'PARTIAL' | 'NO_SOURCES' | 'CLARIFICATION' | 'GENERAL'
  answer: string
  summary: string | null
  sources: KnowledgeSource[]
  documents: KnowledgeCard[]
  warnings: string[]
}

export type KnowledgeTurn =
  | KnowledgeAnswer
  | (MessageInfo & { type: 'knowledge_pending' })
  | (MessageInfo & { type: 'error'; code: string })

export type KnowledgeRequest = {
  requestId: string
  text: string
  messageId?: string
}

export const isConversationId = (id: string) =>
  /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id)

export function isKnowledgeTurn(
  reply: Suggestion | KnowledgeTurn
): reply is KnowledgeTurn {
  return 'messageId' in reply
}

export const knowledgeChat = {
  send: async (
    conversationId: string,
    { text, requestId }: KnowledgeRequest,
    signal?: AbortSignal
  ) => {
    try {
      return await request<Suggestion | KnowledgeTurn>(
        '/document-templates/suggest',
        { text, conversationId, requestId },
        signal
      )
    } catch (issue) {
      if (
        issue instanceof WorkspaceError &&
        issue.status === 400 &&
        issue.issues.some(
          ({ message }) =>
            typeof message === 'string' &&
            /unrecognized keys?/i.test(message) &&
            message.includes('conversationId') &&
            message.includes('requestId')
        )
      ) {
        return workspace.suggest(text, signal)
      }
      throw issue
    }
  },
  history: (id: string, offset: number, signal?: AbortSignal) =>
    request<{ items: KnowledgeTurn[]; nextOffset: number | null }>(
      '/document-templates/chat/' +
        encodeURIComponent(id) +
        '?offset=' +
        offset,
      undefined,
      signal
    ),
}

export function knowledgeError(code: string) {
  if (code === 'CHAT_INTERRUPTED')
    return 'Обработка сообщения прервалась. Отправьте его ещё раз.'
  if (code === 'PROVIDER_UNAVAILABLE')
    return 'Ассистент временно недоступен. Попробуйте ещё раз.'
  return 'Ассистент не смог ответить. Попробуйте ещё раз.'
}
