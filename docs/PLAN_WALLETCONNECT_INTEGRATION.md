# План интеграции WalletConnect для Solana

## Цель
Добавить альтернативный метод подключения кошелька через WalletConnect (Reown AppKit), не затрагивая существующий функционал Phantom.

## Текущая архитектура

### Компоненты
- `SolanaWalletButton.vue` - главная кнопка подключения кошелька
- `WalletSelectionModal.vue` - модальное окно выбора кошелька (сейчас только Phantom)
- `usePhantomWallet.ts` - composable для работы с Phantom
- `app.js` (Pinia store) - хранит состояние кошелька (`solanaWallet`)

### Backend API
- `GET /solana-challenge/` - получение nonce для верификации
- `POST /add-solana-wallet/` - верификация кошелька с подписью
- `POST /delete-ton-wallet/` - отключение кошелька

### Процесс подключения Phantom
1. Пользователь нажимает "Connect wallet"
2. Открывается модальное окно выбора кошелька
3. Выбирается Phantom
4. Выполняется подключение через `window.solana` (desktop) или deep link (mobile)
5. Получение nonce с backend
6. Подпись challenge сообщения
7. Верификация через backend API
8. Сохранение состояния в Pinia store

---

## План реализации

### Этап 1: Установка зависимостей

**Файл:** `package.json`

```json
{
  "dependencies": {
    "@reown/appkit": "^latest",
    "@reown/appkit-adapter-solana": "^latest",
    "@solana/web3.js": "^1.98.4" // уже установлен
  }
}
```

**Команда:**
```bash
npm install @reown/appkit @reown/appkit-adapter-solana
```

---

### Этап 2: Создание composable для WalletConnect

**Файл:** `src/composables/useWalletConnect.ts`

**Функционал:**
- Инициализация Reown AppKit с Solana адаптером
- Подключение кошелька через WalletConnect
- Получение publicKey
- Подпись сообщений для верификации
- Отключение кошелька
- Интеграция с существующей системой верификации backend

**Ключевые методы:**
- `connectWalletConnect()` - подключение через WalletConnect
- `signMessage(message: Uint8Array)` - подпись сообщения
- `disconnect()` - отключение
- `verifyWithBackend()` - верификация через backend API (использует те же endpoints, что и Phantom)

**Важно:**
- Использовать те же backend endpoints, что и Phantom
- Сохранять состояние в `app.solanaWallet` (Pinia store)
- Добавить флаг `walletType: 'phantom' | 'walletconnect'` в состояние

---

### Этап 3: Обновление Pinia store

**Файл:** `src/stores/app.js`

**Изменения:**
```javascript
solanaWallet: {
  publicKey: null,
  isConnected: false,
  walletType: null, // 'phantom' | 'walletconnect' | null
}
```

**Методы:**
- `setSolanaWallet(walletInfo)` - обновить для поддержки `walletType`
- `clearSolanaWallet()` - очистить состояние

---

### Этап 4: Обновление модального окна выбора кошелька

**Файл:** `src/components/WalletSelectionModal.vue`

**Изменения:**
1. Добавить WalletConnect в список кошельков:
```javascript
const wallets = computed(() => [
  {
    name: 'Phantom',
    description: t('modals.wallet_selection.connect_via_phantom'),
    icon: phantomIcon,
    type: 'phantom'
  },
  {
    name: 'WalletConnect',
    description: t('modals.wallet_selection.connect_via_walletconnect'),
    icon: walletConnectIcon,
    type: 'walletconnect'
  }
])
```

2. Добавить иконку WalletConnect в assets или использовать URL

---

### Этап 5: Обновление SolanaWalletButton

**Файл:** `src/components/SolanaWalletButton.vue`

**Изменения:**
1. Импортировать `useWalletConnect` composable
2. Обновить `handleWalletSelected`:
```javascript
const handleWalletSelected = async (wallet) => {
  if (wallet.type === 'phantom') {
    await connectPhantomWallet()
  } else if (wallet.type === 'walletconnect') {
    await connectWalletConnectWallet()
  }
}
```

3. Создать функцию `connectWalletConnectWallet()` аналогично `connectPhantomWallet()`

**Важно:**
- НЕ изменять логику Phantom
- Использовать те же уведомления и обработку ошибок
- Сохранять совместимость с существующим кодом

---

### Этап 6: Конфигурация Reown AppKit

**Файл:** `src/config/walletconnect.js` (новый)

**Содержимое:**
```javascript
export const walletConnectConfig = {
  projectId: process.env.VITE_WALLETCONNECT_PROJECT_ID || 'YOUR_PROJECT_ID',
  metadata: {
    name: 'SolBitcoin',
    description: 'SolBitcoin Mining Game',
    url: window.location.origin,
    icons: [`${window.location.origin}/favicon.png`]
  }
}
```

**Важно:**
- Получить projectId из [Reown Dashboard](https://cloud.reown.com/)
- Добавить в `.env` файл: `VITE_WALLETCONNECT_PROJECT_ID=your_project_id`

---

### Этап 7: Инициализация AppKit в main.js

**Файл:** `src/main.js`

**Изменения:**
1. Импортировать AppKit и Solana адаптер
2. Инициализировать AppKit с конфигурацией
3. Предоставить через provide/inject или глобально

**Важно:**
- Инициализировать только один раз при старте приложения
- Использовать правильный Solana network (mainnet/devnet)

---

### Этап 8: Обновление локализации

**Файл:** `src/locales/ru.json`, `src/locales/en.json`, `src/locales/uk.json`

**Добавить:**
```json
{
  "modals": {
    "wallet_selection": {
      "title": "Выберите кошелек",
      "description": "Выберите способ подключения кошелька",
      "connect_via_phantom": "Подключиться через Phantom",
      "connect_via_walletconnect": "Подключиться через WalletConnect",
      "footer_text": "Подключив кошелек, вы сможете..."
    }
  }
}
```

---

### Этап 9: Обработка транзакций

**Важно:** WalletConnect использует другие методы для подписи транзакций:
- `solana_signTransaction` - подпись одной транзакции
- `solana_signAllTransactions` - подпись нескольких транзакций
- `solana_signAndSendTransaction` - подпись и отправка транзакции

**Файл:** `src/utils/solanaContracts.js` или где обрабатываются транзакции

**Изменения:**
- Проверять `walletType` перед подписанием
- Использовать соответствующий метод в зависимости от типа кошелька
- Для WalletConnect использовать JSON-RPC методы через AppKit

---

### Этап 10: Тестирование

**Сценарии тестирования:**

1. **Подключение через WalletConnect:**
   - Открыть модальное окно выбора кошелька
   - Выбрать WalletConnect
   - Подключить кошелек через QR-код или deep link
   - Проверить верификацию через backend
   - Проверить сохранение состояния

2. **Переключение между кошельками:**
   - Подключить Phantom
   - Отключить
   - Подключить WalletConnect
   - Проверить корректность переключения

3. **Совместимость с существующим функционалом:**
   - Проверить, что Phantom работает как раньше
   - Проверить транзакции с Phantom
   - Проверить транзакции с WalletConnect

4. **Мобильные устройства:**
   - Проверить подключение через WalletConnect на мобильных
   - Проверить deep links

---

## Структура файлов после интеграции

```
src/
├── composables/
│   ├── usePhantomWallet.ts (БЕЗ ИЗМЕНЕНИЙ)
│   └── useWalletConnect.ts (НОВЫЙ)
├── components/
│   ├── SolanaWalletButton.vue (ОБНОВЛЕН)
│   └── WalletSelectionModal.vue (ОБНОВЛЕН)
├── stores/
│   └── app.js (ОБНОВЛЕН - добавлен walletType)
├── config/
│   └── walletconnect.js (НОВЫЙ)
├── main.js (ОБНОВЛЕН - инициализация AppKit)
└── locales/
    ├── ru.json (ОБНОВЛЕН)
    ├── en.json (ОБНОВЛЕН)
    └── uk.json (ОБНОВЛЕН)
```

---

## Критические моменты

### 1. Не ломать Phantom
- ✅ НЕ изменять `usePhantomWallet.ts`
- ✅ НЕ изменять логику подключения Phantom
- ✅ Использовать условную логику для выбора метода подключения

### 2. Единая система верификации
- ✅ Использовать те же backend endpoints
- ✅ Использовать тот же формат challenge/nonce
- ✅ Использовать тот же формат подписи

### 3. Состояние кошелька
- ✅ Хранить `walletType` для различения методов подключения
- ✅ Использовать единый интерфейс в Pinia store
- ✅ Синхронизировать с backend (user.ton_wallet)

### 4. Обработка транзакций
- ⚠️ WalletConnect использует JSON-RPC методы, а не прямые вызовы
- ⚠️ Нужно адаптировать код подписания транзакций
- ⚠️ Проверять `walletType` перед подписанием

---

## Порядок выполнения

1. ✅ Установить зависимости
2. ✅ Создать конфигурацию WalletConnect
3. ✅ Создать composable `useWalletConnect`
4. ✅ Обновить Pinia store (добавить `walletType`)
5. ✅ Обновить `WalletSelectionModal` (добавить WalletConnect)
6. ✅ Обновить `SolanaWalletButton` (обработка выбора)
7. ✅ Инициализировать AppKit в `main.js`
8. ✅ Обновить локализацию
9. ✅ Адаптировать код подписания транзакций
10. ✅ Тестирование

---

## Дополнительные ресурсы

- [Reown AppKit Vue Documentation](https://docs.reown.com/appkit/vue/core/installation)
- [WalletConnect Solana JSON-RPC Methods](https://docs.walletconnect.network/wallet-sdk/chain-support/solana)
- [Reown Dashboard](https://cloud.reown.com/) - для получения projectId

---

## Примечания

- WalletConnect требует projectId из Reown Dashboard
- WalletConnect работает через QR-код на desktop и deep links на mobile
- WalletConnect поддерживает множество кошельков (Phantom, Solflare, Backpack и др.)
- Нужно будет обновить код подписания транзакций для поддержки WalletConnect JSON-RPC методов

