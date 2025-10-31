# Django backend: прием успешной оплаты ASIC (Solana)

Этот файл — пошаговая инструкция, как подготовить Django‑бэкенд для приёма уведомления об успешной покупке ASIC с фронтенда (мобайл/десктоп) и верифицировать транзакцию в сети Solana (devnet/mainnet).

Фронт после подписи и отправки транзакции вызывает ваш REST‑эндпоинт:

```
POST /api/asic-purchase-success/
Authorization: Bearer <JWT>
Content-Type: application/json

{
  "asic_name": "ASIC S3",
  "asic_price": 0.002,
  "transaction_signature": "5Z...abc",
  "asic_index": 1,
  "asic_data": {
    "hash_rate": 200,
    "consumption": 2,
    "speed": "200 Mh/s",
    "rarity": "COMMON"
  }
}
```

## 1) Установка зависимостей

Рекомендуемый клиент: `solana` (или альтернативно `solders`/`anchorpy` при необходимости).

```
pip install solana==0.30.2 httpx==0.27.0
```

Примечания:
- `solana` — Python SDK для RPC.
- `httpx` — быстрый HTTP клиент (если понадобится прямой запрос к RPC).

## 2) Настройки окружения

В `.env` (или settings):

```
SOLANA_CLUSTER=devnet             # или mainnet-beta
SOLANA_RPC_URL=                  # можно пусто; тогда возьмём дефолт ниже
SOL_RECEIVER=68g7XUihoLLyToRbwnkAwawicRZNSNfYfNXsbUBPvkvq   # ваш адрес получателя платежей
```

В settings.py (пример):

```python
import os

SOLANA_CLUSTER = os.getenv("SOLANA_CLUSTER", "devnet")
DEFAULT_DEVNET = "https://rpc.ankr.com/solana_devnet"
DEFAULT_MAINNET = "https://api.mainnet-beta.solana.com"
SOLANA_RPC_URL = os.getenv(
    "SOLANA_RPC_URL",
    DEFAULT_DEVNET if SOLANA_CLUSTER != "mainnet-beta" else DEFAULT_MAINNET,
)
SOL_RECEIVER = os.getenv("SOL_RECEIVER")
```

## 3) Миграции БД (идемпотентность и заказы)

`models.py` (схематично):

```python
from django.db import models
from django.conf import settings

class SolanaPayment(models.Model):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    signature = models.CharField(max_length=128, unique=True)
    asic_name = models.CharField(max_length=128)
    asic_index = models.IntegerField(null=True, blank=True)
    asic_price = models.DecimalField(max_digits=20, decimal_places=9)
    asic_data = models.JSONField(null=True, blank=True)
    network = models.CharField(max_length=16, default="devnet")
    created_at = models.DateTimeField(auto_now_add=True)

class AsicOrder(models.Model):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    payment = models.OneToOneField(SolanaPayment, on_delete=models.CASCADE)
    item_type = models.CharField(max_length=32, default="ASIC")
    item_name = models.CharField(max_length=128)
    metadata = models.JSONField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
```

## 4) Сериалайзер входа

```python
from rest_framework import serializers

class AsicPurchaseSerializer(serializers.Serializer):
    asic_name = serializers.CharField()
    asic_price = serializers.DecimalField(max_digits=20, decimal_places=9)
    transaction_signature = serializers.CharField()
    asic_index = serializers.IntegerField(required=False)
    asic_data = serializers.JSONField(required=False)
```

## 5) RPC‑клиент и проверка транзакции

```python
from solana.rpc.api import Client
from django.conf import settings

def get_solana_client() -> Client:
    return Client(settings.SOLANA_RPC_URL)

def is_signature_confirmed(signature: str) -> bool:
    client = get_solana_client()
    # Быстрый статус
    resp = client.get_signature_statuses([signature])
    value = (resp.get("result") or {}).get("value")
    status = value[0] if value else None
    return bool(status and status.get("confirmationStatus") in {"confirmed", "finalized"} and not status.get("err"))
```

Доп. сверка суммы/получателя — опциональна (через `get_transaction` и парсинг инструкций `SystemProgram.transfer`). Для devnet можно упрощать.

## 6) View (DRF)

```python
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework import status
from django.conf import settings
from .models import SolanaPayment, AsicOrder
from .serializers import AsicPurchaseSerializer
from .rpc import is_signature_confirmed

@api_view(["POST"])
@permission_classes([IsAuthenticated])
def asic_purchase_success(request):
    ser = AsicPurchaseSerializer(data=request.data)
    ser.is_valid(raise_exception=True)
    data = ser.validated_data

    signature = data["transaction_signature"]

    # идемпотентность
    payment = SolanaPayment.objects.filter(signature=signature).first()
    if payment:
        return Response({"status": "ok", "signature": signature, "idempotent": True}, status=200)

    # подтверждение в сети
    if not is_signature_confirmed(signature):
        return Response({"error": "Transaction not confirmed"}, status=400)

    # запись оплаты
    payment = SolanaPayment.objects.create(
        user=request.user,
        signature=signature,
        asic_name=data["asic_name"],
        asic_index=data.get("asic_index"),
        asic_price=data["asic_price"],
        asic_data=data.get("asic_data"),
        network=settings.SOLANA_CLUSTER,
    )

    # создание заказа
    order = AsicOrder.objects.create(
        user=request.user,
        payment=payment,
        item_name=payment.asic_name,
        metadata=payment.asic_data,
    )

    return Response({
        "status": "ok",
        "signature": signature,
        "order_id": order.id,
        "message": f"ASIC {payment.asic_name} purchased"
    }, status=200)
```

## 7) URL

```python
from django.urls import path
from .views import asic_purchase_success

urlpatterns = [
    path("api/asic-purchase-success/", asic_purchase_success),
]
```

## 8) Рекомендации

- Перевести RPC на провайдера с SLA (Helius/Alchemy/Ankr) и хранить URL в `SOLANA_RPC_URL`.
- Добавить rate‑limit и аудит логов.
- Для mainnet лучше парсить `get_transaction(signature)` и сверять фактическую сумму/получателя.
- Сделать уникальный индекс на `SolanaPayment.signature`.

## 9) Быстрый чек‑лист

1. Добавить модели `SolanaPayment`, `AsicOrder` и выполнить миграции.
2. Настроить `SOLANA_CLUSTER`, `SOLANA_RPC_URL`, `SOL_RECEIVER`.
3. Создать сериалайзер/вью/урл из примера.
4. Проверить devnet‑сигнатуру через `POST /api/asic-purchase-success/` — ответ 200 с `order_id`.
5. Подключить авторизацию JWT к вью.


