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