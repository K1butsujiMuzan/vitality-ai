# Фоновая обработка и доставка

Сохраняются publisher confirms, mandatory returns, durable доставка, PostgreSQL claim, lease, heartbeat и fencing token. Текущий API всё ещё создаёт AnalysisTask и публикует отдельно. Планировщик зарегистрирован, восстановление просроченного задания проверяется сквозным тестом. Цель следующего этапа доставки — at least once с идемпотентным эффектом через outbox.

## Транспорт

В текущем коде зарегистрирован `ScheduleModule.forRoot()`. Старый consumer и recovery принимают только `AnalysisTask.kind IS NULL`. Подготовленные типизированные задания, включая снимки шаблонов, не попадают в старую очередь. Таблица ниже описывает будущую топологию. Старые exchange, очередь, envelope и ACK после записи сохранены.

Предлагается durable topic exchange `vitality.jobs.v1`. Один consumer-пул на группу работ с отдельной конфигурацией prefetch, CPU и таймаута. Для каждой группы — отдельная `<queue>.dlq` и контролируемый оператором replay. Длительные повторы планируются БД через `nextRunAt` и Outbox, чтобы после рестарта сохранялись дата и причина. Сценарий приложения не зависит от плагина delayed message.

| Очередь | Routing key | Виды работ |
| --- | --- | --- |
| `vitality.extract.v1` | `extract.*` | `extract.text`, `extract.ocr` |
| `vitality.index.v1` | `index.*` | `index.upsert`, `index.remove`, `index.embed` после принятия решения о векторах |
| `vitality.ai.v1` | `ai.*` | `ai.analyze`, `ai.draft`, `ai.compare`, `ai.memory` для долгих ответов |
| `vitality.render.v1` | `render.*` | `render.template` |
| `vitality.bulk.v1` | `bulk.*` | `bulk.import`, `bulk.reindex` с порционной постановкой работ |
| `vitality.notify.v1` | `notify.*` | `notify.deliver` |
| `vitality.retention.v1` | `retention.*` | `retention.evaluate`, `retention.purge`, `retention.orphanCleanup` |

Это предлагаемая топология. На переходе старые exchange/queue и payload `{taskId}` сохраняются до drain. Их нельзя переобъявлять под другой тип или аргументы. Именование DLQ централизовано в общем topology module, доступ к replay ограничен аудитируемой ролью оператора.

```json
{
  "schemaVersion": 1,
  "messageId": "ca5bbbee-9af7-42d2-b2d1-a03b039aa671",
  "taskId": "2a01dc9d-efae-48dd-a740-6d3b88ea1e9e",
  "generation": 1,
  "kind": "extract.text",
  "correlationId": "8eef933b-ce2a-410c-84b9-41e343118541"
}
```

`messageId` — стабильный идентификатор outbox-публикации, также задаётся в AMQP properties. `generation` — номер запланированной доставки задания, а fence — номер фактически полученного владения в БД. Consumer валидирует версию, формат и соответствие kind/маршрута/поколения записи в PostgreSQL. Сообщение не несёт байты, черновик, учётные данные, ACL или персональные поля.

## Жизненный цикл задания

```mermaid
stateDiagram-v2
    [*] --> CREATED
    [*] --> WAITING_INPUT
    CREATED --> SENT: broker confirm
    CREATED --> PROCESSING: Worker опередил отметку confirm
    SENT --> PROCESSING: атомарный claim
    PROCESSING --> WAITING_INPUT: обязательные данные отсутствуют
    WAITING_INPUT --> CREATED: проверены ввод и ревизия
    PROCESSING --> RETRY_WAIT: временный сбой или истёк lease
    RETRY_WAIT --> CREATED: наступил nextRunAt
    PROCESSING --> SUCCESS: fenced commit
    PROCESSING --> FAILED: постоянный сбой или предел попыток
    RETRY_WAIT --> FAILED: исчерпан бюджет
    WAITING_INPUT --> CANCELLED: отмена или истечение ожидания
    CREATED --> CANCELLED: отмена
    SENT --> CANCELLED: отмена
    RETRY_WAIT --> CANCELLED: отмена
    PROCESSING --> CANCELLED: применена отсечка выполнения
```

- Main Server синхронно выполняет ACL, CRUD, изменение согласования и запись команды. Для долгой работы в одной транзакции создаёт задание и OutboxEvent с unique dedupKey вида `job:<taskId>:<generation>`. WAITING_INPUT создаётся без outbox; переход после валидации вводит новое поколение. GET результата работает из PostgreSQL.
- Dispatcher резервирует готовые строки outbox с ограниченным lease/lock token, публикует вне транзакции, ждёт confirm с таймаутом и учитывает mandatory return. Отметка published условна текущему lock token. SENT обновляется только для CREATED того же поколения, если Worker уже начал или закончил работу, состояние не понижается.
- Для `TEMPLATE_RENDER` переход в готовый к доставке CREATED проверяет ожидаемую ревизию, записывает неизменяемый `TemplateRenderSnapshot` и outbox одной транзакцией. WAITING_INPUT хранит редактируемые данные отдельно от готового снимка. Повторное поколение использует тот же снимок по taskId. Изменение значения или версии после заморозки требует нового taskId. При отсутствии снимка Worker фиксирует ошибку целостности и не рендерит. Сохранение созданной версии и AiResult с FK на AnalysisTask входит в fenced commit до ACK. См. [Templates](TEMPLATES.md).
- Worker атомарно claim-ит допустимое поколение, выдаёт lease и новый monotonic fence. Обновляет lease, прекращает работу при потере владения и фиксирует терминальный эффект одним коммитом. ACK отправляет после durable результата либо durable перехода в RETRY_WAIT/WAITING_INPUT. Дубликат терминального или устаревшего поколения ACK без повторного эффекта. Активный дубль можно ACK после подтверждения существования действующего claim и доступности recovery. Битое сообщение — reject в DLQ без requeue. При непонятном состоянии БД consumer приостанавливается и использует ограниченный инфраструктурный backoff, чтобы избежать горячего цикла.
- Retry для временных сбоев с экспоненциальной задержкой и jitter. Бюджет попыток и deadline определяются видом задания, для анализа стартовая гипотеза — три попытки, настраивается после нагрузочной проверки. Постоянная ошибка сохраняется как FAILED. Уведомление о терминальном сбое в DLQ при необходимости публикуется отдельным outbox-событием с обезличенным кодом, оригинал подтверждается после durable записи. Replay запускает новое поколение только после авторизованного решения и повторной проверки ACL, со связью на исходный отказ.
- Recovery регистрируется явно в Worker. Он подбирает просроченные outbox lease, PROCESSING с просроченным lease и просроченный SENT/CREATED по проверенному дедлайну доставки. Переход атомарно инвалидирует старое поколение или fence и формирует новое outbox-событие. Несколько экземпляров Worker не выбирают один эффект за счёт условных SQL-обновлений и unique dedupKey.
- Запись канонического результата ограничена unique(taskId). Для SMTP при неоднозначном ответе удерживается состояние неопределённой доставки или используется идемпотентность поставщика. Для объектов применяется проверяемый staging и detach orphan. Отмена инвалидирует fence и запрещает финальный коммит, уже отправленное внешнее уведомление не отзывается автоматически.

## Проверки до перехода

Падение между commit и publish, после confirm до отметки outbox, после сохранения результата до ACK, потеря lease, outage БД или RabbitMQ, malformed message, повтор DLQ, старт Worker первым, отмена во время обработки. Проверяются размер очереди, возраст старейших задач, задержка outbox, частота retries, lease expiry, DLQ depth и отсутствие дублей результата. Сроки и бюджеты см. [DECISIONS](DECISIONS.md).

## Перенос рендера в Worker

| Компонент | До изменения | Реализация |
| --- | --- | --- |
| Outbox | Модель и unique dedupKey | Задача, снимок и первое событие в одной транзакции |
| Dispatcher | Отсутствовал | Worker резервирует событие через FOR UPDATE SKIP LOCKED и ограниченный lock token |
| Publisher confirms | Durable, mandatory и confirm | Использованы с десятисекундным таймаутом и задержкой повторной попытки |
| Consumer | Очередь анализа | Добавлен обработчик отдельного routing key на той же очереди |
| Atomic claim | Lease и fence для синхронного рендера | Асинхронно захватывается только CREATED с точным номером доставки |
| Lease/fencing | Существовали в Prisma и Worker | Рендер обновляет lease через существующий heartbeat и сверяет fence перед сохранением |
| Recovery | Планировщик старых заданий | Добавлен локальный поиск просроченных lease рендера и атомарная постановка следующей доставки |
| Генерация | Main Server | Общий исполнитель и поддерживаемый синхронный путь |
| Идемпотентность | requestKey и unique AiResult | Дубликаты сообщения не захватывают операцию повторно, готовая пара файлов проверяется и может быть присоединена |

Exchange `vitality-ai.exchange` и durable queue `vitality-ai.analysis-task` переиспользуются. Старый routing key `vitality-ai.analysis-task.requested` и payload `{taskId}` сохранены. Новый `vitality-ai.template-render.requested` передаёт `{generationId, delivery, version: 1}`. При mandatory return, отсутствии confirm или временном отказе outbox остаётся ожидающим. Сбой после confirm может привести к повторной доставке. Claim, номер доставки и уникальный AiResult ограничивают эффект одной версией. Обратная совместимость требует обновить **все** экземпляры Worker на общей очереди до включения producer.

При извлечении готовых результатов используются исходный снимок и актуальные права. При истёкшем lease Worker Recovery меняет fence и планирует новую доставку. Ошибки конвертации, чтения или записи S3 и коммита повторяются в рамках бюджета трёх попыток. Для уведомления frontend фиксируется стабильный код терминальной ошибки.

Main Server и Worker используют одно объявление существующей durable топологии. Worker может запуститься первым на пустом vhost, создать прежнюю привязку и добавить привязку рендера до регистрации consumer. Локальный сценарий проверяет потерю канала подтверждений и возврат mandatory без остановки общего брокера, повтор публикации до записи `publishedAt`, два конкурентных захвата, истечение lease, частичную загрузку и завершение уже поставленной операции при выключении флага. [Локальная приёмка](IMPLEMENTATION_PLAN.md#локальная-приёмка-задачи-42)
