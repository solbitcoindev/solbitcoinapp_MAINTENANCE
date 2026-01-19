# Определение типа браузера и уведомление о крипто-браузере

## Обзор

Реализована система определения типа браузера на мобильных устройствах и уведомление пользователей о необходимости использования крипто-браузера (например, Phantom) для безопасных транзакций.

## Возможность идентификации браузеров

### ✅ Реализовано

Система может различать:

1. **Обычный мобильный браузер** (Chrome, Safari, Firefox и т.д.)
   - Не имеет `window.phantom?.solana?.isPhantom` или `window.solana?.isPhantom`
   - Не имеет специфичных признаков крипто-браузеров в User-Agent

2. **Крипто-браузер** (Phantom Mobile, Trust Wallet, Coinbase Wallet, MetaMask Mobile)
   - Phantom Mobile: имеет `window.phantom?.solana?.isPhantom` или `window.solana?.isPhantom`
   - Trust Wallet: User-Agent содержит "trust"
   - Coinbase Wallet: User-Agent содержит "coinbase"
   - MetaMask Mobile: User-Agent содержит "metamask"

3. **Десктоп** (не затрагивается системой)
   - Определяется по отсутствию мобильных признаков
   - Имеет Phantom Extension (если установлен)

### ⚠️ Ограничения

- Определение основано на User-Agent и доступных API браузера
- Некоторые крипто-браузеры могут маскировать свой User-Agent
- Phantom Mobile Browser может быть определен только если доступен `window.phantom` или `window.solana`

## Компоненты системы

### 1. Утилита определения браузера (`src/utils/browserDetector.js`)

#### Функции:

- `isMobileDevice()` - проверяет, является ли устройство мобильным
- `isDesktopDevice()` - проверяет, является ли устройство десктопом
- `isCryptoBrowser()` - проверяет, является ли браузер крипто-браузером
- `isRegularMobileBrowser()` - проверяет, является ли браузер обычным мобильным браузером
- `shouldShowCryptoBrowserNotification(forceShow)` - проверяет, нужно ли показывать уведомление
  - `forceShow = true` - всегда показывать (используется при попытке покупки/пополнения)
  - `forceShow = false` - показывать только если пользователь не закрыл уведомление ранее
- `dismissCryptoBrowserNotification()` - сохраняет флаг о закрытии уведомления
- `resetCryptoBrowserNotification()` - сбрасывает флаг (для тестирования)

#### Логика работы:

1. На десктопе уведомление **никогда не показывается**
2. В крипто-браузере уведомление **никогда не показывается**
3. В обычном мобильном браузере:
   - При `forceShow = true` - **всегда показывается** (при попытке покупки/пополнения)
   - При `forceShow = false` - показывается только если пользователь не закрыл уведомление ранее

### 2. Компонент модалки (`src/components/CryptoBrowserModal.vue`)

Модальное окно с двумя кнопками:

- **"Перейти в кошелек"** (`open_wallet_btn`) - открывает страницу загрузки Phantom в новой вкладке
- **"Закрыть"** (`close_btn`) - закрывает модалку и сохраняет флаг, чтобы больше не показывать

#### Стилизация:

- Использует стиль предупреждения (желтая рамка)
- Адаптивный дизайн для мобильных устройств
- Соответствует общему стилю приложения

### 3. Интеграция в компоненты

#### MarketView (`backup/MarketView.vue`)

Модалка показывается при попытке покупки активов (кнопки "Trade"):

```javascript
const handleTradeClick = () => {
  // forceShow = true - всегда показываем при попытке покупки
  if (shouldShowCryptoBrowserNotification(true)) {
    showCryptoBrowserModal.value = true
    return
  }
  // Если все ок, показываем обычную модалку
  showTradeModal.value = true
}
```

#### WalletView (`src/views/WalletView.vue`)

Модалка показывается при попытке пополнения:

- При клике на кнопку "Top Up" (`topup()`)
- При клике на кнопку "Buy SOL" (`topupWithSOL()`)
- При попытке пополнения через SPL токены (`topupWithSPL()`)

```javascript
async function topup() {
  // forceShow = true - всегда показываем при попытке пополнения
  if (shouldShowCryptoBrowserNotification(true)) {
    showCryptoBrowserModal.value = true
    return
  }
  // Продолжаем пополнение
  await topupWithSPL()
}
```

## Локализация

Добавлены переводы в три языка:

### Английский (`src/locales/en.json`):
```json
"crypto_browser_modal": {
  "title": "Use Crypto Browser",
  "body": "For the best experience and secure transactions, we recommend using a crypto browser like Phantom. Please switch to Phantom browser to continue.",
  "open_wallet_btn": "Go to Wallet",
  "close_btn": "Close"
}
```

### Русский (`src/locales/ru.json`):
```json
"crypto_browser_modal": {
  "title": "Используйте крипто-браузер",
  "body": "Для лучшего опыта и безопасных транзакций мы рекомендуем использовать крипто-браузер, такой как Phantom. Пожалуйста, переключитесь на браузер Phantom для продолжения.",
  "open_wallet_btn": "Перейти в кошелек",
  "close_btn": "Закрыть"
}
```

### Украинский (`src/locales/uk.json`):
```json
"crypto_browser_modal": {
  "title": "Використовуйте крипто-браузер",
  "body": "Для кращого досвіду та безпечних транзакцій ми рекомендуємо використовувати крипто-браузер, такий як Phantom. Будь ласка, перейдіть до браузера Phantom для продовження.",
  "open_wallet_btn": "Перейти до гаманця",
  "close_btn": "Закрити"
}
```

## Поведение уведомления

### При первом посещении (обычный мобильный браузер):

1. Пользователь открывает сайт в обычном мобильном браузере
2. Уведомление **не показывается** автоматически
3. При попытке покупки/пополнения уведомление **всегда показывается** (даже если было закрыто ранее)

### После закрытия уведомления:

1. Флаг сохраняется в `localStorage` как `crypto_browser_notification_dismissed = 'true'`
2. При обычном просмотре сайта уведомление больше не показывается
3. При попытке покупки/пополнения уведомление **все равно показывается** (игнорируется флаг)

### В крипто-браузере:

- Уведомление **никогда не показывается**
- Пользователь может свободно использовать все функции

### На десктопе:

- Уведомление **никогда не показывается**
- PC версия не затрагивается системой

## Тестирование

### Сброс флага уведомления:

```javascript
import { resetCryptoBrowserNotification } from '@/utils/browserDetector'

// Сбросить флаг (для тестирования)
resetCryptoBrowserNotification()
```

### Проверка состояния:

```javascript
import { shouldShowCryptoBrowserNotification } from '@/utils/browserDetector'

// Проверить, нужно ли показывать уведомление
const shouldShow = shouldShowCryptoBrowserNotification(false) // без принудительного показа
const shouldShowForce = shouldShowCryptoBrowserNotification(true) // с принудительным показом
```

## Технические детали

### Хранение флага

- **Ключ**: `crypto_browser_notification_dismissed`
- **Значение**: `'true'` (строка)
- **Хранилище**: `localStorage`
- **Срок действия**: бессрочно (до очистки localStorage)

### Определение типа браузера

1. **Мобильное устройство**:
   - User-Agent содержит мобильные ключевые слова
   - ИЛИ размер экрана <= 768px
   - ИЛИ размер viewport <= 768px

2. **Крипто-браузер**:
   - `window.phantom?.solana?.isPhantom === true`
   - ИЛИ `window.solana?.isPhantom === true`
   - ИЛИ User-Agent содержит "trust", "coinbase", "metamask"

3. **Обычный мобильный браузер**:
   - Мобильное устройство И НЕ крипто-браузер

## Будущие улучшения

1. Поддержка других крипто-браузеров (Solflare, Backpack и т.д.)
2. Аналитика показов уведомлений
3. A/B тестирование текстов уведомлений
4. Возможность настройки списка поддерживаемых браузеров через админку

## Важные замечания

⚠️ **Важно**: При попытке покупки/пополнения уведомление показывается **всегда**, даже если пользователь закрыл его ранее. Это сделано для безопасности транзакций.

✅ **PC версия не затрагивается**: Система работает только на мобильных устройствах.

🔒 **Безопасность**: Уведомление не блокирует функциональность, но рекомендует использовать более безопасный браузер для транзакций.
