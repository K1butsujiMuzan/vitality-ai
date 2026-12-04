# Backend

## Генерация черновиков

Асинхронный режим выполняет рендер в AI Worker. По умолчанию действует синхронный режим Main Server. Установите LibreOffice Writer в целевое окружение исполняющего процесса и проверьте `soffice --version` под его системной учётной записью. В Debian-совместимом образе подготовьте на этапе сборки пакеты `libreoffice-writer` и `fonts-liberation`. Если бинарник вне PATH, задайте `DOCUMENT_SOFFICE_PATH`. Для Windows подходит абсолютный путь к `soffice.com`. Нужны шрифты с кириллицей и доступный на запись временный каталог.

Worker использует prefetch 1, отдельный временный профиль на файл и таймаут LibreOffice 55 секунд. При остановке Worker прерывает активные конвертации через AbortSignal. По истечении lease задачу вернёт планировщик. `GET /api/ready/render` проверяет регистрацию consumer и доступность LibreOffice. Проверяйте доступ к S3 отдельной тестовой генерацией. Инструкция по переходу находится в [плане](docs/IMPLEMENTATION_PLAN.md).

В репозитории Compose запускает PostgreSQL и RabbitMQ. Отдельный Dockerfile Worker отсутствует. Для e2e асинхронного режима задайте `VITALITY_ASYNC_RENDER_E2E=true`, `DOCUMENT_RENDER_ASYNC=true` и `VITALITY_REAL_PDF=true`. Тест требует изолированную локальную БД и отдельный vhost RabbitMQ с тем же именем и запускается через `npm run test:e2e`.

Настройки Selectel S3 перечислены в [примере окружения](.env.example). Для интеграционной проверки PDF задайте `VITALITY_REAL_PDF=true` и запустите `npm test -- libs/domain/src/assistant/draft-layout.spec.ts`. При тех же настройках e2e каталога использует реальный LibreOffice и тестовый адаптер хранилища. [API](docs/API_CONVENTIONS.md) · [Приватное хранилище](docs/STORAGE.md)

Для подбора шаблона и чат-редактирования Main Server использует общий AI provider. Для Ollama задайте `DOCUMENT_OLLAMA_MODEL` и при необходимости `DOCUMENT_OLLAMA_URL` (локальный адрес по умолчанию `http://localhost:11434`). Чат-редактирование требует `DOCUMENT_RENDER_ASYNC=true`. Локальный seed и границы допуска архива описаны отдельно. [Контракт frontend](docs/FRONTEND_DOCUMENT_WORKFLOWS.md) · [Локальный seed](docs/TEMPLATE_IMPORT_REVIEW.md)
