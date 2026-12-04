# Демонстрация анализа документов

Все команды выполняются из каталога `backend`. Нужны Node.js 22.13+,
настроенный `.env` проекта и запущенный Ollama с локальной моделью, которая
поддерживает структурированный JSON и контекст до 32 768 токенов. Укажите имя модели
из `ollama list` в `DOCUMENT_OLLAMA_MODEL`. При необходимости задайте
`DOCUMENT_OLLAMA_URL` (по умолчанию `http://localhost:11434`).
Оба приложения должны видеть одну директорию `DOCUMENT_STORAGE_DIR`.
Локальный путь по умолчанию — `tmp/documents` относительно рабочей директории.
Для раздельных контейнеров используйте общий том.

```powershell
npm ci
docker compose up -d postgres rabbitmq
ollama pull qwen2.5:1.5b
npx prisma generate --config prisma7.config.ts
npm run build main-server
npm run build ai-analysis-worker
```

Используйте подготовленную изолированную БД по [плану локальной приёмки](../../../docs/IMPLEMENTATION_PLAN.md).
Историческая миграция переименования AnalysisTask удаляет таблицу и требует
отдельного плана для БД с данными. Main Server и Worker могут объявить
базовую топологию RabbitMQ при запуске. Ниже указана локальная модель.

```powershell
# Терминал 1
node dist/apps/main-server/main.js

# Терминал 2
$env:DOCUMENT_OLLAMA_MODEL = 'qwen2.5:1.5b'
node dist/apps/ai-analysis-worker/main.js
```

Войдите через Better Auth и используйте cookie этой сессии. Пример для
существующего аккаунта с email и паролем, без дополнительного шага 2FA.
Подставьте адрес Main Server из своей конфигурации.

```powershell
$base = 'http://localhost:5000/api'
$credentials = Get-Credential -Message 'Email and password for the local demo'
$login = @{
  email = $credentials.UserName
  password = $credentials.GetNetworkCredential().Password
} | ConvertTo-Json
Invoke-RestMethod -Method Post "$base/auth/sign-in/email" -ContentType 'application/json' `
  -Body $login -SessionVariable demoSession | Out-Null
Remove-Variable login,credentials
```

Для загрузки через `Invoke-RestMethod -Form` нужен PowerShell 7.

```powershell
$url = "$base/ai-tasks/documents"
$task = Invoke-RestMethod -Method Post $url -WebSession $demoSession -Form @{
  document = Get-Item test/fixtures/documents/invoice.pdf
  context = 'Check the amount and payment deadline'
}
$task
Invoke-RestMethod "$url/$($task.taskId)" -WebSession $demoSession
Invoke-RestMethod "$url/$($task.taskId)/result" -WebSession $demoSession |
  ConvertTo-Json -Depth 10
```

Повторите GET до `COMPLETED` или `FAILED`. У незавершённой задачи
`result` равен `null`. Повторите загрузку с `maintenance.docx` и
`delivery.txt`. В PDF указан счёт INV-204 на USD 840, в DOCX — окно
проверки лифта с 09:00 до 12:00, в TXT — поставка с повреждённой упаковкой.
Сопоставьте факты и цитаты результата с соответствующим файлом.

По `taskId` в логах видны события публикации, claim, извлечения, запроса к
модели, проверки ответа и сохранения. RabbitMQ передаёт только `taskId`.
В PostgreSQL успешная задача хранится в статусе `SUCCESS`.

Ограничения демонстрации: PDF с текстовым слоем, DOCX (основная часть
документа с абзацами и ячейками таблиц) и UTF-8 TXT, файл до 10 МиБ,
PDF до 100 страниц, текст до 24 000 байт. OCR и разбиение длинных документов
на части отсутствуют. Исходные файлы сохраняются в общей директории.
Политику хранения и удаления файлов следует настроить на стороне развёртывания.
