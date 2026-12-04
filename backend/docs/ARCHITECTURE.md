# Целевая архитектура Vitality AI

Проект к рассмотрению, 3 декабря 2026 года. Исходное состояние описано в [аудите](PROJECT_AUDIT.md). Локальный прототип DOCUMENTS и сборка Selectel различаются. Сначала выравниваем правила доступа и восстанавливаем доставку заданий, затем открываем функции документооборота.

## Исполняемые приложения

Main Server и Worker остаются отдельными процессами одного модульного монолита NestJS. Они выпускаются как совместимая пара, используют общий PostgreSQL через Prisma и общие контракты. Main Server обслуживает REST, транзакции предметной области и постановку работ. Worker исполняет задания, отправляет события outbox и вызывает публичные команды владельцев доменных данных. RabbitMQ передаёт идентификаторы, хранилище отдаёт байты, модель получает минимальный набор разрешённых фрагментов.

```mermaid
flowchart LR
    Client[Клиент] --> API[Main Server]
    API --> Identity[Better Auth, Employee, RBAC]
    API --> Domain[Documents, Templates, Approvals, Tasks]
    API --> Retrieval[Search и Memory]
    Domain --> DB[(PostgreSQL / Prisma)]
    Identity --> DB
    Retrieval --> DB
    Domain --> Store[StorageModule]
    API --> Jobs[AnalysisTask и Outbox]
    Domain --> Jobs
    Jobs --> DB
    Dispatch[Outbox dispatcher в Worker] --> DB
    Dispatch --> MQ[RabbitMQ]
    MQ --> Worker[Worker]
    Worker --> Domain
    Worker --> Store
    Worker --> Retrieval
    Worker --> AI[AI orchestration и OCR adapters]
    Worker --> DB
    AI --> Model[Разрешённый провайдер]
    Store --> ObjectStore[(Приватное объектное хранилище)]
```

Стрелки показывают вызовы и потоки данных на уровне процессов. Прикладные модули обмениваются командами, проекциями и типизированными событиями. Запросы чтения могут использовать SQL-проекции через владельца репозитория и общий предикат доступа. Записи в таблицы выполняет модуль-владелец. Межмодульные атомарные операции координируются в прикладном сценарии с общим контекстом транзакции. В транзакциях PostgreSQL отсутствуют сетевые вызовы. Публичный интерфейс означает контракт модуля; решение о доступности REST определено в [Authorization](AUTHORIZATION.md).

## Карта модулей и границы

Реализованный фундамент подключён к Main Server через `EmployeeSessionModule` и `DomainFoundationModule` в `libs/domain/src`. В нём есть сервисы сотрудников и RBAC, жизненного цикла и связей документов, версий шаблонов, согласований, поручений, снимков и результатов ИИ. Сервисы экспортируются как внутренние NestJS-контракты. Таблица ниже сохраняет целевую карту, включая следующие этапы. Фактический статус — в [отчёте реализации](FOUNDATION_REVIEW.md).

| Модуль и области | Ответственность и сущности | Публичные операции | Зависимости и взаимодействие | Граница записи |
| --- | --- | --- | --- | --- |
| Authentication integration | Верификация сессии, адаптация Better Auth. Existing User, Session, Account, Verification, TwoFactor | `resolveSession(headers)`, библиотечные вход и выход | Better Auth, Prisma-адаптер, SMTP для OTP. Передаёт проверенный User ID в Employees | Роли и профиль сотрудника меняются через их владельцев |
| People — Employees, Departments, Positions | Профиль, дерево подразделений, справочник должностей, деактивация. Employee, Department, Position | `resolveActiveEmployee`, `onboard`, `transfer`, `deactivate`, `manageDepartment`, `managePosition` | Читает Better Auth User. Публикует изменения оргпринадлежности для политики и аудита | Не меняет User, сессии, назначения ролей и права на документ |
| Authorization / RBAC | Роли, полномочия, назначения в области, объектные grants. Role, RolePermission, RoleAssignment, DocumentGrant | `authorize(actor, action, resource)`, `visibleDocuments(actor, action)`, `assignRole`, `grantDocument`, `revoke` | People и читаемые атрибуты Documents. Общий фильтр используется поиском, файлами, результатами и памятью | Не меняет владельца документа, принадлежность сотрудника и историю согласования |
| Documents — реестр, версии, связи | Идентичность документа, жизненный цикл, комплект версий и вложений, подтверждённые отношения. Document, DocumentVersion, DocumentFile, DocumentRelation | `createDraft`, `createRevision`, `attach`, `seal`, `register`, `archive`, `linkVersions`, `getVersion` | Authorization, Storage, Templates для происхождения, события для Approvals/Search/Retention. Регистрация вызывается после согласования | Никто извне напрямую не обновляет статусы версий и связи. Модуль не удаляет объекты сам |
| Templates — каталог, версии, поля | Утверждённые DOCX, проверка манифеста и детерминированный рендер. DocumentTemplate, TemplateVersion, TemplateField | `selectApproved`, `publishVersion`, `retireVersion`, `validateValues`, `render` | Authorization, Storage и доверенные источники полей. Orchestration получает конкретную версию и манифест | Модуль не пишет DocumentVersion и не утверждает её |
| Approvals — согласование, шаги, действия | Маршрут для запечатанной версии и история решений. Approval, ApprovalStep, ApprovalAction | `start`, `decide`, `cancel`, `history`, `hasApprovedRun` | Documents, People, Authorization. Последнее решение и обновление состояния версии координирует прикладной сценарий | Не меняет содержимое версии или должность согласующего |
| Tasks and Assignments | Поручения сотрудникам, сроки и приёмка. Task, TaskAssignment | `create`, `assign`, `start`, `submit`, `accept`, `reopen`, `cancel` | People, Authorization, источник DocumentVersion. События для Notifications и Memory | Не меняет заданий Worker и состояние исходного документа |
| AI Orchestration — задачи, результаты, сравнение | Создаёт typed run, управляет диалогом недостающих полей, вызовом провайдера и доказательствами. AnalysisTask, AiResult, AiSource | `requestRun`, `provideFields`, `getResult`, `compareVersions`, `cancelRun` | Authorization, Documents, Templates, Extraction, Search. Долгие операции через Jobs. Кандидаты в черновик передаются в команду Documents | Не утверждает документы, нормы или расходные обязательства. Разбор расхождений — стратегия AI, без отдельной таблицы |
| Extraction / OCR | Изолированный разбор и сохранение версий извлечённого текста. Extraction, ExtractionChunk | `queueExtraction`, `readExtraction`, `publishArtifact` | Storage, Documents, Jobs. Событие готовности получает Search | Не меняет исходный файл и его хеш |
| Search и Institutional Memory | Индекс фрагментов, отбор разрешённых источников и хронология по связям и событиям. SearchProjection | `search`, `retrieveEvidence`, `getTimeline`, `answerFromHistory` | Authorization, Extraction, Documents, Approvals, Tasks. Для ответа с синтезом вызывает прикладной сценарий AI, который использует базовый `retrieveEvidence`. Обратный вызов из поиска к AI-репозиторию отсутствует | Индекс и ответы не изменяют первичные документы, события и ACL. KnowledgeEntry отложен до появления редактируемых утверждённых заметок |
| Notifications | Персональная запись, доставка, подтверждение прочтения. Notification | `planDelivery`, `deliver`, `listMine`, `markRead` | People, Tasks/Approvals events, Jobs, провайдер канала. Проверяет актуальность видимости при отправке | Не меняет поручение или решение согласующего |
| Audit | Минимальная неизменяемая история действий и доступа. AuditLog | `append`, `queryAuthorized` | Принимает события модулей и контекст проверенного актора. Критичные записи формируются в одной транзакции с действием | Только добавление записей. Секреты и содержимое документов не записываются |
| Retention and Deletion | Правила хранения, блокировки удаления и управляемое удаление. RetentionPolicy, RetentionHold, DeletionRequest | `evaluate`, `placeHold`, `requestDeletion`, `approveDeletion`, `purge` | Documents, Approvals, Tasks, AI, Storage и Audit через их контракты. Повторно проверяет ссылки перед удалением | Не удаляет активные данные других модулей в обход их команд |
| Storage | Приватные объекты, проверка checksum, чтение и удаление. StoredObject | `beginUpload`, `verify`, `openRead`, `issueDownload`, `deleteObject` | S3-совместимый адаптер, опциональный локальный адаптер для тестов. Перед выдачей байтов вызывающий сервис проверяет бизнес-доступ | Storage не назначает права на документ, не версионирует доменный документ |
| Jobs и RabbitMQ infrastructure | Outbox, доставка, топология, retry/DLQ, диспетчеризация и возврат просроченных lease. OutboxEvent и общий механизм AnalysisTask для долгих работ | `enqueueInTransaction`, `dispatch`, `claim`, `renew`, `complete`, `retryDue` | Prisma, RabbitMQ, зарегистрированные обработчики Worker. Доменный результат записывается вместе с fenced завершением | Брокер и dispatcher не принимают бизнес-решений. Транспорт не пишет в доменные таблицы в обход команд |

Фазы реализации в [плане](IMPLEMENTATION_PLAN.md), схема хранения в [DATABASE](DATABASE.md), вопросы пилота в [DECISIONS](DECISIONS.md).
