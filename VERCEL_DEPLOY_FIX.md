# Решение проблемы с деплоем на Vercel

## Проблема
Vercel не подтягивает последний коммит при пуше на GitHub.

## Решения

### 1. Проверка настроек в Vercel Dashboard

1. Зайди в [Vercel Dashboard](https://vercel.com/dashboard)
2. Выбери проект
3. Перейди в **Settings → Git**
4. Проверь:
   - Правильный ли репозиторий подключен
   - Правильная ли ветка указана (обычно `main`)
   - Включен ли **Automatic deployments from Git**

### 2. Переподключение проекта

Если настройки правильные, но деплой не работает:

1. В Vercel Dashboard: **Settings → Git**
2. Нажми **Disconnect** для текущего репозитория
3. Нажми **Connect Git Repository** и подключи заново
4. Убедись, что выбрана правильная ветка `main`

### 3. Проверка webhook'ов в GitHub

1. Зайди в репозиторий на GitHub
2. **Settings → Webhooks**
3. Проверь, есть ли webhook от Vercel
4. Если есть - проверь последние доставки (Recent Deliveries)
5. Если webhook'а нет или он не работает - переподключи проект в Vercel

### 4. Ручной деплой через Vercel CLI

Установи Vercel CLI (если еще не установлен):
```bash
npm i -g vercel
```

Войди в аккаунт:
```bash
vercel login
```

Деплой:
```bash
# Production деплой
npm run deploy

# Preview деплой
npm run deploy:preview
```

### 5. Принудительный деплой через Vercel Dashboard

1. Зайди в проект в Vercel Dashboard
2. Вкладка **Deployments**
3. Нажми **Redeploy** на последнем деплое
4. Или создай новый деплой через **Create Deployment**

### 6. Проверка прав доступа

Убедись, что Vercel имеет доступ к репозиторию:
1. GitHub → **Settings → Applications → Authorized OAuth Apps**
2. Найди Vercel и проверь права доступа
3. Если нужно - отзови и авторизуй заново

## Быстрое решение

Если нужно срочно задеплоить:
```bash
npm run deploy
```

Это задеплоит текущий коммит напрямую через Vercel CLI, минуя GitHub webhook'и.

