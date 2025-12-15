# Инструкция по отладке мобильной оплаты на devnet

## Что проверить в консоли браузера на мобильном устройстве:

### 1. Установить cluster в localStorage (если не установлен):

```javascript
// Проверить текущий cluster
localStorage.getItem('solana_cluster')

// Установить devnet (undefined - это нормально, setItem не возвращает значение)
localStorage.setItem('solana_cluster', 'devnet')

// Проверить, что установилось
localStorage.getItem('solana_cluster') // должно вернуть 'devnet'
```

### 2. Проверить наличие ключей шифрования:

```javascript
// Проверить dapp encryption key
localStorage.getItem('dapp_encryption_public_key')

// Проверить Phantom encryption key
localStorage.getItem('phantom_encryption_public_key')

// Проверить session
localStorage.getItem('solana_wallet_session') || localStorage.getItem('phantom_session')
```

### 3. Проверить signing context перед покупкой:

```javascript
// Проверить сохраненный signing context
localStorage.getItem('phantom_signing_context')
sessionStorage.getItem('phantom_signing_context')
```

### 4. Очистить все данные и переподключиться (если проблема сохраняется):

```javascript
// Очистить все Phantom-related данные
localStorage.removeItem('solana_cluster')
localStorage.removeItem('dapp_encryption_public_key')
localStorage.removeItem('phantom_encryption_public_key')
localStorage.removeItem('solana_wallet_session')
localStorage.removeItem('phantom_session')
localStorage.removeItem('phantom_encryption_keypair')
localStorage.removeItem('phantom_signing_context')
localStorage.removeItem('phantom_tx_result')

sessionStorage.removeItem('phantom_encryption_keypair')
sessionStorage.removeItem('phantom_signing_context')
sessionStorage.removeItem('phantom_connection_url')
sessionStorage.removeItem('phantom_callback_processed')

// Затем переподключить кошелек через интерфейс приложения
```

### 5. Проверить логи при покупке:

После нажатия "Купить ASIC" проверьте в консоли:
- `📱 Mobile signing deep link created:` - должен содержать `cluster=devnet` для devnet
- `📱 Signing params:` - должен показывать `hasClusterInPayload: true` и `hasClusterInUrl: true` для devnet
- `📱 Mobile signing deep link created:` - полный URL deep link

### 6. Проверить URL после возврата из Phantom:

После возврата из Phantom проверьте URL параметры:
```javascript
// Проверить параметры в URL
new URLSearchParams(window.location.search).get('cluster')
new URLSearchParams(window.location.search).get('data')
new URLSearchParams(window.location.search).get('nonce')
new URLSearchParams(window.location.search).get('errorCode')
new URLSearchParams(window.location.search).get('errorMessage')
```

### 7. Важно для devnet:

Убедитесь, что:
1. Phantom Wallet на мобильном устройстве настроен на devnet (включен режим разработчика)
2. В кошельке есть devnet SOL для оплаты
3. Cluster установлен в localStorage как 'devnet' перед подключением кошелька

### 8. Быстрая проверка всех настроек:

```javascript
// Проверить все настройки одной командой
console.log({
  cluster: localStorage.getItem('solana_cluster'),
  dappKey: !!localStorage.getItem('dapp_encryption_public_key'),
  phantomKey: !!localStorage.getItem('phantom_encryption_public_key'),
  session: !!localStorage.getItem('solana_wallet_session') || !!localStorage.getItem('phantom_session'),
  signingContext: !!localStorage.getItem('phantom_signing_context')
})
```

