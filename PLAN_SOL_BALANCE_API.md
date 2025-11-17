# План реализации API эндпоинта для получения баланса SOL через бэкенд

## Цель
Создать API эндпоинт `/api/solana/balance/` на Django бэкенде, который будет получать баланс SOL через Helius RPC (скрывая API ключ от клиента).

## Анализ текущей структуры

### Существующая инфраструктура:
1. **Файлы:**
   - `core/views.py` - все API views (5904 строк)
   - `core/utils.py` - утилиты для Solana (437 строк)
   - `core/serializers.py` - сериализаторы
   - `core/urls.py` - роутинг API эндпоинтов
   - `tonbtc/settings.py` - настройки Django

2. **Существующие Solana эндпоинты:**
   - `asic-purchase-success/` - обработка покупки ASIC
   - `wallet-topup-success/` - обработка пополнения кошелька
   - `solana-network-settings/` - настройки сети Solana

3. **Утилиты для Solana:**
   - `get_solana_client(network)` - возвращает RPC URL строку
   - `is_signature_confirmed()` - проверка транзакции через RPC
   - Используется `requests` для прямых JSON-RPC запросов

4. **Настройки:**
   - `HELIUS_API_KEY` - уже настроен в `.env` и `settings.py`
   - `DEFAULT_MAINNET` - использует Helius с API ключом
   - `DEFAULT_DEVNET` - использует Helius с API ключом

5. **Аутентификация:**
   - Декоратор `@require_auth` - проверяет JWT токен из заголовка `Authorization: Bearer <token>`
   - `request.user_profile` - доступен после аутентификации

## План реализации

### Шаг 1: Добавить функцию в `core/utils.py`

**Файл:** `core/utils.py`

**Добавить функцию:**
```python
def get_sol_balance(public_key: str, network: str = None) -> int:
    """
    Получить баланс SOL для указанного публичного ключа через RPC
    
    Args:
        public_key: Публичный ключ Solana кошелька (base58 строка)
        network: Сеть ('mainnet-beta' или 'devnet'), если None - используется SOLANA_RPC_URL
        
    Returns:
        Баланс в lamports (int)
        
    Raises:
        requests.RequestException: При ошибке RPC запроса
        ValueError: При невалидном публичном ключе
    """
    rpc_url = get_solana_client(network)
    
    payload = {
        "jsonrpc": "2.0",
        "id": 1,
        "method": "getBalance",
        "params": [public_key, {"commitment": "confirmed"}],
    }
    
    try:
        response = requests.post(rpc_url, json=payload, timeout=10)
        response.raise_for_status()
        
        result = response.json()
        if "error" in result:
            action_logger.error(f"RPC error getting balance: {result['error']}")
            raise requests.RequestException(f"RPC error: {result['error']}")
        
        balance = result.get("result", {}).get("value", 0)
        action_logger.info(f"Balance fetched for {public_key[:8]}...: {balance} lamports")
        return balance
        
    except requests.RequestException as e:
        action_logger.error(f"Error fetching balance for {public_key[:8]}...: {e}")
        raise
```

**Место добавления:** В конец файла `core/utils.py`, после существующих Solana функций

---

### Шаг 2: Создать Serializer в `core/serializers.py`

**Файл:** `core/serializers.py`

**Добавить класс:**
```python
class SolBalanceRequestSerializer(serializers.Serializer):
    """Сериализатор для запроса баланса SOL"""
    public_key = serializers.CharField(
        required=True,
        help_text="Публичный ключ Solana кошелька (base58 строка)"
    )
    cluster = serializers.CharField(
        required=False,
        default='mainnet-beta',
        help_text="Сеть Solana: 'mainnet-beta' или 'devnet'"
    )
```

**Место добавления:** После существующих сериализаторов, например после `AsicPurchaseSerializer`

---

### Шаг 3: Создать View в `core/views.py`

**Файл:** `core/views.py`

**Добавить класс:**
```python
class SolBalanceView(APIView):
    """Получение баланса SOL через бэкенд (скрывает API ключ Helius)"""
    
    @swagger_auto_schema(
        tags=["wallet", "solana"],
        operation_description="Получить баланс SOL для указанного публичного ключа",
        request_body=SolBalanceRequestSerializer,
        responses={
            200: openapi.Response(
                description="Баланс в lamports",
                schema=openapi.Schema(
                    type=openapi.TYPE_OBJECT,
                    properties={
                        "balance": openapi.Schema(type=openapi.TYPE_INTEGER, description="Баланс в lamports"),
                    }
                )
            ),
            400: "Ошибка валидации или невалидный публичный ключ",
            500: "Ошибка RPC запроса",
        },
    )
    def post(self, request):
        """
        Получить баланс SOL
        
        Body:
        {
            "public_key": "68g7XUihoLLyToRbwnkAwawicRZNSNfYfNXsbUBPvkvq",
            "cluster": "mainnet-beta"  # опционально
        }
        
        Response:
        {
            "balance": 8800000  # в lamports
        }
        """
        serializer = SolBalanceRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        
        data = serializer.validated_data
        public_key = data["public_key"]
        cluster = data.get("cluster", "mainnet-beta")
        
        # Валидация публичного ключа (базовая проверка)
        if not public_key or len(public_key) < 32:
            return Response(
                {"error": "Invalid public key format"},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        try:
            # Получаем баланс через утилиту (использует Helius с API ключом)
            balance = get_sol_balance(public_key, cluster)
            
            return Response(
                {"balance": balance},
                status=status.HTTP_200_OK
            )
            
        except requests.RequestException as e:
            action_logger.error(f"RPC error getting balance for {public_key[:8]}...: {e}")
            return Response(
                {"error": "Failed to fetch balance from RPC"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )
        except Exception as e:
            action_logger.error(f"Unexpected error getting balance: {e}")
            return Response(
                {"error": "Internal server error"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )
```

**Место добавления:** После `WalletTopupSuccessView` или рядом с другими Solana views

**Импорты для добавления:**
```python
from core.utils import get_sol_balance  # добавить в импорты
import requests  # если еще не импортирован
```

---

### Шаг 4: Добавить URL в `core/urls.py`

**Файл:** `core/urls.py`

**Добавить в urlpatterns:**
```python
path('solana/balance/', views.SolBalanceView.as_view(), name='solana_balance'),
```

**Место добавления:** После других Solana эндпоинтов, например после:
```python
path('wallet-topup-success/', views.WalletTopupSuccessView.as_view(), name='wallet_topup_success'),
```

**Импорт для добавления:**
```python
from .views import SolBalanceView  # добавить в импорты views
```

---

### Шаг 5: Обновить фронтенд (уже сделано)

**Файл:** `src/services/solana-simple.js`

**Статус:** ✅ Уже реализовано
- Функция `getSolBalance()` сначала пробует получить баланс через бэкенд
- Fallback на прямые RPC запросы, если бэкенд недоступен

---

## Проверка безопасности

### ✅ Что уже защищено:
1. **API ключ Helius** - хранится только на бэкенде в `.env` и `settings.py`
2. **Валидация входных данных** - через DRF Serializer
3. **Обработка ошибок** - логирование и корректные HTTP статусы
4. **Таймауты** - 10 секунд для RPC запросов

### ⚠️ Рекомендации:
1. **Rate limiting** - можно добавить throttling для этого эндпоинта (DRF throttling)
2. **Кеширование** - можно добавить кеш на уровне Django для часто запрашиваемых балансов
3. **Валидация публичного ключа** - можно добавить более строгую проверку base58 формата

---

## Порядок внедрения (безопасный)

### Этап 1: Подготовка (без изменений в продакшн)
1. ✅ Создать этот план
2. ✅ Проанализировать структуру проекта
3. ⏳ Подготовить код локально

### Этап 2: Тестирование на dev окружении
1. Добавить функцию `get_sol_balance()` в `core/utils.py`
2. Добавить `SolBalanceRequestSerializer` в `core/serializers.py`
3. Добавить `SolBalanceView` в `core/views.py`
4. Добавить URL в `core/urls.py`
5. Протестировать через curl/Postman
6. Проверить логи на наличие ошибок

### Этап 3: Code Review
1. Проверить соответствие стилю кода проекта
2. Убедиться, что нет конфликтов с существующим кодом
3. Проверить обработку ошибок

### Этап 4: Деплой на продакшн
1. Создать backup базы данных
2. Применить изменения
3. Перезапустить Django приложение
4. Проверить работу эндпоинта
5. Мониторить логи первые 30 минут

---

## Тестирование

### Тест 1: Базовый запрос
```bash
curl -X POST http://localhost:8000/api/solana/balance/ \
  -H "Content-Type: application/json" \
  -d '{
    "public_key": "68g7XUihoLLyToRbwnkAwawicRZNSNfYfNXsbUBPvkvq",
    "cluster": "mainnet-beta"
  }'
```

**Ожидаемый ответ:**
```json
{
  "balance": 8800000
}
```

### Тест 2: Без указания кластера (должен использовать default)
```bash
curl -X POST http://localhost:8000/api/solana/balance/ \
  -H "Content-Type: application/json" \
  -d '{
    "public_key": "68g7XUihoLLyToRbwnkAwawicRZNSNfYfNXsbUBPvkvq"
  }'
```

### Тест 3: Невалидный публичный ключ
```bash
curl -X POST http://localhost:8000/api/solana/balance/ \
  -H "Content-Type: application/json" \
  -d '{
    "public_key": "invalid"
  }'
```

**Ожидаемый ответ:** 400 Bad Request

---

## Риски и митигация

### Риск 1: Перегрузка Helius RPC
**Митигация:**
- Фронтенд уже кеширует баланс на 6 часов
- Можно добавить rate limiting на эндпоинт
- Можно добавить кеширование на бэкенде (Redis/Memcached)

### Риск 2: Ошибки RPC
**Митигация:**
- Обработка исключений уже реализована
- Логирование ошибок для мониторинга
- Фронтенд имеет fallback на прямые запросы

### Риск 3: Невалидные запросы
**Митигация:**
- Валидация через DRF Serializer
- Проверка формата публичного ключа
- Ограничение длины запроса

---

## Файлы для изменения

1. `core/utils.py` - добавить функцию `get_sol_balance()`
2. `core/serializers.py` - добавить `SolBalanceRequestSerializer`
3. `core/views.py` - добавить `SolBalanceView`
4. `core/urls.py` - добавить URL маршрут

**Всего изменений:** 4 файла, ~150 строк кода

---

## Дополнительные улучшения (опционально)

1. **Кеширование баланса** - Redis кеш на 5 минут для часто запрашиваемых кошельков
2. **Rate limiting** - ограничение запросов на пользователя/IP
3. **Метрики** - логирование времени ответа RPC для мониторинга
4. **Валидация base58** - более строгая проверка формата публичного ключа

---

## Готово к реализации

Все необходимые компоненты проанализированы, план составлен. Код можно безопасно добавить, следуя существующим паттернам проекта.

