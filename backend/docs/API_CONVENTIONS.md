# API каталога шаблонов

Общий префикс `/api`. Swagger UI доступен действующему сотруднику на `/api/docs`. Frontend отправляет cookie Better Auth с `credentials: 'include'`. Права управления проверяются в области подразделения шаблона. Ответы содержат UUID шаблона и версии. Поля ошибок валидации находятся в `issues` с элементами `{path, message}`.

| Метод | Путь после `/api` | Результат |
| --- | --- | --- |
| GET | `/document-templates` | `{items}` с доступными для генерации шаблонами |
| GET | `/document-templates/candidates` | `{items}` с кандидатами, статусом проверки и происхождением для редакторов и утверждающих своего подразделения |
| GET | `/document-templates/:templateId` | Метаданные и доступные версии |
| GET | `/document-templates/:templateId/versions/:versionId/fields` | `{versionId, fields}` |
| GET | `/document-templates/:templateId/versions/:versionId/source` | Исходный DOCX для сотрудника с правом редактирования или утверждения |
| POST | `/document-templates` | Создание записи из `{code, title, description?, kind, departmentId}` |
| PATCH | `/document-templates/:templateId` | Изменение `title` или `description` |
| POST | `/document-templates/:templateId/versions` | Multipart с `document` и строкой JSON `manifest`, создаёт версию в состоянии `DRAFT` |
| POST | `/document-templates/:templateId/versions/:versionId/submit` | Переход на проверку |
| POST | `/document-templates/:templateId/versions/:versionId/approve` | Утверждение проверенной версии |
| POST | `/document-templates/:templateId/versions/:versionId/archive` | Архивирование версии |

Манифест содержит `sourceType`, необязательные `validFrom` и `validUntil` в ISO 8601 и массив `fields`. Минимальный пример.

```json
{
  "sourceType": "EMPTY_TEMPLATE",
  "fields": [
    { "key": "title", "label": "Заголовок", "type": "STRING", "required": true }
  ]
}
```

DOCX использует тег `{title}`. Повторяющаяся секция использует `{#items}` и `{/items}`, а тип поля задаётся как `GROUP` с массивом `members`. Для передачи на проверку, утверждения и архива тело запроса не требуется. `409` означает, что переход недоступен для текущего состояния версии. `400` означает ошибку документа или манифеста. `401` означает отсутствие сессии, `403` означает, что операция запрещена.

Редактирование черновика, сравнение версий и подбор шаблона по свободному тексту описаны в [контракте frontend](FRONTEND_DOCUMENT_WORKFLOWS.md). Для подбора шаблона доступен `POST /document-templates/suggest`, а для проверки заполнения `POST /document-templates/:templateId/creation-preview`. Сохраняемый диалог создания и отметка сотрудника о завершённой проверке относятся к следующим этапам.

## Генерация черновика

| Метод | Путь после `/api` | Результат |
| --- | --- | --- |
| GET | `/document-templates/:templateId/generation-fields` | Название, описание, UUID и ревизия версии, SHA манифеста, обязательные и необязательные поля с правилами |
| POST | `/draft-generations/templates/:templateId` | Состояние новой или существующей операции |
| GET | `/draft-generations/:generationId` | Состояние операции для её инициатора |
| GET | `/draft-generations/:generationId/files/:format` | Поток `docx` или `pdf` при наличии права на документ |

Пример запроса генерации. UUID requestKey формирует клиент и хранит вместе с точным телом запроса до получения результата.

```json
{
  "requestKey": "ff8033a1-c654-41ca-97c1-5bdda66b5736",
  "templateVersionId": "a989ec05-5adc-46e7-9c2a-3bdab7466075",
  "values": {"title": "Проект благоустройства", "items": [{"sum": 1500.50}]}
}
```

Ответ содержит `generationId`, `status`, `retryable`, `createdAt`, `completedAt`, `error` и `document`. При `SUCCESS` поле `document` содержит `id`, `versionId`, `revision`, `status: "AWAITING_EMPLOYEE_REVIEW"` и API-пути `files.docx` и `files.pdf`. `CREATED` означает, что снимок сохранён. `PROCESSING` означает, что рендер выполняется. `FAILED` означает ошибку со стабильным кодом в `error`. Для `retryable: true` frontend повторяет тот же POST с тем же телом и ключом. После разрыва HTTP повтор помогает получить ID существующей операции. Изменённое тело с прежним ключом возвращает 409.

Пример ответа 400 при пропуске обязательного поля в строке группы.

```json
{
  "message": "Проверьте значения полей",
  "issues": [{"path": ["items", 0, "sum"], "message": "Заполните обязательное поле"}]
}
```

Даты передаются строкой `YYYY-MM-DD`, суммы числами максимум с двумя десятичными знаками, логические поля принимают JSON boolean. Необязательные пустые значения следует пропускать. PDF и DOCX скачиваются с cookie Better Auth, S3-ссылки клиенту не выдаются.

## Асинхронный режим генерации

При `DOCUMENT_RENDER_ASYNC=true` POST возвращает HTTP 202 и идентификатор операции. Клиент опрашивает GET. `QUEUED` означает ожидание публикации, доставки или следующей попытки. `PROCESSING` означает действующий lease. `COMPLETED` даёт объект `document` и обе ссылки. `FAILED` содержит `error: {code}`. Дополнительно возвращается `startedAt`. При временном отказе сервер сам планирует повтор по тому же снимку. Повтор POST с прежним ключом возвращает то же задание. При выключенной настройке синхронный режим сохраняет HTTP 200 и прежние состояния `CREATED` и `SUCCESS`.
