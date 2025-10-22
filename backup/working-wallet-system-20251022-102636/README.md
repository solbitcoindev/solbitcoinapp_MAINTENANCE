# Working Solana Wallet Connection System - Backup

**Дата создания:** 22 октября 2025, 10:26:36  
**Статус:** ✅ Рабочая система подключения кошелька (после отката)

## 📁 Структура файлов

### Основные компоненты
- `usePhantomWallet.ts` - Основной composable для работы с Phantom кошельком
- `SolanaWalletButton.vue` - UI компонент кнопки подключения кошелька
- `CallbackHandler.vue` - Компонент для обработки callback от Phantom
- `phantom.d.ts` - TypeScript типы для Phantom

### Роутинг
- `index.js` - Настройки роутера с маршрутом `/phantom-connect`

### Backup файлы
- `solana-backup/solana.js` - Старая реализация Solana сервиса
- `solana-backup/PhantomConnect.vue` - Старый компонент подключения

### Зависимости
- `package.json` - Список зависимостей
- `package-lock.json` - Точные версии зависимостей

## 🔧 Ключевые возможности

### Desktop подключение
- ✅ Подключение через Phantom extension
- ✅ Подписание сообщений для верификации
- ✅ Challenge-response механизм
- ✅ Автоматическая верификация с backend

### Mobile подключение
- ✅ Deep link подключение к Phantom app
- ✅ Обработка callback параметров
- ✅ Fallback signature для мобильных устройств
- ✅ Поддержка encrypted/unencrypted callback

### Backend интеграция
- ✅ API вызов `/api/solana-challenge/` для получения nonce
- ✅ API вызов `/api/add-solana-wallet/` для верификации
- ✅ API вызов `/api/delete-ton-wallet/` для отключения
- ✅ Обработка ошибок и retry логика

## 🚀 Использование

### Подключение кошелька
```typescript
import { usePhantomWallet } from '@/composables/usePhantomWallet'

const { connectPhantom, connected, publicKey, error } = usePhantomWallet()

// Подключение
await connectPhantom()
```

### Отключение кошелька
```typescript
const { disconnect } = usePhantomWallet()

// Отключение
await disconnect()
```

## 🔄 Workflow

### Desktop
1. Пользователь нажимает "Connect wallet"
2. Проверяется наличие Phantom extension
3. Вызывается `window.solana.connect()`
4. Получается nonce от backend
5. Подписывается challenge сообщение
6. Отправляется верификация на backend
7. Сохраняется состояние в localStorage

### Mobile
1. Пользователь нажимает "Connect wallet"
2. Генерируется deep link с encryption keypair
3. Открывается Phantom app
4. Пользователь подтверждает подключение
5. Phantom возвращает callback с данными
6. Обрабатывается callback в CallbackHandler
7. Генерируется fallback signature для мобильных
8. Отправляется верификация на backend
9. Сохраняется состояние в localStorage

## 🛠️ Технические детали

### Зависимости
- `@solana/web3.js` - Solana Web3 SDK
- `@solana/wallet-adapter-base` - Wallet adapter
- `bs58` - Base58 encoding
- `tweetnacl` - Криптография для encryption
- `axios` - HTTP клиент

### Ключевые функции
- `connectPhantom()` - Основная функция подключения
- `handleReturnFromPhantom()` - Обработка callback
- `verifySolanaWallet()` - Desktop верификация
- `verifySolanaWalletMobile()` - Mobile верификация
- `disconnect()` - Отключение кошелька

### Состояние
- `connected` - Статус подключения
- `publicKey` - Публичный ключ кошелька
- `error` - Ошибки подключения
- `loading` - Статус обработки

## 🔒 Безопасность

- ✅ Проверка подписи на backend
- ✅ Challenge-response механизм
- ✅ Fallback signature для мобильных
- ✅ Очистка sensitive данных при отключении
- ✅ Валидация callback параметров

## 📱 Mobile особенности

- ✅ Deep link интеграция с Phantom app
- ✅ Обработка encrypted callback данных
- ✅ Fallback для unencrypted callback
- ✅ Детерминированная подпись для мобильных
- ✅ Обработка различных callback сценариев

## 🐛 Известные проблемы

- Mobile подключение может требовать несколько попыток
- Fallback signature используется только для мобильных
- Некоторые старые версии Phantom могут не поддерживать encryption

## 📝 Логи

Система включает детальное логирование для отладки:
- Подключение/отключение кошелька
- Обработка callback
- Верификация с backend
- Ошибки и предупреждения

## 🔄 Восстановление

Для восстановления системы:
1. Скопировать файлы в соответствующие директории
2. Установить зависимости: `npm install`
3. Проверить настройки роутера
4. Протестировать подключение на desktop и mobile

---
**Примечание:** Этот бекап содержит рабочую систему подключения кошелька с поддержкой как desktop, так и mobile устройств. Система была восстановлена после отката к коммиту `be6bd1c384e4daf546bb01ebfa986338eb36a329`.
