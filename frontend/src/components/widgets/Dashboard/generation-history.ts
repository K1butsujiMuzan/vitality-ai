const key = 'vitality.document-generations'
const eventName = 'vitality:document-generations'
const dialogsKey = 'vitality.document-dialogs'

export function generationHistory() {
  try {
    return sessionStorage.getItem(key) || ''
  } catch {
    return ''
  }
}

export function subscribeToGenerations(listener: () => void) {
  window.addEventListener(eventName, listener)
  return () => window.removeEventListener(eventName, listener)
}

export function rememberGeneration(id: string) {
  try {
    const ids = generationHistory()
      .split(',')
      .filter((item) => item && item !== id)
    sessionStorage.setItem(key, [id, ...ids].slice(0, 12).join(','))
    window.dispatchEvent(new Event(eventName))
  } catch {}
}

export function clearGenerations() {
  try {
    sessionStorage.removeItem(key)
    sessionStorage.removeItem(dialogsKey)
    window.dispatchEvent(new Event(eventName))
  } catch {}
}

export function rememberedDialog(documentId: string): string | undefined {
  try {
    const dialogs = JSON.parse(
      sessionStorage.getItem(dialogsKey) || '{}'
    ) as Record<string, string>
    return Object.hasOwn(dialogs, documentId) ? dialogs[documentId] : undefined
  } catch {
    return undefined
  }
}

export function rememberDialog(documentId: string, dialogId: string) {
  try {
    const dialogs = JSON.parse(
      sessionStorage.getItem(dialogsKey) || '{}'
    ) as Record<string, string>
    delete dialogs[documentId]
    const latest = Object.entries({ ...dialogs, [documentId]: dialogId }).slice(
      -12
    )
    sessionStorage.setItem(
      dialogsKey,
      JSON.stringify(Object.fromEntries(latest))
    )
  } catch {}
}
