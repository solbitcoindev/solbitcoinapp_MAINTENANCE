# Быстрый старт: Обновление бекенда для стейкинга Solana

## Что нужно сделать

Добавить проверку Solana транзакции в существующий endpoint `create-user-staking/` перед созданием стейкинга.

## Минимальные изменения

### 1. Обновить endpoint `create-user-staking/`

Добавить проверку транзакции в начале функции (перед существующей логикой):

```python
@api_view(['POST'])
def create_user_staking(request):
    data = request.data
    token_amount = float(data.get('token_amount'))
    staking_period_days = int(data.get('staking_period_days'))
    
    # НОВОЕ: Проверка Solana транзакции (если передан signature)
    transaction_signature = data.get('transaction_signature')
    if transaction_signature:
        # Используйте существующую функцию проверки из wallet-topup-success
        # или создайте новую (см. ниже)
        verification = verify_solana_spl_transaction(
            signature=transaction_signature,
            expected_amount=token_amount,
            expected_receiver=data.get('receiver_address'),
            expected_mint=data.get('mint_address'),
            user_wallet=request.user.ton_wallet,  # или solana_wallet
        )
        
        if verification.get('idempotent'):
            return Response({'idempotent': True, 'staking': verification['staking']}, status=200)
        
        if not verification.get('valid'):
            return Response({'error': verification.get('error')}, status=400)
    
    # СУЩЕСТВУЮЩАЯ ЛОГИКА: Создание стейкинга (без изменений)
    staking = Staking.objects.create(
        user=request.user,
        token_amount=token_amount,
        staking_period_days=staking_period_days,
        transaction_signature=transaction_signature if transaction_signature else None,
        payment_method=data.get('payment_method', 'ton'),
        status='active',
        # ... все остальные поля как раньше
    )
    
    return Response({'staking_id': staking.id, ...}, status=200)
```

### 2. Использовать существующую функцию проверки

Если у вас уже есть функция проверки транзакций в `wallet-topup-success/`, используйте её:

```python
from your_app.utils.solana_verification import verify_solana_spl_transaction
```

### 3. Или создать новую функцию (если её нет)

Создайте функцию, которая использует Helius API:

```python
# utils/solana_verification.py
import os
from solana.rpc.api import Client
from solana.rpc.commitment import Confirmed

def verify_solana_spl_transaction(signature, expected_amount, expected_receiver, expected_mint, user_wallet):
    """
    Проверяет Solana SPL транзакцию через Helius API.
    Используется для проверки транзакций пополнения и стейкинга.
    """
    try:
        # 1. Проверить идемпотентность
        from your_app.models import Staking, WalletTopup  # Ваши модели
        existing_staking = Staking.objects.filter(transaction_signature=signature).first()
        if existing_staking:
            return {'idempotent': True, 'staking': existing_staking}
        
        existing_topup = WalletTopup.objects.filter(transaction_signature=signature).first()
        if existing_topup:
            return {'idempotent': True, 'topup': existing_topup}
        
        # 2. Получить транзакцию через Helius
        helius_api_key = os.getenv('HELIUS_API_KEY')
        if not helius_api_key:
            return {'valid': False, 'error': 'Helius API key not configured'}
        
        cluster = os.getenv('SOLANA_CLUSTER', 'mainnet-beta')
        if cluster == 'devnet':
            helius_url = f'https://devnet.helius-rpc.com/?api-key={helius_api_key}'
        else:
            helius_url = f'https://mainnet.helius-rpc.com/?api-key={helius_api_key}'
        
        rpc_client = Client(helius_url)
        transaction_info = rpc_client.get_transaction(
            signature,
            commitment=Confirmed,
            max_supported_transaction_version=0
        )
        
        if not transaction_info or not transaction_info.value:
            return {'valid': False, 'error': 'Transaction not found'}
        
        if transaction_info.value.meta.err:
            return {'valid': False, 'error': 'Transaction failed'}
        
        # 3. Проверить отправителя
        transaction = transaction_info.value.transaction
        account_keys = transaction.message.account_keys
        sender = str(account_keys[0])
        if sender != user_wallet:
            return {'valid': False, 'error': 'Transaction not from user wallet'}
        
        # 4. Парсить SPL token transfer инструкцию
        # Проверить mint, receiver, amount
        # (Используйте вашу существующую логику из wallet-topup-success)
        
        return {'valid': True}
        
    except Exception as e:
        return {'valid': False, 'error': f'Verification error: {str(e)}'}
```

## Параметры, которые отправляет фронтенд

Фронтенд отправляет следующие параметры:

```json
{
  "token_amount": 100.0,
  "staking_period_days": 30,
  "transaction_signature": "5j7s8K9...",
  "payment_method": "spl",
  "mint_address": "Bed7NA23HErs4AaQuiVbSAuxigb4aDjMGFXDZhWviCL4",
  "receiver_address": "4nw36sLhKp4FVTr6zDip24H2XsEysrxHu5FaUgikDPjK"
}
```

## Что проверить

1. ✅ Транзакция существует и подтверждена
2. ✅ Транзакция от пользователя
3. ✅ Токены отправлены на правильный адрес (`receiver_address`)
4. ✅ Mint адрес соответствует sBTC (`mint_address`)
5. ✅ Количество токенов соответствует `token_amount * 10^9` (decimals = 9)
6. ✅ Транзакция не была использована ранее (идемпотентность)

## Обратная совместимость

Если `transaction_signature` не передан, работайте как раньше (старый способ для TON или внутренний стейкинг).

## Полная инструкция

См. `docs/STAKING_SOLANA_IMPLEMENTATION.md` для детальной инструкции.

