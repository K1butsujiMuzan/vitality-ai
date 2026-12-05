import { request } from './workspace.service'

export type ArchiveCard = {
  id: string
  title: string | null
  kind: string | null
  issuer: string | null
  number: string | null
  issuedOn: string | null
  validity: string
  asOf: string
}

export type ArchiveFilters = {
  q: string
  number: string
  issuedOn: string
  issuer: string
  kind: string
}

export type Depth = 1 | 2 | 3
export type HistoryInput = {
  documentId?: string
  question?: string
  depth?: Depth
}
export type StartHistory = HistoryInput & { requestId: string }
type Status = 'CREATED' | 'SENT' | 'PROCESSING' | 'FAILED' | 'SUCCESS'
export type StartResult =
  | { state: 'QUEUED'; analysisId: string; status: Status }
  | { state: 'SELECT_DOCUMENT'; candidates: ArchiveCard[] }

export type HistoryNode = Omit<ArchiveCard, 'asOf'> & {
  type: 'document' | 'unresolved'
  documentId: string | null
  versionId: string | null
  sha256: string | null
  effectiveOn: string | null
  asOf: string | null
  role: string[]
  sourceIds: string[]
  pageUrl: string | null
  originalUrl: string | null
  unresolvedReason?: 'AMBIGUOUS' | 'NOT_LINKED'
}

export type HistoryEdge = {
  id: string
  from: string
  to: string
  kind: string
  label: string
  explanation: string
  confirmed: boolean
  sourceIds: string[]
  provisionHint: string | null
  effectiveOn: string | null
  change: {
    targetDocumentId: string
    provision: string | null
    before: string | null
    after: string | null
    sourceIds: string[]
  } | null
}

export type HistorySource = {
  id: string
  documentId: string
  versionId: string | null
  sha256: string
  title: string | null
  number: string | null
  issuedOn: string | null
  page: number | null
  sectionId: string | null
  sectionNumber: string | null
  quote: string
  pageUrl: string | null
  originalUrl: string | null
}

export type HistoryPassage = {
  text: string
  sourceIds: string[]
  nodeIds: string[]
  edgeIds: string[]
}

export type HistoryResult = {
  rootDocumentId: string
  root: HistoryNode
  summary: string
  summarySourceIds: string[]
  explanation: {
    id: 'origin' | 'development' | 'changes' | 'outcome' | 'unknown'
    title: string
    passages: HistoryPassage[]
  }[]
  explanationMode: 'ai' | 'sources'
  graph: { nodes: HistoryNode[]; edges: HistoryEdge[] }
  sources: HistorySource[]
  coverage: {
    documentsAnalyzed: number
    confirmedRelations: number
    unresolvedReferences: number
    isTruncated: boolean
    partiallyExtractedDocuments: number
  }
  warnings: string[]
  depth: number
}

export type HistoryJob = {
  analysisId: string
  rootDocumentId: string
  status: Status
  analyzedAt: string | null
  error: string | null
  result: HistoryResult | null
}

type ArchiveSection = {
  label: string
  page: number
  offset: number
  endOffset: number
}
type ArchivePage = {
  page: {
    page: number
    method: string
    text: string
    sections?: ArchiveSection[]
  }
  sections?: ArchiveSection[]
}

export const documentHistoryHref = '/?section=document-history'
export const isHistoryId = (id: string) =>
  /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id)

const knowledge = '/knowledge'
const analyses = knowledge + '/history-analyses'

export const documentHistory = {
  documents: (
    filters: ArchiveFilters,
    offset: number,
    signal?: AbortSignal
  ) => {
    const query = new URLSearchParams({ limit: '20', offset: String(offset) })
    for (const [key, value] of Object.entries(filters)) {
      if (value.trim()) query.set(key, value.trim())
    }
    return request<{ items: ArchiveCard[]; nextOffset: number | null }>(
      knowledge + '/documents?' + query,
      undefined,
      signal
    )
  },
  coverage: (signal?: AbortSignal) =>
    request<{ extracted: number; partial: number; available: number }>(
      knowledge + '/coverage',
      undefined,
      signal
    ),
  start: (input: StartHistory, signal?: AbortSignal) =>
    request<StartResult>(analyses, input, signal),
  job: (id: string, signal?: AbortSignal) =>
    request<HistoryJob>(
      analyses + '/' + encodeURIComponent(id),
      undefined,
      signal
    ),
  page: (path: string, signal?: AbortSignal) =>
    request<ArchivePage>(path, undefined, signal),
}

export function archivePath(
  url: string | null,
  documentId: string,
  original = false
) {
  if (!url || !/^[a-z0-9_-]{1,160}$/i.test(documentId)) return null
  const parsed = URL.parse(url, 'https://archive.invalid')
  const path = knowledge + '/documents/' + documentId
  const expected = '/api' + path + (original ? '/original' : '')
  if (
    !parsed ||
    !url.startsWith('/api/knowledge/') ||
    parsed.pathname !== expected
  )
    return null
  if (original) return path + '/original'
  const page = parsed.searchParams.get('page')
  return page && /^[1-9]\d*$/.test(page) ? path + '?page=' + page : null
}
