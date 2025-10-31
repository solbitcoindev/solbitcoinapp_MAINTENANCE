from django.utils import timezone
import threading
import time
from .models import ChartData
from django.db import transaction
from django.db.models import Sum, F

def add_chart_kw(value: float):
    today = timezone.now().date()
    with transaction.atomic():
        if ChartData.objects.filter(date=today, chart_type="kw_mined").first():
            ChartData.objects.filter(date=today, chart_type="kw_mined").update(value=F("value") + value)
        else:
            ChartData.objects.create(date=today, chart_type="kw_mined", value=value)
            

import base58
import nacl.signing
import nacl.exceptions

def verify_signature(public_key: str, signature: str, message: str) -> bool:
    try:
        public_key_bytes = base58.b58decode(public_key)
        signature_bytes = base58.b58decode(signature)
        message_bytes = message.encode("utf-8")

        verify_key = nacl.signing.VerifyKey(public_key_bytes)
        verify_key.verify(message_bytes, signature_bytes)
        return True
    except nacl.exceptions.BadSignatureError:
        return False


# МИГРАЦИЯ NFT → SOLANA ASSETS
# RPC-клиент для проверки Solana транзакций
import requests
from django.conf import settings


def get_solana_client():
    """Получить RPC клиент для Solana"""
    return settings.SOLANA_RPC_URL


def is_signature_confirmed(signature: str) -> bool:
    """Проверка подтверждения транзакции в Solana"""
    try:
        rpc_url = get_solana_client()
        payload = {
            "jsonrpc": "2.0",
            "id": 1,
            "method": "getSignatureStatuses",
            "params": [[signature]]
        }
        
        # Try up to 3 times with short delays for network confirmation
        for attempt in range(3):
            response = requests.post(rpc_url, json=payload, timeout=10)
            
            if response.status_code != 200:
                if attempt < 2:
                    time.sleep(1)
                    continue
                return False
                
            result = response.json()
            value = result.get("result", {}).get("value", [])
            status = value[0] if value else None
            
            if not status:
                if attempt < 2:
                    time.sleep(1)
                    continue
                return False
                
            # Проверяем, что транзакция подтверждена и без ошибок
            confirmation_status = status.get("confirmationStatus")
            err = status.get("err")
            
            # Если есть ошибка транзакции - отклонить
            if err:
                print(f"Transaction error: {err}")
                return False
            
            # Если транзакция в статусе processed, confirmed или finalized - принять
            if confirmation_status in {"processed", "confirmed", "finalized"}:
                return True
            
            # Если статус еще не определен (None) - попробовать еще раз
            if confirmation_status is None:
                if attempt < 2:
                    time.sleep(1)
                    continue
                # На последней попытке: если транзакция существует и без ошибок - принять
                return True
            
            # Любой другой статус - попробовать еще раз
            if attempt < 2:
                time.sleep(1)
                continue
                
        return False
    except Exception as e:
        print(f"Error checking Solana signature: {e}")
        return False