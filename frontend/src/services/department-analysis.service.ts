import { request, workspaceResponse } from './workspace.service'

export const departmentUploadLimit = 10 * 1024 * 1024
const base = '/department-analysis'
const jobPath = (id: string) => base + '/jobs/' + encodeURIComponent(id)

export type AnalysisUnit = {
  id: string
  number: string | null
  page: number | null
  text: string
}
export type Competency = {
  id: string
  unitId: string
  name: string
  quote: string
  page: number | null
  number: string | null
}
export type Selection = {
  unitId: string
  reason: string | null
  explanation: string | null
  competenceIds: string[]
  obligation: string | null
  deadline: string | null
}
export type Decision = 'confirmed' | 'rejected' | 'added'
export type AnalysisResult = {
  profileId: string
  units: AnalysisUnit[]
  selections: Selection[]
  competencies: Competency[]
  decisions: Record<string, Decision>
  summary: string
  warnings: string[]
  relatedDocuments: { id: string; title: string }[]
}
export type ProfileResult = {
  approvedAt?: string | null
  competencies: Competency[]
  warnings: string[]
}
export type JobSource =
  { type: 'file'; name: string } | { type: 'archive'; id: string }

type JobDTO = {
  id: string
  source: JobSource
  status: string
  error: string | { code: string } | null
}
export type AnalysisJob =
  | (JobDTO & {
      kind: 'DEPARTMENT_DOCUMENT_REVIEW'
      result: AnalysisResult | null
    })
  | (JobDTO & { kind: 'DEPARTMENT_PROFILE'; result: ProfileResult | null })

export type KnowledgeItem = {
  id: string
  title: string
  number?: string | null
  date?: string | null
  issuer?: string | null
}
export type ArchivePage = { page: number; text: string }
export type ArchiveOriginal = {
  archiveId: string
  pages: ArchivePage[]
  warnings: string[]
}
export type KnowledgeDocument = Partial<KnowledgeItem> & {
  document?: KnowledgeItem
  pages?: ArchivePage[]
  page?: ArchivePage | number
  text?: string
  warnings?: string[]
  nextPage?: number | null
  totalPages?: number
}

export const isDepartmentJobId = (id: string) =>
  /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id)

export function validDepartmentFile(file: File) {
  return (
    /\.(pdf|docx)$/i.test(file.name) &&
    file.size > 0 &&
    file.size <= departmentUploadLimit
  )
}

function upload(file: File) {
  const data = new FormData()
  data.set('file', file)
  return data
}

type Started = { id: string; status: 'CREATED' }
export const departmentAnalysis = {
  profile: (signal?: AbortSignal) =>
    request<{ profile: { id: string } | null }>(
      base + '/profile',
      undefined,
      signal
    ),
  start: (source: File | { archiveId: string }, signal?: AbortSignal) =>
    request<Started>(
      base + '/jobs',
      source instanceof File ? upload(source) : source,
      signal
    ),
  job: (id: string, signal?: AbortSignal) =>
    request<AnalysisJob>(jobPath(id), undefined, signal),
  decide: (
    id: string,
    unit: string,
    decision: Decision,
    signal?: AbortSignal
  ) =>
    request<AnalysisJob>(
      jobPath(id) + '/points/' + encodeURIComponent(unit),
      { decision },
      signal
    ),
  original: (id: string, signal?: AbortSignal) =>
    workspaceResponse(jobPath(id) + '/original', undefined, signal),
  knowledge: (query: string, offset: number, signal?: AbortSignal) => {
    const params = new URLSearchParams({
      q: query.trim(),
      limit: '20',
      offset: String(offset),
    })
    return request<{ items: KnowledgeItem[]; nextOffset: number | null }>(
      '/knowledge/documents?' + params,
      undefined,
      signal
    )
  },
  knowledgeDocument: (id: string, page: number, signal?: AbortSignal) =>
    request<KnowledgeDocument>(
      '/knowledge/documents/' + encodeURIComponent(id) + '?page=' + page,
      undefined,
      signal
    ),
  submitProfile: (departmentId: string, file: File, signal?: AbortSignal) =>
    request<Started>(
      base + '/profiles/' + encodeURIComponent(departmentId),
      upload(file),
      signal
    ),
  approveProfile: (id: string, signal?: AbortSignal) =>
    request<AnalysisJob>(
      base + '/profiles/' + encodeURIComponent(id) + '/approve',
      undefined,
      signal,
      'POST'
    ),
}
