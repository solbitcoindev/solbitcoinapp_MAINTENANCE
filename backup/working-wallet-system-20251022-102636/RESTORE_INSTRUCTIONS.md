# Инструкции по восстановлению рабочей системы подключения кошелька

## 📋 Предварительные требования

### Системные требования
- **Node.js** >= 18.0.0
- **npm** >= 8.0.0
- **Vue.js** >= 3.4.0
- **TypeScript** >= 5.0.0

### Зависимости
- `@solana/web3.js` >= 1.87.0
- `bs58` >= 5.0.0
- `tweetnacl` >= 1.0.3
- `axios` >= 1.0.0

## 🚀 Быстрое восстановление

### 1. Копирование файлов
```bash
# Скопировать основные файлы
cp usePhantomWallet.ts src/composables/
cp SolanaWalletButton.vue src/components/
cp CallbackHandler.vue src/components/
cp phantom.d.ts src/types/

# Скопировать настройки роутера
cp index.js src/router/

# Скопировать backup файлы
cp -r solana-backup/ src/services/
cp -r solana-backup/ src/components/
```

### 2. Установка зависимостей
```bash
# Установить основные зависимости
npm install @solana/web3.js bs58 tweetnacl axios

# Установить dev зависимости
npm install -D typescript @types/node
```

### 3. Настройка роутера
```javascript
// src/router/index.js
import { createRouter, createWebHistory } from 'vue-router'
import CallbackHandler from '@/components/CallbackHandler.vue'

const routes = [
  {
    path: '/phantom-connect',
    name: 'PhantomCallback',
    component: CallbackHandler,
    meta: { 
      requiresAuth: false,
      hideInNav: true
    }
  },
  // ... другие маршруты
]
```

## 🔧 Детальная настройка

### 1. Настройка TypeScript
```json
// tsconfig.json
{
  "compilerOptions": {
    "target": "ES2020",
    "useDefineForClassFields": true,
    "module": "ESNext",
    "lib": ["ES2020", "DOM", "DOM.Iterable"],
    "skipLibCheck": true,
    "moduleResolution": "bundler",
    "allowImportingTsExtensions": true,
    "resolveJsonModule": true,
    "isolatedModules": true,
    "noEmit": true,
    "jsx": "preserve",
    "strict": true,
    "noUnusedLocals": true,
    "noUnusedParameters": true,
    "noFallthroughCasesInSwitch": true
  },
  "include": ["src/**/*.ts", "src/**/*.d.ts", "src/**/*.tsx", "src/**/*.vue"],
  "references": [{ "path": "./tsconfig.node.json" }]
}
```

### 2. Настройка Vite
```javascript
// vite.config.js
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import path from 'path'

export default defineConfig({
  plugins: [vue()],
  define: {
    global: 'globalThis',
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
    },
  },
  server: {
    host: true,
    port: 5173
  }
})
```

### 3. Настройка окружения
```bash
# .env
VITE_API_BASE_URL=https://your-api-url.com
VITE_PHANTOM_DEEP_LINK=https://phantom.app/ul/v1/connect
```

## 🧪 Тестирование восстановления

### 1. Проверка зависимостей
```bash
# Проверить установленные пакеты
npm list @solana/web3.js bs58 tweetnacl axios

# Проверить версии
npm list --depth=0
```

### 2. Проверка TypeScript
```bash
# Проверить типы
npx tsc --noEmit

# Проверить линтер
npm run lint
```

### 3. Проверка сборки
```bash
# Собрать проект
npm run build

# Проверить dev сервер
npm run dev
```

## 🔍 Проверка работоспособности

### 1. Desktop тестирование
1. Открыть приложение в браузере
2. Установить Phantom extension
3. Нажать "Connect wallet"
4. Подтвердить подключение в Phantom
5. Проверить, что кошелек подключен

### 2. Mobile тестирование
1. Открыть приложение на мобильном устройстве
2. Нажать "Connect wallet"
3. Подтвердить в Phantom app
4. Проверить обработку callback
5. Проверить fallback signature

### 3. Проверка API
1. Проверить подключение к `/api/solana-challenge/`
2. Проверить подключение к `/api/add-solana-wallet/`
3. Проверить подключение к `/api/delete-ton-wallet/`

## 🐛 Устранение проблем

### Проблема: TypeScript ошибки
```bash
# Решение: Переустановить типы
npm install -D @types/node @types/tweetnacl
```

### Проблема: Модули не найдены
```bash
# Решение: Очистить кэш и переустановить
rm -rf node_modules package-lock.json
npm install
```

### Проблема: Phantom не подключается
```javascript
// Решение: Проверить доступность window.solana
if (typeof window !== 'undefined' && window.solana) {
  console.log('Phantom доступен')
} else {
  console.log('Phantom недоступен')
}
```

### Проблема: Mobile callback не работает
```javascript
// Решение: Проверить URL параметры
const urlParams = new URLSearchParams(window.location.search)
console.log('URL параметры:', Object.fromEntries(urlParams.entries()))
```

### Проблема: Pending connection
```javascript
// Решение: Очистить pending флаг
localStorage.removeItem('phantom_connect_pending')
localStorage.removeItem('phantom_connect_meta')
```

## 📝 Конфигурация для продакшена

### 1. Настройка CORS
```javascript
// server.js
app.use(cors({
  origin: ['https://your-domain.com'],
  credentials: true
}))
```

### 2. Настройка HTTPS
```javascript
// vite.config.js
export default defineConfig({
  server: {
    https: true,
    host: '0.0.0.0',
    port: 443
  }
})
```

### 3. Настройка CDN
```javascript
// vite.config.js
export default defineConfig({
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          'solana': ['@solana/web3.js'],
          'crypto': ['bs58', 'tweetnacl']
        }
      }
    }
  }
})
```

## 🔄 Обновление системы

### 1. Обновление зависимостей
```bash
# Проверить устаревшие пакеты
npm outdated

# Обновить пакеты
npm update

# Обновить до последних версий
npm install @solana/web3.js@latest bs58@latest tweetnacl@latest
```

### 2. Обновление кода
```bash
# Создать backup текущей версии
cp -r src/ backup/current-version/

# Применить обновления
# ... копировать новые файлы
```

### 3. Тестирование обновлений
```bash
# Запустить тесты
npm run test

# Проверить сборку
npm run build

# Проверить dev сервер
npm run dev
```

## 📚 Дополнительные ресурсы

### Документация
- [Vue.js](https://vuejs.org/)
- [Solana Web3.js](https://solana-labs.github.io/solana-web3.js/)
- [Phantom Wallet](https://docs.phantom.app/)
- [TypeScript](https://www.typescriptlang.org/)

### Полезные ссылки
- [Solana Documentation](https://docs.solana.com/)
- [Vue Router](https://router.vuejs.org/)
- [Vite](https://vitejs.dev/)
- [Axios](https://axios-http.com/)

### Поддержка
- [GitHub Issues](https://github.com/your-repo/issues)
- [Discord](https://discord.gg/your-discord)
- [Telegram](https://t.me/your-telegram)

---
**Примечание:** Эти инструкции помогут восстановить рабочую систему подключения кошелька. При возникновении проблем обращайтесь к документации или создавайте issue в репозитории.
