# Жизненный цикл документа для frontend

Все пути ниже имеют префикс `/api`. Отправляйте cookie Better Auth с `credentials: 'include'`. Backend определяет сотрудника по сессии. Идентификаторы сотрудника, подразделения и роли не передаются для установления личности. Swagger доступен действующему сотруднику на `/api/docs`.

## A. Создание по шаблону

| Реализованная операция | Запрос | Результат |
| --- | --- | --- |
| Каталог | `GET /document-templates?kind=ORDER&departmentId=:id` | `{"items":[{"id":"…","title":"Распоряжение"}]}`. Оба фильтра необязательны, права проверяются независимо от фильтров |
| Кандидаты | `GET /document-templates/candidates` | `{"items":[{"id":"…","revision":1,"status":"CANDIDATE","template":{"id":"…","title":"…"},"provenance":{"algorithm":"structural-consensus-v1","exampleCount":9,"sources":[…],"formedAt":"…","notes":"…"}}]}`. Требуется `template.edit` или `template.approve` в области шаблона |
| Схема | `GET /document-templates/:templateId/generation-fields` | `{"templateId":"…","templateVersionId":"…","revision":1,"requiredFields":[…],"optionalFields":[…]}` |
| Запуск | `POST /draft-generations/templates/:templateId` | HTTP 202 в асинхронном режиме, DTO операции |
| Статус | `GET /draft-generations/:generationId` | Текущая операция её инициатора |
| Скачивание | `GET /draft-generations/:generationId/files/docx` или `/files/pdf` | Поток файла с проверкой текущего доступа |

Последовательность. Каталог → схема → форма → POST → polling GET → загрузка ссылок из `document.files`. Сохраняйте ключ запроса вместе с телом до ответа. Пример тела запуска.

Кандидатов показывайте на экране проверки каталога. Статусы `CANDIDATE`, `REVIEW_REQUIRED`, `REJECTED` и `ARCHIVED` не разрешают запуск генерации. После утверждения актуальная версия появляется в общей выдаче. [Библиотека архива](ARCHIVE_TEMPLATE_LIBRARY.md)

```json
{
  "requestKey": "ff8033a1-c654-41ca-97c1-5bdda66b5736",
  "templateVersionId": "a989ec05-5adc-46e7-9c2a-3bdab7466075",
  "values": {"title": "Проект благоустройства", "items": [{"sum": 1500.50}]}
}
```

Пример ответа принятия. В синхронном режиме POST отвечает 200, а успешное состояние называется `SUCCESS`.

```json
{
  "generationId": "c18494b1-978e-46ae-b887-9baf0e0a828e",
  "status": "QUEUED",
  "startedAt": null,
  "completedAt": null,
  "error": null,
  "document": null
}
```

При завершении `document` содержит UUID документа и версии, номер ревизии, статус `AWAITING_EMPLOYEE_REVIEW` и ссылки `files.docx` и `files.pdf`. Ошибки 400 содержат `issues` с путём до поля. Повтор с изменённым телом и старым ключом возвращает 409. [Сведения о каталоге и манифесте](API_CONVENTIONS.md)

## B. Создание из свободного текста

**Частично реализовано.** Сотрудник описывает задачу, модель предлагает кандидатов из доступного утверждённого каталога. Сотрудник выбирает шаблон и подтверждает значения в форме. Backend выявляет отсутствующие значения по манифесту. AI не подставляет факты, а подтверждение использует существующий POST генерации.

1. `POST /document-templates/suggest` с `{"text":"Подготовь проект распоряжения о рабочей группе"}`. Нужна активная сессия сотрудника. Только шаблоны в доступных областях `ai.run` передаются модели. HTTP 201 возвращает, например, `{"type":"proposal","message":"Выберите шаблон","candidates":[{"id":"…","title":"Распоряжение","kind":"ORDER","description":null,"reason":"Совпадает назначение"}]}`. Возможны `clarification`, `no_match` и `error` с кодом `PROVIDER_UNAVAILABLE` или `INVALID_MODEL_REPLY`. Если подходящего шаблона нет, сотрудник обращается к его владельцу. Повторный вызов выполняет новый запрос к модели и не создаёт запись в БД.
2. При нескольких кандидатах сотрудник выбирает один. Вызвать `GET /document-templates/:templateId/generation-fields`.
3. `POST /document-templates/:templateId/creation-preview` с `{"templateVersionId":"…","values":{}}`. Нужна сессия и `ai.run` в области шаблона. При пропуске обязательного поля HTTP 201 возвращает `{"type":"clarification","validation":{"message":"Проверьте значения полей","issues":[{"path":["title"],"message":"Заполните обязательное поле"}]}}`. После заполнения возвращается `{"type":"ready_for_confirmation","templateVersionId":"…"}`. При замене версии сервер отвечает 409.
4. По явному подтверждению сотрудника отправить POST генерации и продолжить сценарий A. Между preview и подтверждением backend повторно проверяет права, точную версию и значения.

Многоходовый сохраняемый диалог создания, заполнение формы из естественного языка и подключение внутренних источников для этого сценария остаются целевыми возможностями.

## C. Редактирование рабочего черновика через чат

| Реализованная операция | Запрос | Назначение и результат |
| --- | --- | --- |
| Открыть документ | `GET /documents/:documentId` | `{id,title,status,workingVersionId,effectiveVersionId,editable,versions}` |
| Создать диалог | `POST /documents/:documentId/edit-dialogs`, тело пустое или `{}` | HTTP 201, `{id,documentId,baseVersionId,createdAt,messages:[]}` |
| Восстановить диалог | `GET /document-edit-dialogs/:dialogId` | Та же форма с сохранёнными сообщениями |
| Отправить сообщение | `POST /document-edit-dialogs/:dialogId/messages` | HTTP 201 и сохранённое сообщение с типизированным ответом |
| Подтвердить | `POST /document-edit-dialogs/:dialogId/messages/:messageId/confirm`, тело пустое или `{}` | HTTP 202, сообщение с `confirmedAt` и `generationId` |
| Отклонить | `POST /document-edit-dialogs/:dialogId/messages/:messageId/reject`, тело пустое или `{}` | HTTP 200, сообщение с `rejectedAt`; генерация не создаётся |

Показывайте действие редактирования при `editable: true`. Диалог закреплён за `baseVersionId`, а предложение — за `messageId`. До подтверждения сервер сохраняет только диалог. После подтверждения используйте существующий GET статуса и скачивание из сценария A, затем перечитайте карточку. При конфликте версии перечитайте карточку, откройте новый диалог на текущей версии и запросите новое подтверждение.

Пример отправки. Повтор с тем же `requestKey` и тем же текстом возвращает существующее сообщение.

```json
{"requestKey":"550e8400-e29b-41d4-a716-446655440000","text":"Измени сумму на 150 000 рублей"}
```

Пример ответа. Все изменённые поля перечислены в `changes`; значения групп приходят массивами. Для строк можно вычислять визуальный diff по `before` и `after`.

```json
{
  "id":"a989ec05-5adc-46e7-9c2a-3bdab7466075",
  "text":"Измени сумму на 150 000 рублей",
  "response":{
    "type":"proposal",
    "message":"Обновление суммы",
    "changes":[{"key":"amount","before":120000,"after":150000}]
  },
  "createdAt":"2026-12-04T08:30:00Z",
  "rejectedAt":null,
  "confirmedAt":null,
  "generationId":null
}
```

Подтверждение возвращает это сообщение с заполненными `confirmedAt` и `generationId`. Повтор подтверждения того же сообщения возвращает ту же операцию. Изменять значения в теле подтверждения нельзя. Пример уточнения `{"type":"clarification","message":"Какой год указать?"}`. Ошибка модели оформляется как `{"type":"failed","code":"INVALID_MODEL_REPLY"}` или `PROVIDER_UNAVAILABLE`. Если запрос к модели прерван перезапуском, незавершённое сообщение становится `INTERRUPTED` через 45 секунд. Отправьте сообщение с новым ключом, если нужен повтор после ошибки.

## D. История и сравнение

- `GET /documents/:documentId` возвращает `versions` от новой к старой. Элемент содержит `id`, `revision`, `predecessorId`, `status`, `createdAt`, `template`, `edit` и `files`. Для ссылки скачивания используйте значения `files` соответствующей версии.
- `GET /documents/:documentId/versions/:versionId` возвращает `{id,revision,status,title,predecessorId,templateVersionId,values,change,files}`. Пример части ответа `{"revision":2,"status":"DRAFT","values":{"title":"Парк"},"change":{"request":"…","dialogId":"…","confirmedAt":"…","confirmedById":"…"}}`. Историческая рабочая версия после замены имеет статус `WITHDRAWN`.
- `GET /documents/:documentId/compare/:before/:after` принимает два UUID версий одного документа. Пример `{"beforeVersionId":"…","afterVersionId":"…","changes":[{"key":"amount","before":120000,"after":150000}]}`. Без сопоставимых снимков возвращается 409.

## E. Состояния и ошибки

| Сигнал backend | Состояние интерфейса |
| --- | --- |
| HTTP-запрос выполняется или `response.type=pending` | Ожидание AI, обновлять историю GET |
| `clarification` | Показать вопрос и поле для ответа |
| `proposal` без решения | Показать diff и кнопки подтверждения и отклонения |
| `response.type=rejected` и установлен `rejectedAt` | Показать, что предложение отклонено |
| `QUEUED`, `PROCESSING` | Показать очередь или выполнение и продолжить polling |
| `COMPLETED` / `SUCCESS` | Открыть рабочую версию, показать DOCX/PDF |
| `FAILED` или `response.type=failed` | Показать ошибку операции или модели |
| HTTP 409 | Конфликт версии, несопоставимые снимки, изменённый requestKey или недоступное действие |
| HTTP 401 / 403 / 404 | Вход, недостаточно прав или ресурс вне доступной области |
| `editable=false` | Режим просмотра |
| Неоднозначный выбор шаблона | Целевое состояние сценария B без действующего endpoint |

Для доступа к содержимому версий и диалогу нужна текущая сессия и права на документ. Диалог доступен своему автору. Подтверждение требует право редактирования и `ai.run`. При выключенной асинхронной генерации новые диалоги не создаются. Нормативная проверка, согласование, подписание и регистрация не входят в контракт.

При 401 остановите polling и предложите повторный вход. После входа восстановите операцию по сохранённому UUID или повторите запрос с исходным `requestKey`. Для DTO этой функции используется HTTP 400, статус 422 контрактом не предусмотрен. HTTP 500 означает серверную ошибку, а 503 может означать недоступность асинхронного рендера.
