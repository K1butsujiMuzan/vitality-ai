# Целевая модель PostgreSQL

Логическая модель и состояние фундамента. Better Auth сохраняет текущие модели. Первый вариант предполагает один организационный контур с разграничением по подразделениям. Многоорганизационный режим требует отдельного решения, см. [DECISIONS](DECISIONS.md).

В реализации фундамента добавлены миграции `20261203173000_add_document_workflow_foundation` и `20261204090000_freeze_verified_evidence`. `AnalysisTask` расширена добавочными полями. `SearchProjection`, Notification и retention-модели ниже остаются целевыми. Permission реализован кодом `RolePermission.permissionCode` и каталогом в `AuthorizationService`, назначение — `RoleAssignment`. Уникальная регистрационная идентичность фундамента — серия, год, номер, при этом серия служит пространством нумерации. Ведомственные правила присвоения серий требуют подтверждения.

Два составных FK с `StoredObject.ownerKind`, CHECK на оба типа потребителя и отложенные constraint triggers обеспечивают единственного владельца на commit. Отложенные проверки также согласовывают указатели документа со статусами версий. Вторая миграция защищает идентичность проверенных байтов, содержание утверждённого шаблона, его поля и закреплённые версии-источники снимка. Эти проверки находятся в SQL, потому что Prisma schema не описывает такие триггеры.

## ER-диаграмма

```mermaid
erDiagram
    VERIFICATION {
        text id PK
    }
    OUTBOX_EVENT {
        uuid id PK
        text dedupKey UK
    }
    USER ||--o{ SESSION : has
    USER ||--o{ ACCOUNT : has
    USER ||--o{ TWO_FACTOR : has
    USER o|--o| EMPLOYEE : authenticates
    USER o|--o{ ANALYSIS_TASK : legacyAuthor
    DEPARTMENT o|--o{ DEPARTMENT : parent
    DEPARTMENT ||--o{ EMPLOYEE : contains
    POSITION ||--o{ EMPLOYEE : classifies
    EMPLOYEE ||--o{ ROLE_ASSIGNMENT : receives
    ROLE ||--o{ ROLE_ASSIGNMENT : assigned
    ROLE ||--o{ ROLE_PERMISSION : contains
    DEPARTMENT o|--o{ ROLE_ASSIGNMENT : scopes
    EMPLOYEE ||--o{ DOCUMENT_GRANT : receives
    EMPLOYEE ||--o{ DOCUMENT_GRANT : grantedBy
    DOCUMENT ||--o{ DOCUMENT_GRANT : scopes
    DEPARTMENT ||--o{ DOCUMENT : owns
    EMPLOYEE ||--o{ DOCUMENT : responsible
    DOCUMENT ||--o{ DOCUMENT_VERSION : versions
    DOCUMENT o|--o| DOCUMENT_VERSION : effective
    DOCUMENT o|--o| DOCUMENT_VERSION : working
    DOCUMENT_VERSION o|--o{ DOCUMENT_VERSION : predecessor
    DOCUMENT_VERSION ||--o{ DOCUMENT_FILE : files
    STORED_OBJECT ||--o| DOCUMENT_FILE : stores
    DOCUMENT_VERSION ||--o{ DOCUMENT_RELATION : source
    DOCUMENT_VERSION ||--o{ DOCUMENT_RELATION : target
    DOCUMENT_TEMPLATE ||--o{ TEMPLATE_VERSION : versions
    STORED_OBJECT ||--o| TEMPLATE_VERSION : blueprint
    TEMPLATE_VERSION ||--o{ TEMPLATE_FIELD : fields
    TEMPLATE_VERSION o|--o{ DOCUMENT_VERSION : renderedFrom
    DOCUMENT_VERSION ||--o{ APPROVAL : reviews
    APPROVAL ||--o{ APPROVAL_STEP : contains
    APPROVAL_STEP ||--o{ APPROVAL_ACTION : records
    EMPLOYEE ||--o{ APPROVAL_STEP : assigned
    EMPLOYEE o|--o{ APPROVAL_ACTION : acts
    EMPLOYEE o|--o{ APPROVAL_ACTION : previousAssignee
    EMPLOYEE o|--o{ APPROVAL_ACTION : newAssignee
    DOCUMENT_VERSION o|--o{ TASK : originates
    TASK ||--o{ TASK_ASSIGNMENT : assigned
    EMPLOYEE ||--o{ TASK : reviews
    EMPLOYEE ||--o{ TASK_ASSIGNMENT : performs
    DOCUMENT_VERSION o|--o{ ANALYSIS_TASK : subject
    DOCUMENT_VERSION ||--o{ ANALYSIS_INPUT_VERSION : input
    ANALYSIS_TASK ||--o{ ANALYSIS_INPUT_VERSION : pinsSource
    TEMPLATE_VERSION o|--o{ ANALYSIS_TASK : pins
    TEMPLATE_VERSION ||--o{ TEMPLATE_RENDER_SNAPSHOT : renders
    ANALYSIS_TASK ||--o| TEMPLATE_RENDER_SNAPSHOT : freezesInput
    EMPLOYEE o|--o{ ANALYSIS_TASK : requests
    ANALYSIS_TASK ||--o| AI_RESULT : produces
    DOCUMENT_VERSION o|--o| AI_RESULT : derivedDraft
    AI_RESULT ||--o{ AI_SOURCE : cites
    EXTRACTION_CHUNK ||--o{ AI_SOURCE : supports
    DOCUMENT_FILE ||--o{ EXTRACTION : extracted
    EXTRACTION ||--o{ EXTRACTION_CHUNK : chunks
    EXTRACTION_CHUNK ||--o| SEARCH_PROJECTION : indexed
    DOCUMENT ||--o{ RETENTION_HOLD : blockedBy
    DOCUMENT ||--o{ DELETION_REQUEST : evaluated
    RETENTION_POLICY ||--o{ DELETION_REQUEST : governs
    EMPLOYEE ||--o{ NOTIFICATION : receives
    EMPLOYEE o|--o{ AUDIT_LOG : actor
```

Verification, OutboxEvent и системные записи аудита существуют независимо от конкретного User или агрегата. Связи Document с текущей зарегистрированной версией и открытым черновиком реализуются указателями внутри того же документа. Таблица ниже задаёт дополнительные связи с авторами и утверждающими.

## Конвенции

`id` новых сущностей — UUID PK, если указан составной ключ, используется он. Better Auth ID и AnalysisTask.id остаются TEXT. Время — `timestamptz` для новых полей, даты без времени — `date`, смещения/порядок — `integer`, байты и счётчик fencing — `bigint` для новых полей либо существующий тип при расширении до отдельной миграции. Суммы в проверяемых данных — `numeric` вместе с валютой и единицей измерения. Enum/ограниченные TEXT-значения описаны в документах сценариев. JSON — `jsonb` с версией схемы. Обозначение `?` означает nullable. Индексы и ограничения ниже целевые, способ выражения в Prisma или отдельной SQL-миграции проверяется до реализации. FK по умолчанию RESTRICT. Удаление агрегатов — управляемой транзакцией, цепочки согласований и авторов архивируются.

## Существующие Better Auth модели

| Модель | Назначение, поля и типы | PK, FK, уникальность и индексы | Удаление |
| --- | --- | --- | --- |
| User | Учётная запись. `id/name/email/image? text`, `emailVerified bool`, `twoFactorEnabled bool?`, timestamps | TEXT PK id, unique email | Session, Account и TwoFactor каскадно по текущей схеме. Employee сохраняет профиль и становится без активной привязки |
| Session | `id/token/userId/ipAddress?/userAgent? text`, `expiresAt timestamp`, timestamps | TEXT PK id, unique token, index userId, FK User | Истечение или отзыв через Better Auth, каскад при удалении User |
| Account | `id/accountId/providerId/userId text`, токены, scope и password nullable TEXT, timestamps и nullable expiry | TEXT PK id, FK User, index userId. Сохраняются текущие ограничения | Каскад от User |
| Verification | `id/identifier/value text`, `expiresAt timestamp`, timestamps | TEXT PK id, index identifier, FK отсутствует | По жизненному циклу Better Auth |
| TwoFactor | `id/userId/secret/backupCodes text`, `verified bool?`, `failedVerificationCount int?`, `lockedUntil timestamp?` | TEXT PK id, FK User, индексы userId и secret | Каскад от User |

## Оргструктура и полномочия

| Модель | Назначение и основные поля | Ключи и индексы | Удаление |
| --- | --- | --- | --- |
| Department | `code/title text`, `parentId uuid?`, `active bool` | UUID PK, self-FK, unique code, index parentId. Запрет циклов в команде изменения дерева | Архив. FK сотрудников и документов RESTRICT |
| Position | `code/title text`, `active bool` | UUID PK, unique code | Архив. Профили сотрудников сохраняют ссылку |
| Employee | `userId text?`, `personnelCode text`, `displayName text`, `departmentId/positionId uuid`, `status text` | UUID PK, unique userId и personnelCode, FK User SET NULL, FK Department/Position, index (departmentId,status) и positionId. Активный Employee требует userId | Деактивация, сохранение ссылок и аудита. Отвязка User и деактивация выполняются согласованным сценарием; потеря userId всегда запрещает доступ |
| Role | `code/title text`, `active bool` | UUID PK, unique code | Архив с прекращением новых назначений |
| RolePermission | `roleId uuid`, `permissionCode text` из версионируемого каталога приложения | PK(roleId,permissionCode), FK Role, index permissionCode при обратном поиске | Отзыв права, фиксируется аудитом |
| RoleAssignment | `employeeId/roleId uuid`, `departmentId uuid?`, `validFrom timestamptz`, `validUntil?/revokedAt? timestamptz` | UUID PK, FK Employee/Role/Department, indexes (employeeId,revokedAt), departmentId. Partial unique для открытых назначений по (employeeId,roleId,scope), отдельно global и department для корректного NULL | Отзыв и хранение истории |
| DocumentGrant | `documentId/employeeId/grantedById uuid`, `action text`, `validUntil?/revokedAt? timestamptz` | UUID PK, FK documentId → Document.id, отдельные обязательные FK employeeId → Employee.id и grantedById → Employee.id с RESTRICT, partial unique(documentId,employeeId,action) для неотозванных, index(employeeId,documentId) | Отзыв сохраняет выдавшего и получателя. Удаление при управляемой очистке документа после аудита |

## Реестр, файлы и шаблоны

| Модель | Назначение и основные поля | Ключи и индексы | Удаление |
| --- | --- | --- | --- |
| Document | `departmentId/ownerEmployeeId uuid`, `kind/status/title text`, `registrySeries?/number? text`, `registeredOn? date`, `effectiveVersionId?/workingVersionId? uuid`, `lockVersion int`, timestamps | UUID PK, FK Department/Employee, составные FK (effectiveVersionId,id) и (workingVersionId,id) → DocumentVersion(id,documentId), CHECK действующий и рабочий указатели различны, если оба заданы. Unique номера в утверждённой области и году, точная область в DECISIONS. Index (departmentId,status,updatedAt) и ownerEmployeeId | Архив и tombstone по Retention. Физическое удаление метаданных возможно только по отдельной одобренной политике |
| DocumentVersion | `documentId/createdById uuid`, `predecessorId?/templateVersionId? uuid`, `revision int`, `status/title text`, `sealedAt? timestamptz`, `manifestHash? text`, timestamps | UUID PK, UNIQUE(documentId,revision), UNIQUE(id,documentId). Составной FK (predecessorId,documentId) → DocumentVersion(id,documentId), RESTRICT и MATCH SIMPLE, чтобы NULL predecessorId допускался при обязательном documentId. CHECK predecessorId <> id. FK Document/Employee/TemplateVersion, index(documentId,status) и (predecessorId,documentId) | Только purge. Команда создания под блокировкой Document выбирает предшественника с меньшей revision, что исключает циклы при неизменяемой связи |
| StoredObject | `objectKey/originalName/mediaType text`, `providerVersionId?/sha256? text`, `expectedBytes/verifiedBytes? bigint`, `status text`, `createdById? uuid`, `uploadExpiresAt? timestamptz` | UUID PK, unique objectKey, FK Employee при наличии, index(status,uploadExpiresAt). VERIFIED требует подтверждённые checksum и размер | Состояния удаления и tombstone для повтора. Очистка после проверки владельца и зависимостей |
| DocumentFile | `versionId/objectId uuid`, `role text`, `ordinal int` | UUID PK, FK Version/StoredObject, unique objectId, unique(versionId,role,ordinal). Допустимость единственного основного файла контролируется при seal | Только purge либо замена до seal с сохранением объекта до контроля сирот |
| DocumentRelation | `sourceVersionId/targetVersionId uuid`, `kind/status text`, `createdById uuid`, `evidenceLocator? jsonb` | UUID PK, FK обе версии и Employee, unique(sourceVersionId,targetVersionId,kind), index(targetVersionId,kind), CHECK source≠target | Отзыв журналируется. Подтверждённая активная входящая связь блокирует purge |
| DocumentTemplate | `code/title/kind text`, `departmentId? uuid`, `active bool` | UUID PK, unique code, FK Department, index(kind,active) | Архив, версии сохраняются |
| TemplateVersion | `templateId/objectId/createdById uuid`, `approvedById? uuid`, `revision int`, `status text`, `approvedAt? timestamptz`, `manifestHash text` | UUID PK, FK Template/StoredObject/Employee, unique(templateId,revision), unique objectId, index(templateId,status). Только одна активная APPROVED на шаблон посредством partial unique | RETIRED остаётся для воспроизводимости. RESTRICT при ссылках из документов и заданий |
| TemplateField | `templateVersionId uuid`, `key/label/type/source text`, `required bool`, `validationRules jsonb`, `defaultValue? jsonb`, `ordinal int` | UUID PK, FK TemplateVersion, unique(templateVersionId,key), unique(templateVersionId,ordinal) | Вместе с неиспользуемой версией по политике. После утверждения поля неизменяемы |

У StoredObject максимум один владелец во всём объединении DocumentFile и TemplateVersion. До присоединения владельца нет. Состояние ATTACHED требует ровно одного владельца. Два UNIQUE(objectId) гарантируют уникальность внутри своих таблиц. Межтабличный инвариант обязателен для всех путей записи и обеспечивается общей операцией присоединения. В одной транзакции она блокирует строку StoredObject по ID, после получения блокировки повторно читает статус и обе таблицы владельцев, допускает только VERIFIED без владельца, создаёт одну ссылку и меняет состояние на ATTACHED. При конкурентном конфликте с устаревшим снимком операция откатывается и при необходимости повторяется целиком. Отсоединение и начало очистки используют ту же блокировку и переводят объект в состояние, из которого присоединение запрещено. Прямые вставки в обе таблицы в обход операции запрещены. См. [Storage](STORAGE.md).

## Согласования и поручения

| Модель | Назначение и основные поля | Ключи и индексы | Удаление |
| --- | --- | --- | --- |
| Approval | `versionId/initiatedById uuid`, `status text`, `runNumber int`, `startedAt/completedAt? timestamptz` | UUID PK, FK Version/Employee, unique(versionId,runNumber), partial unique(versionId) для состояний PLANNED, RUNNING, BLOCKED, index(status,startedAt) | История сохраняется, purge только если политика разрешает её удаление |
| ApprovalStep | `approvalId/assigneeId uuid`, `sequence int`, `status text`, `dueAt? timestamptz` | UUID PK, FK Approval/Employee, unique(approvalId,sequence) для последовательного пилота, partial unique(approvalId) для ACTIVE, index(assigneeId,status,dueAt) | Завершение и отмена сохраняются. Удаление вместе с допустимой историей |
| ApprovalAction | `stepId uuid`, `actorId? uuid`, `previousAssigneeId?/newAssigneeId? uuid`, `kind text`, `comment? text`, `occurredAt timestamptz`, `requestId uuid` | UUID PK, FK Step и отдельные FK Employee для актора и назначений, unique(stepId,requestId), index(stepId,occurredAt). Для REASSIGNED обязательны прежний и новый согласующие и причина, для NULL actor требуется системное событие | Append-only. Коррекция новым событием. Удаление только по утверждённой политике |
| Task | `sourceVersionId? uuid`, `createdById/reviewerEmployeeId uuid`, `title/status text`, `dueAt? timestamptz`, `lockVersion int`, timestamps | UUID PK, FK Version и два FK Employee, reviewerEmployeeId → Employee.id RESTRICT. Indexes(sourceVersionId), (status,dueAt), (reviewerEmployeeId,status) | Завершение или отмена. Активное поручение блокирует purge версии, деактивация проверяющего историю не меняет |
| TaskAssignment | `taskId/employeeId uuid`, `role/status text`, `assignedAt timestamptz`, `endedAt? timestamptz` | UUID PK, FK Task/Employee, partial unique(taskId,employeeId,role) активных, index(employeeId,status) | История назначения сохраняется |

## Задания, поиск и эксплуатационные данные

| Модель | Назначение и основные поля | Ключи и индексы | Удаление |
| --- | --- | --- | --- |
| AnalysisTask | Расширение действующей таблицы. Существующие track/type/status/input/result/error/createdById/fencingToken/attemptCount/lease. Добавляются `kind? text`, `requesterEmployeeId?/documentVersionId?/templateVersionId? uuid`, `requestKey? text`, `dispatchGeneration int`, `nextRunAt? timestamptz`, `inputRevision int`. Типизированный JSON содержит pinned входы и для генерации значения полей | TEXT PK, существующий User FK SET NULL, новые FK Employee/Version/TemplateVersion, unique(requesterEmployeeId,kind,requestKey) для новых запросов при заполненных полях. Индексы(status,nextRunAt), (status,leaseExpiresAt), версии и существующие legacy indexes | Результаты и история удаляются с учётом retention. Legacy JSON доступен в переходном режиме |
| AnalysisInputVersion | Закрепление всех исходных версий, в том числе для сравнений и поиска перед генерацией. `taskId text`, `versionId uuid`, `purpose text` | PK(taskId,versionId,purpose), FK AnalysisTask и DocumentVersion, index(versionId,taskId). Первичный субъект может оставаться прямым FK задачи | Незавершённое задание блокирует purge источника. Терминальные задания освобождают связь после учёта сохранённых AiSource и политики хранения |
| TemplateRenderSnapshot | Неизменяемый вход рендера. `taskId text`, `templateVersionId uuid`, `inputRevision/schemaVersion int`, `valuesWithProvenance jsonb`, `snapshotSha256 text`, `createdAt timestamptz` | PK(taskId) и FK → AnalysisTask.id, FK templateVersionId → TemplateVersion.id, index(templateVersionId). При заморозке проверяются совпадение версии шаблона и ревизии со строкой задания и принадлежность исходных версий к AnalysisInputVersion этого прогона | Один снимок создаётся до публикации и не обновляется. Повторы ссылаются на него. Очистка по политике хранения после учёта связанных версий и доказательств |
| AiResult | `taskId text`, `producedVersionId? uuid`, `schemaVersion/provider/model/promptVersion text`, `payload jsonb`, `createdAt timestamptz` | UUID PK, UNIQUE(taskId), unique producedVersionId при наличии, FK AiResult.taskId → AnalysisTask.id RESTRICT, FK producedVersionId → DocumentVersion.id. Один канонический результат на прогон. Новый прогон создаёт новую задачу | Retention учитывает оригиналы и все источники. Перед purge версия результата становится недоступной |
| Extraction | `fileId uuid`, `pipelineVersion/sourceSha256/status text`, `createdAt timestamptz`, `completedAt? timestamptz` | UUID PK, FK DocumentFile, unique(fileId,sourceSha256,pipelineVersion), index(fileId,status) | Старое извлечение очищается после снятия ссылок AiSource и по retention |
| ExtractionChunk | `extractionId uuid`, `ordinal int`, `page? int`, `startOffset/endOffset int`, `locator jsonb`, `text text` | UUID PK, FK Extraction, unique(extractionId,ordinal), CHECK startOffset < endOffset. Координаты относятся к нормализованному неизменяемому артефакту | RESTRICT для цитат. Поисковая проекция удаляется вместе с фрагментом после снятия блокировок |
| AiSource | `resultId/chunkId uuid`, `startOffset/endOffset int`, `quoteText text`, `purpose text` | UUID PK, FK Result и Chunk, unique(resultId,chunkId,startOffset,endOffset,purpose), index(chunkId). Версию получают цепочкой через Extraction и DocumentFile | Только с результатом или по утверждённой очистке. Активная ссылка блокирует purge источника |
| SearchProjection | `chunkId uuid`, `language text`, `searchVector tsvector`, `indexedAt timestamptz` | PK/FK chunkId, GIN searchVector. Метаданные регистрации и ACL берутся через JOIN по фактической версии | Перестраиваемая проекция. Убирается после tombstone. Отсутствие строки не влияет на состояние документа |
| OutboxEvent | `eventType/aggregateType/aggregateId/dedupKey text`, `schemaVersion int`, `payload jsonb`, `availableAt/publishedAt?/lockedUntil? timestamptz`, `publishAttempts int`, `lockToken? uuid` | UUID PK, unique dedupKey, partial index(availableAt) для pending, index(aggregateType,aggregateId). Полиморфный ID без FK, факт публикации может пережить удаление агрегата | После срока replay и сверки состояния. Неочищенный pending сохраняется |
| Notification | `recipientId uuid`, `eventKey/channel/status text`, `resourceId? uuid`, `deliverAfter/deliveredAt?/readAt? timestamptz` | UUID PK, FK Employee, unique(recipientId,eventKey,channel), index(recipientId,readAt), index(status,deliverAfter). Публичные ссылки сверяются при открытии | По политике уведомлений, без хранения полного текста документа |
| AuditLog | `actorEmployeeId? uuid`, `action/resourceType/resourceKey/correlationId text`, `outcome text`, `metadata jsonb`, `occurredAt timestamptz` | UUID PK, FK Employee при наличии, indexes(resourceType,resourceKey,occurredAt), (actorEmployeeId,occurredAt). Ссылка на ресурс логическая, чтобы сохранить запись после purge | Append-only и отложенная очистка по отдельной политике аудита |
| RetentionPolicy | `code/documentKind/basis text`, `version/durationMonths int`, `trigger text`, `effectiveFrom/effectiveTo? date`, `active bool` | UUID PK, unique(code,version), index(documentKind,active,effectiveFrom) | Предыдущие версии архивируются. RESTRICT при ссылке запроса |
| RetentionHold | `documentId/placedById uuid`, `reason text`, `placedAt/releasedAt? timestamptz` | UUID PK, FK Document/Employee, index(documentId,releasedAt) | Снятие вместо удаления |
| DeletionRequest | `documentId/policyId/requestedById uuid`, `decidedById? uuid`, `status/reason text`, `eligibleFrom date`, `evaluatedAt/startedAt?/finishedAt? timestamptz`, `blockersSnapshot? jsonb` | UUID PK, FK Document/Policy/Employee, partial unique(documentId) для активного запроса, index(status,eligibleFrom) | Сохраняется как запись решения, ссылается на tombstone |

## Инварианты сквозных операций

Чат-редактирование сохраняет `DocumentEditDialog` и `DocumentEditMessage`. Составной FK диалога связывает базовую версию с тем же документом. Сообщение уникально по паре из диалога и ключа запроса. Подтверждение связывает сообщение максимум с одной задачей генерации и фиксирует время. Частичный уникальный индекс задачи ограничивает одну незавершённую асинхронную правку на базовую версию.

Worker блокирует документ и проверяет рабочую версию перед коммитом. Результат ссылается на прежнюю версию через существующий `predecessorId`. Предыдущий черновик получает статус `WITHDRAWN` и запечатывается, сохраняя исходные файлы. Снимок новой задачи ссылается на предыдущий снимок, а неизменённые значения несут ссылку на его хеш и ключ поля. См. [контракт истории](FRONTEND_DOCUMENT_WORKFLOWS.md#d-история-и-сравнение).

Document включает `accessClass text` для политики доступа. Для нормативных DocumentVersion дополнительно хранятся `jurisdiction?/officialSourceUrl?/officialEditionKey? text`, `validFrom?/validUntil? date`, с индексом (jurisdiction,validFrom) и проверкой порядка дат. TemplateVersion хранит `revokedAt? timestamptz`, `revokedById? uuid` (FK Employee RESTRICT) и `revocationReason? text`, чтобы отличать отзыв от обычного архивирования.


- Права и принадлежность проверяются на момент чтения и перед записью результата. Видимость производных записей следует видимости всех использованных источников.
- Документные операции блокируют строку Document или обновляют по `lockVersion`. Добавление ссылки и постановка блокировки синхронизируются с отсечкой purge. При сравнении нескольких документов блокировки берутся в устойчивом порядке по ID.
- Состояния APPROVED и REGISTERED относятся к конкретной версии. Файлы запечатанной версии читаются по зафиксированному SHA-256. Ссылка на шаблон указывает на историческую версию.
- Связь между актами из архива считается кандидатом до человеческого подтверждения. Извлечение и поиск могут быть пересозданы, оригинальная версия и история решений сохраняются.
- Создание результата, обновление AnalysisTask и добавление outbox-события выполняются в одной транзакции с проверкой fence. Запись об ошибке не подменяет успешный результат.

Связанные документы — [жизненные циклы](DOCUMENTS.md), [авторизация](AUTHORIZATION.md), [переход от текущей схемы](IMPLEMENTATION_PLAN.md).
