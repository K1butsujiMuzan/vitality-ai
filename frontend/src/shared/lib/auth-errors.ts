const messages: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD: 'Неверная почта или пароль.',
  INVALID_PASSWORD: 'Неверный пароль.',
  INVALID_EMAIL: 'Проверьте правильность написания почты.',
  USER_NOT_FOUND: 'Пользователь не найден.',
  USER_ALREADY_EXISTS: 'Пользователь с такой почтой уже зарегистрирован.',
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL:
    'Пользователь с такой почтой уже зарегистрирован.',
  EMAIL_NOT_VERIFIED: 'Подтвердите почту перед входом.',
  PASSWORD_TOO_SHORT: 'Пароль должен содержать не менее 8 символов.',
  PASSWORD_TOO_LONG: 'Пароль должен содержать не более 128 символов.',
  INVALID_TOKEN: 'Ссылка недействительна. Запросите новое письмо.',
  TOKEN_EXPIRED: 'Срок действия ссылки истёк. Запросите новое письмо.',
  SESSION_EXPIRED: 'Сессия истекла. Войдите снова.',
  FAILED_TO_CREATE_USER: 'Не удалось создать аккаунт. Попробуйте позже.',
  FAILED_TO_CREATE_SESSION: 'Не удалось выполнить вход. Попробуйте позже.',
  FAILED_TO_UPDATE_USER: 'Не удалось обновить данные аккаунта.',
  VALIDATION_ERROR: 'Проверьте правильность заполнения полей.',
  TOO_MANY_REQUESTS: 'Слишком много попыток. Попробуйте позже.',
  INVALID_ORIGIN: 'Вход с этого адреса недоступен. Обратитесь в поддержку.',
  ORIGIN_NOT_ALLOWED: 'Вход с этого адреса недоступен. Обратитесь в поддержку.',
  ACCESS_DENIED: 'Доступ запрещён.',
  UNAUTHORIZED: 'Для продолжения необходимо войти.',
}

export const getAuthError = (error: unknown): string => {
  if (!error || typeof error !== 'object')
    return 'Не удалось выполнить запрос. Попробуйте ещё раз.'
  const { code, status, message } = error as {
    code?: string
    status?: number
    message?: string
  }
  if (status && status >= 500)
    return 'Сервер временно недоступен. Попробуйте позже.'
  if (status === 429) return messages.TOO_MANY_REQUESTS
  if (code && messages[code]) return messages[code]
  if (message) {
    const key = message
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, '_')
      .replace(/^_|_$/g, '')
    if (messages[key]) return messages[key]
    if (/^[А-Яа-яЁё\s.,!?:;…—–«»0-9-]+$/.test(message)) return message
  }
  if (error instanceof TypeError)
    return 'Не удалось связаться с сервером. Проверьте подключение и попробуйте ещё раз.'
  return 'Не удалось выполнить запрос. Попробуйте ещё раз.'
}
