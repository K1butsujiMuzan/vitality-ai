export type Values = Record<string, unknown>
export type Rule = {
  min?: number
  max?: number
  choices?: string[]
  members?: Field[]
  format?: string
}
export type Field = Rule & {
  key: string
  label?: string
  description?: string
  type: 'STRING' | 'NUMBER' | 'DATE' | 'MONEY' | 'BOOLEAN' | 'ENUM' | 'GROUP'
  required: boolean
  defaultValue?: unknown
  validationRules?: Rule | null
}
export type Template = {
  id: string
  title: string
  kind: string
  description?: string
  reason?: string
}
export type Candidate = {
  id: string
  revision: number
  status: string
  template: Template
  provenance?: {
    formedAt?: string
    exampleCount?: number
    sources?: Record<string, unknown>[]
  }
}
export type Manifest = {
  templateId: string
  templateVersionId: string
  title: string
  description?: string
  revision: number
  requiredFields: Field[]
  optionalFields: Field[]
}
export type Files = { pdf?: string; docx?: string }
export type Generation = {
  generationId: string
  status: string
  error?: string | { code: string } | null
  retryable?: boolean
  document?: { id: string; versionId: string; revision: number; files: Files }
}
export type Change = {
  key: string
  before?: unknown
  after?: unknown
  reason?: string
}
export type Version = {
  id: string
  revision: number
  status: string
  createdAt: string
  createdById: string
  predecessorId?: string
  template?: { title: string; revision: number }
  files?: Files
}
export type DocumentRecord = {
  id: string
  title: string
  status: string
  editable: boolean
  workingVersionId?: string
  effectiveVersionId?: string
  versions: Version[]
}
export type EditMessage = {
  id: string
  text: string
  generationId?: string
  confirmedAt?: string
  rejectedAt?: string
  response: {
    type: string
    message?: string
    changes?: Change[]
    code?: string
  }
}
type EditDialog = { id: string; messages: EditMessage[] }

const root = '/api/workspace'
const segment = encodeURIComponent
type Issue = { path: (string | number)[]; message: string }

export class WorkspaceError extends Error {
  constructor(
    public status: number,
    message: string,
    public issues: Issue[] = []
  ) {
    super(message)
  }
}
async function request<T>(
  path: string,
  input?: unknown,
  signal?: AbortSignal
): Promise<T> {
  const posting = input !== undefined
  let response: Response
  try {
    const body =
      input instanceof FormData
        ? input
        : posting
          ? JSON.stringify(input)
          : undefined
    response = await fetch(root + path, {
      method: posting ? 'POST' : 'GET',
      headers:
        posting && !(input instanceof FormData)
          ? { 'content-type': 'application/json' }
          : undefined,
      body,
      signal,
      cache: 'no-store',
      credentials: 'same-origin',
    })
  } catch {
    if (signal?.aborted) throw signal.reason
    throw new WorkspaceError(503, 'Не удалось связаться с сервером.')
  }
  if (response.status === 204) return undefined as T
  const data = await response.json().catch(() => null)
  if (!response.ok) {
    const messages: Record<number, string> = {
      401: 'Сессия истекла. Войдите снова.',
      403: 'У вашей учётной записи нет доступа к этой операции.',
      404: 'Ресурс не найден или недоступен.',
      409: 'Данные изменились или операция уже выполняется. Обновите состояние.',
      413: 'Превышен допустимый размер запроса.',
    }
    throw new WorkspaceError(
      response.status,
      messages[response.status] ||
        (response.status >= 500
          ? 'Сервис временно недоступен.'
          : typeof data?.message === 'string'
            ? data.message
            : 'Проверьте данные запроса.'),
      Array.isArray(data?.issues) ? data.issues : []
    )
  }
  if (!data) throw new WorkspaceError(502, 'Сервер вернул пустой ответ.')
  return data as T
}

export const workspace = {
  templates: (signal?: AbortSignal) =>
    request<{ items: Template[] }>('/document-templates', undefined, signal),
  candidates: (signal?: AbortSignal) =>
    request<{ items: Candidate[] }>(
      '/document-templates/candidates',
      undefined,
      signal
    ),
  suggest: (text: string) =>
    request<{ type: string; message?: string; candidates?: Template[] }>(
      '/document-templates/suggest',
      { text }
    ),
  fields: (id: string, signal?: AbortSignal) =>
    request<Manifest>(
      '/document-templates/' + segment(id) + '/generation-fields',
      undefined,
      signal
    ),
  preview: (manifest: Manifest, values: Values) =>
    request<{ type: string; validation?: { issues?: Issue[] } }>(
      '/document-templates/' +
        segment(manifest.templateId) +
        '/creation-preview',
      { templateVersionId: manifest.templateVersionId, values }
    ),
  generate: (manifest: Manifest, values: Values, requestKey: string) =>
    request<Generation>(
      '/draft-generations/templates/' + segment(manifest.templateId),
      { requestKey, templateVersionId: manifest.templateVersionId, values }
    ),
  generation: (id: string, signal?: AbortSignal) =>
    request<Generation>('/draft-generations/' + segment(id), undefined, signal),
  document: (id: string, signal?: AbortSignal) =>
    request<DocumentRecord>('/documents/' + segment(id), undefined, signal),
  version: (id: string, versionId: string, signal?: AbortSignal) =>
    request<{
      values: Values | null
      change?: { request: string }
      files?: Files
    }>(
      '/documents/' + segment(id) + '/versions/' + segment(versionId),
      undefined,
      signal
    ),
  compare: (id: string, before: string, after: string) =>
    request<{ changes: Change[] }>(
      '/documents/' +
        segment(id) +
        '/compare/' +
        segment(before) +
        '/' +
        segment(after)
    ),
  openEdit: (id: string) =>
    request<EditDialog>('/documents/' + segment(id) + '/edit-dialogs', {}),
  editDialog: (id: string, signal?: AbortSignal) =>
    request<EditDialog>(
      '/document-edit-dialogs/' + segment(id),
      undefined,
      signal
    ),
  edit: (id: string, text: string, requestKey: string) =>
    request<EditMessage>(
      '/document-edit-dialogs/' + segment(id) + '/messages',
      { requestKey, text }
    ),
  decide: (id: string, message: string, confirm: boolean) =>
    request<EditMessage>(
      '/document-edit-dialogs/' +
        segment(id) +
        '/messages/' +
        segment(message) +
        (confirm ? '/confirm' : '/reject'),
      {}
    ),
  analyze: (file: File, context: string) => {
    const form = new FormData()
    form.set('document', file)
    form.set('context', context)
    return request<{ taskId: string; status: string }>(
      '/ai-tasks/documents',
      form
    )
  },
  analysis: (id: string) =>
    request<{
      status: string
      result: {
        summary: string
        overallAssessment: string
        risks: { title: string; description: string }[]
      } | null
    }>('/ai-tasks/documents/' + segment(id) + '/result'),
  logout: () => request('/auth/sign-out', {}),
}

export async function poll<T>(
  read: () => Promise<T>,
  pending: (value: T) => boolean,
  signal?: AbortSignal
) {
  const timeout = Date.now() + 120000
  while (true) {
    signal?.throwIfAborted()
    const value = await read()
    if (!pending(value) || Date.now() > timeout) return value
    await new Promise<void>((resolve) => setTimeout(resolve, 2000))
  }
}

export const generationPending = (state: Generation) =>
  !['SUCCESS', 'COMPLETED', 'FAILED', 'CANCELLED'].includes(state.status) &&
  !state.document

export function fileURL(path: string | undefined, format: 'pdf' | 'docx') {
  if (
    !path ||
    !new RegExp(
      '^/api/draft-generations/[a-f0-9-]{36}/files/' + format + '$',
      'i'
    ).test(path)
  )
    return null
  return root + path.slice(4)
}

export function errorText(error: unknown) {
  return error instanceof Error
    ? error.message
    : 'Не удалось выполнить операцию.'
}
