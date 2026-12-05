# Развёртывание VitalityDocs

Инструкция рассчитана на два сценария. Для разработки Next.js, Main Server и Worker запускаются локально, а PostgreSQL и RabbitMQ — через Compose. Для рабочего контура Next.js разворачивается на Vercel или собственном Node-сервере, а backend и фоновые сервисы — на Linux. Новые API проверяйте сначала с отдельным тестовым окружением.

## 1. Подготовьте инструменты

| Инструмент                         | Для чего нужен                                            |
| ---------------------------------- | --------------------------------------------------------- |
| Git, Node.js и npm                 | Получение исходников, установка и сборка backend          |
| Bun                                | Установка frontend, запуск и проверки по `bun.lock`       |
| Docker с Compose v2                | Локальные PostgreSQL и RabbitMQ, production-образ backend |
| LibreOffice Writer                 | Сборка PDF из DOCX                                        |
| Ollama с выбранной моделью         | Подбор шаблонов и AI-сценарии                             |
| Приватное S3-совместимое хранилище | Рабочие шаблоны, исходники и результирующие файлы         |

Для frontend CI проекта использует Node.js 24 и Bun 1.4.5. Dockerfile backend использует Node.js 22. Для локального запуска пригодится Node.js 24, если нужно проверять оба компонента на одной машине.

```sh
git clone https://github.com/K1butsujiMuzan/vitality-ai.git
cd vitality-ai
node --version
npm --version
bun --version
docker compose version
```

## 2. Создайте backend/.env

На Linux, macOS или в Git Bash выполните `cp backend/.env.example backend/.env`. В PowerShell используйте `Copy-Item backend/.env.example backend/.env`. Файл из репозитория содержит параметры хранилища и рендера. Добавьте все обязательные значения из схемы окружения.

Следующий блок описывает локальный контур. Замените строки `replace_…` своими значениями. Пароль в `DATABASE_URL` и `POSTGRES_PASSWORD` должен совпадать. То же относится к паролю RabbitMQ в двух переменных. Спецсимволы в паролях URL кодируются по правилам URL.

```dotenv
MAIN_SERVER_PORT=5000
AI_WORKER_PORT=5001
MAIN_BIND_HOST=127.0.0.1
WORKER_BIND_HOST=127.0.0.1
POSTGRES_USER=vitality
POSTGRES_PASSWORD=replace_local_db_password
POSTGRES_DB=vitality
DATABASE_URL=postgresql://vitality:replace_local_db_password@localhost:5433/vitality
RABBITMQ_DEFAULT_USER=vitality
RABBITMQ_DEFAULT_PASS=replace_local_mq_password
RABBITMQ_URL=amqp://vitality:replace_local_mq_password@localhost:5672/
BETTER_AUTH_SECRET=replace_random_secret
BETTER_AUTH_URL=http://localhost:5000
GOOGLE_CLIENT_ID=replace_google_client_id
GOOGLE_CLIENT_SECRET=replace_google_client_secret
GITHUB_CLIENT_ID=replace_github_client_id
GITHUB_CLIENT_SECRET=replace_github_client_secret
EMAIL_HOST=replace_smtp_host
EMAIL_PORT=465
EMAIL_SECURE=true
EMAIL_USER=replace_smtp_user
EMAIL_PASSWORD=replace_smtp_password
EMAIL_FROM=replace_sender_address
DOCUMENT_STORAGE_DIR=tmp/documents
DOCUMENT_OLLAMA_URL=http://localhost:11434
DOCUMENT_OLLAMA_MODEL=replace_model_installed_in_ollama
DOCUMENT_RENDER_ASYNC=false
```

Секрет Better Auth можно создать командой `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`. Храните его в серверном окружении. Для проверки только email/password разрешается оставить тестовые значения в полях неиспользуемых внешних провайдеров, поскольку схема требует непустые строки. OAuth и отправка писем потребуют действующих настроек. Список ключей определяется [схемой окружения](backend/libs/common/src/config/env.schema.ts).

Если тестируете работу с файлами в S3, заполните всю группу `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`. Оставьте всю группу незаполненной, если хранилище не подключается. Частично настроенная группа может остановить старт. Для просмотра и генерации в полном контуре используйте отдельный приватный тестовый bucket. [Документация хранилища](backend/docs/STORAGE.md).

## 3. Запустите БД, очередь и backend

Из корня репозитория:

```sh
cd backend
npm ci
docker compose up -d postgres rabbitmq
docker compose ps
npx prisma generate --config prisma7.config.ts
npx prisma migrate deploy --config prisma7.config.ts
npx prisma migrate status --config prisma7.config.ts
```

Compose публикует PostgreSQL на порту 5433 на хосте и RabbitMQ на 5672. База должна отвечать до запуска миграций. Для чистого локального контура используйте новую базу. Для существующей базы проверьте историю миграций и резервную копию по [инструкции Selectel](backend/docs/SELECTEL_DEPLOYMENT.md).

Запустите Worker и Main Server в отдельных терминалах из каталога `backend`.

```sh
npm run start:dev -- ai-analysis-worker
```

```sh
npm run start:dev -- main-server
```

В Windows для вызовов используйте `curl.exe`, если `curl` указывает на командлет PowerShell.

```sh
curl -i http://localhost:5000/api/auth/get-session
curl -i http://localhost:5001/api/ready/render
```

Проверка сессии из обычного терминала обычно выполняется без cookie. Для пользовательской проверки войдите через браузер. Readiness Worker показывает, что зарегистрирован потребитель и доступен LibreOffice. При ошибке проверьте RabbitMQ и `soffice --version`. На Windows можно задать абсолютный путь к `soffice.com` через `DOCUMENT_SOFFICE_PATH`. Убедитесь, что на машине есть шрифты с кириллицей и доступен временный каталог.

Если нужен AI, запустите Ollama и проверьте, что модель из `DOCUMENT_OLLAMA_MODEL` есть в `ollama list` на том же сервере. В контейнерном окружении `localhost` означает сеть самого процесса. Для Selectel с host network адрес Ollama на том же хосте обычно `http://127.0.0.1:11434`.

## 4. Запустите frontend и проверьте вход

В отдельном терминале, из корня репозитория:

```sh
cd frontend
bun install --frozen-lockfile
bun run dev
```

До запуска создайте `frontend/.env.local` по [примеру](frontend/.env.example).

```dotenv
AUTH_API_URL=http://localhost:5000/api/auth
NEXT_PUBLIC_RECAPTCHA_SITE_KEY=replace_site_key
RECAPTCHA_SECRET_KEY=replace_server_secret
RECAPTCHA_ALLOWED_HOSTNAMES=localhost
```

Откройте `http://localhost:3000/welcome`, затем пройдите вход или регистрацию. Для документных функций пользователь должен быть связан с действующим сотрудником. Локальный тестовый seed работает только с выделенной БД и имеет свои требования к её имени и портам. Утверждённые шаблоны, профиль полномочий и документы в архиве добавляются отдельно. [Локальная подготовка данных](backend/docs/TEMPLATE_IMPORT_REVIEW.md).

Рабочие ссылки строятся на домене frontend. Например, сохранённый результат профильного анализа открывается через `/?section=department-analysis&job=<id>`, а история решения через `/?section=document-history&analysisId=<id>`. Один и тот же идентификатор имеет смысл в окружении, где был сохранён результат.

## 5. Production на Selectel и Vercel

1. **Подготовьте backend.** Соберите Main Server и Worker из одного коммита, проверьте совместимость схемы и наличие отдельной тестовой инфраструктуры. Подробные команды для образа, миграций, запуска, Nginx и отката приведены в [инструкции backend на Selectel](backend/docs/SELECTEL_DEPLOYMENT.md).
2. **Подключите репозиторий к Vercel.** Выберите Next.js и укажите `frontend` в Root Directory. Для установки используйте `bun install --frozen-lockfile`, для сборки — `bun run build`. [Настройки корневого каталога Vercel](https://vercel.com/docs/monorepos).
3. **Задайте переменные Preview и Production.** `AUTH_API_URL` — HTTPS-адрес соответствующего backend с окончанием `/api/auth`. Для reCAPTCHA укажите ключи и имена реальных frontend-хостов. Preview можно подключить к тестовому API, а Production к рабочему. Изменения окружения применяются к новой выкладке. [Окружения и повторная выкладка Vercel](https://vercel.com/docs/environment-variables/managing-environment-variables).
4. **Согласуйте публичные адреса.** В backend `BETTER_AUTH_URL` задаёт базовый адрес Better Auth. Для OAuth зарегистрируйте callback URL, который создаёт Better Auth на выбранном публичном домене, и разрешите фактический origin приложения в настройках доверенных origins. В снимке репозитория локальные origins заданы в коде. Простая смена переменных frontend не меняет этот список. [Настройки Better Auth](https://better-auth.com/docs/reference/options).
5. **Проверьте связку.** Выполните вход, обновите главную, откройте шаблон и попробуйте получить приватный документ с действующей сессией. Для полного релиза проверьте создание DOCX и PDF, открытие сохранённой задачи, цитаты общего чата и недоступность чужой задачи.

При самостоятельном размещении frontend запустите `bun install --frozen-lockfile`, `bun run build` и `bun run start` из `frontend`. Перед процессом можно поставить HTTPS-прокси. Режим статического экспорта не обслуживает авторизацию, прокси и приватные серверные маршруты. [Варианты развёртывания Next.js](https://nextjs.org/docs/app/getting-started/deploying).

## 6. Диагностика после выкладки

| Симптом                                         | Что проверить                                                                                                          |
| ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Виджет reCAPTCHA показывает неверный ключ       | Тип ключа v2, фактическое имя домена, сочетание публичного ключа и секрета, новое развёртывание после смены переменных |
| Вход проходит, но главная возвращает на welcome | `/api/auth/get-session` на домене frontend, cookie после входа, HTTPS и точный `AUTH_API_URL`                          |
| API возвращает 401 или 403                      | Состояние сессии, активного сотрудника, права на ресурс и origin запроса                                               |
| Новый режим возвращает 404                      | Подключённый релиз API и конкретный маршрут. Публичный и тестовый backend могут поддерживать разные наборы функций     |
| Длительная задача остаётся в очереди            | Запущенный Worker, правильный vhost RabbitMQ, наличие consumer, сроки lease и журнал Worker                            |
| Генерация завершается ошибкой                   | LibreOffice, шрифты, права на временную папку, состояние приватного S3 и доступ к утверждённому шаблону                |
| Цитата есть, а оригинал недоступен              | Права чтения, наличие бинарного объекта, контрольную сумму и возможность открыть извлечённую страницу                  |

При откате приложения сохраните журналы и состояние задач. Сначала прекратите отправку новых асинхронных задач, сохраните совместимый Worker для накопленной очереди и верните прежние образы/развёртывания. Базу восстанавливайте по отдельной процедуре, сначала на изолированной копии.
