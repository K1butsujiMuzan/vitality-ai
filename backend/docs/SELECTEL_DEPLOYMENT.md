# Backend на VPS Selectel

Эта инструкция разворачивает Main Server и AI Worker на Linux. Они собираются из одного Docker-образа и запускаются разными командами. Nginx принимает HTTPS. PostgreSQL, RabbitMQ, Ollama и S3 остаются отдельными зависимостями. Настройка frontend приведена в [общей инструкции](../../DEPLOYMENT.md).

## 1. Подготовьте релиз

Понадобятся Linux с Docker Engine, рабочий Nginx с TLS, PostgreSQL, RabbitMQ, Ollama и приватный S3 bucket. В схеме с `--network host` контейнеры разделяют сеть с Linux-хостом. Укажите привязки Main и Worker к loopback, а внешний доступ организуйте через Nginx. [Сеть Docker host](https://docs.docker.com/engine/network/drivers/host/).

Перед выкладкой проверьте:

- У какой версии API и Worker совместимый формат задач, где находится прежний образ и как его запустить.
- Какие адреса реально используются для базы, RabbitMQ, Ollama и S3. Для изолированного прогона используйте отдельную БД, отдельный vhost RabbitMQ и отдельный набор объектов.
- Какие порты заняты текущими процессами. Если запускаете второй контур на том же хосте, задайте раздельные `MAIN_SERVER_PORT` и `AI_WORKER_PORT`, отдельные имена контейнеров, каталоги и upstream Nginx.
- Есть ли резервная копия БД и приватных файлов. Снимок PostgreSQL создавайте в закрытом каталоге, проверьте его через `pg_restore --list` и запишите SHA-256. Проверку восстановления проводите в отдельной БД.
- Не ожидает ли применения историческая миграция `20261202173230_change_name_for_task_table` на рабочей БД с данными. Она содержит `DROP TABLE`. Применение к существующей базе требует сверки журнала Prisma и SQL на копии. [История миграций](IMPLEMENTATION_PLAN.md).

## 2. Соберите образ

Команды ниже выполняются из корня репозитория в shell Linux. `backend` используется как контекст сборки.

```sh
RELEASE="$(git rev-parse --short HEAD)"
IMAGE="vitality-backend:${RELEASE}"
docker build -f backend/deploy/Selectel.Dockerfile -t "$IMAGE" backend
docker run --rm "$IMAGE" soffice --version
```

[Dockerfile](../deploy/Selectel.Dockerfile) собирает оба приложения и устанавливает LibreOffice Writer и шрифты. Правила [dockerignore](../deploy/Selectel.Dockerfile.dockerignore) исключают локальные env, временный архив, node_modules и результаты сборки из контекста.

## 3. Сохраните окружение и подготовьте место для файлов

Создайте два серверных файла, например `/etc/vitality/backend-common.env` и `/etc/vitality/backend-main.env`, с ограниченным доступом. Общий файл содержит базу, брокер, Better Auth, настройки внешних провайдеров, S3, модель и порты. Main-файл позволяет отдельно управлять режимом async. Для первичной проверки можно задать `DOCUMENT_RENDER_ASYNC=false` в Main-файле. Рабочие значения смотрите в [описании окружения](../README.md#локальный-запуск), [примере S3 и рендера](../.env.example) и [схеме](../libs/common/src/config/env.schema.ts).

В общем файле определите `MAIN_BIND_HOST=127.0.0.1`, `WORKER_BIND_HOST=127.0.0.1` и `DOCUMENT_STORAGE_DIR=/var/lib/vitality/documents`. Для Ollama на том же хосте установите `DOCUMENT_OLLAMA_URL=http://127.0.0.1:11434`. Убедитесь, что оба контейнера видят один и тот же каталог для загруженных документов. Создайте его на хосте и выдайте запись UID пользователя `node` из образа. Узнать UID можно командой `docker run --rm "$IMAGE" id -u`.

```sh
COMMON_ENV=/etc/vitality/backend-common.env
MAIN_ENV=/etc/vitality/backend-main.env
DOCS=/srv/vitality/documents
```

У `BETTER_AUTH_URL` и настроек OAuth должен быть согласованный публичный HTTPS-домен. В текущем репозитории дополнительный список trusted origins задан в коде. Перед выходом на внешние домены согласуйте фактическую конфигурацию сборки и проверьте вход через HTTPS-прокси. [Настройки Better Auth](https://better-auth.com/docs/reference/options).

## 4. Проверьте Prisma и примените миграции

Миграции выполняются один раз отдельным контейнером после проверки копии. Контейнер использует то же окружение базы, что и приложенческие процессы.

```sh
docker run --rm --network host --env-file "$COMMON_ENV" "$IMAGE" \
  npx prisma migrate status --config prisma7.config.ts

docker run --rm --network host --env-file "$COMMON_ENV" "$IMAGE" \
  npx prisma migrate deploy --config prisma7.config.ts

docker run --rm --network host --env-file "$COMMON_ENV" "$IMAGE" \
  npx prisma migrate status --config prisma7.config.ts
```

Сверьте список ожидаемых миграций. Ошибка подключения, изменённый checksum уже применённой миграции или ожидающий удаления таблицы SQL требуют проверки до запуска рабочих контейнеров.

## 5. Запустите Worker и Main

Используйте команды как шаблон для нового окружения. При обновлении существующего окружения сначала согласуйте переключение текущего процесса и порты. Если два Worker читают одну очередь, проверьте совместимость потребителей с заданиями новой версии.

```sh
docker run -d --name "vitality-worker-${RELEASE}" --restart unless-stopped \
  --network host --env-file "$COMMON_ENV" \
  --mount "type=bind,source=$DOCS,target=/var/lib/vitality/documents" \
  "$IMAGE" node dist/apps/ai-analysis-worker/main.js

curl --fail-with-body http://127.0.0.1:5001/api/ready/render

docker run -d --name "vitality-main-${RELEASE}" --restart unless-stopped \
  --network host --env-file "$COMMON_ENV" --env-file "$MAIN_ENV" \
  --mount "type=bind,source=$DOCS,target=/var/lib/vitality/documents" \
  "$IMAGE" node dist/apps/main-server/main.js

curl -i http://127.0.0.1:5000/api/auth/get-session
```

Если настроены другие порты, используйте их в запросах. Readiness проверяет consumer и LibreOffice. Дополнительно выполните генерацию по утверждённому тестовому шаблону и проверьте скачивание обоих форматов из приватного хранилища.

После успешной проверки Worker можно включить `DOCUMENT_RENDER_ASYNC=true` в окружении Main и пересоздать этот контейнер с тем же образом. Убедитесь, что старые потребители на рабочей очереди поддерживают рендер.

## 6. Переключите Nginx и выполните проверку

В HTTPS-конфигурации Nginx направьте запросы под `/api/` на локальный порт Main, сохраняя исходный путь и необходимые прокси-заголовки. Проверьте заголовок хоста и протокола, размер тела и таймауты по контракту загрузок. Порт Worker, БД, брокера, management-панели и Ollama должны использоваться внутри контура. Проверку конфигурации выполните через `sudo nginx -t`; переключение — по процедуре владельца VPS.

1. Проверьте `/api/auth/get-session` сначала без сессии, затем через вход с браузера.
2. Проверьте `/api/document-templates` и создание тестового черновика под сотрудником с подходящими правами.
3. Откройте скачивание PDF и DOCX. После отзыва права файл должен стать недоступен.
4. Если релиз включает профильный анализ, историю решений и общий чат, проведите по одному сценарию на отдельном сотруднике с доступом к архиву.
5. Сверьте журналы процессов и Nginx. Для диагностики контейнеров используйте `docker logs --tail 100 "vitality-main-${RELEASE}"` и аналогичную команду для Worker.

Кандидатов загружайте через API с правом `template.edit` в нужной области. Сохраните отчёт происхождения и сверку SHA-256. Утверждение остаётся отдельным действием сотрудника. [Работа с архивной библиотекой](ARCHIVE_TEMPLATE_LIBRARY.md).

## 7. Откат

Сначала прекратите отправку новых асинхронных задач. Оставьте совместимый Worker для уже принятых задач. Верните предыдущий образ Main и upstream Nginx, затем проверьте сессии, чтение документа и уже созданные результаты.

Записи и новые результаты в БД требуют отдельного решения при смене схемы. Сравните их с изолированной копией из резервного архива перед любыми операциями на рабочем контуре. Сохраните теги образов, конфигурацию без секретов и результаты проверок выпуска.
