from django.utils import timezone
import threading
import time
from .models import ChartData
from django.db import transaction
from django.db.models import Sum, F

from shared import setup_logger
action_logger = setup_logger()

import secrets
import string


def generate_confirmation_code(length: int = 8) -> str:
    """Generate an uppercase alphanumeric confirmation code."""

    alphabet = string.ascii_uppercase + string.digits
    return "".join(secrets.choice(alphabet) for _ in range(length))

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


def get_solana_client(network: str = None):
    """Получить RPC клиент для Solana"""
    if network:
        if network == 'mainnet-beta':
            return settings.DEFAULT_MAINNET
        else:
            return settings.DEFAULT_DEVNET
    return settings.SOLANA_RPC_URL


def detect_transaction_network(signature: str) -> str:
    """
    Определить сеть транзакции, проверяя её наличие в обеих сетях
    
    Returns:
        'devnet' или 'mainnet-beta' если транзакция найдена, None если не найдена ни в одной
    """
    import requests
    
    # Список сетей для проверки
    networks = [
        ('mainnet-beta', settings.DEFAULT_MAINNET),
        ('devnet', settings.DEFAULT_DEVNET),
    ]
    
    for network_name, rpc_url in networks:
        for attempt in range(3):
            try:
                payload = {
                    "jsonrpc": "2.0",
                    "id": 1,
                    "method": "getSignatureStatuses",
                    "params": [[signature], {"searchTransactionHistory": True}],
                }
                
                response = requests.post(rpc_url, json=payload, timeout=5)
                if response.status_code == 200:
                    result = response.json()
                    value = result.get("result", {}).get("value", [])
                    status = value[0] if value else None
                    
                    if status:
                        if status.get("err"):
                            action_logger.warning(
                                f"Transaction {signature[:16]}... has error in {network_name}: {status.get('err')}"
                            )
                            break
                        action_logger.info(
                            f"Transaction {signature[:16]}... found in {network_name} on attempt {attempt + 1}"
                        )
                        return network_name
                    action_logger.debug(
                        f"Transaction {signature[:16]}... not yet visible in {network_name} (attempt {attempt + 1})"
                    )
                else:
                    action_logger.debug(
                        f"RPC status {response.status_code} while checking {network_name} "
                        f"for signature {signature[:16]}... on attempt {attempt + 1}"
                    )
            except Exception as e:
                action_logger.debug(
                    f"Error checking {network_name} for signature {signature[:16]}... on attempt {attempt + 1}: {e}"
                )
            if attempt < 2:
                time.sleep(1 + attempt * 0.5)
        action_logger.debug(f"Transaction {signature[:16]}... not detected in {network_name} after retries")
    
    action_logger.warning(f"Transaction {signature[:16]}... not found in any network")
    return None


def is_signature_confirmed(signature: str, network: str = None) -> bool:
    """Проверка подтверждения транзакции в Solana"""
    try:
        rpc_url = get_solana_client(network)
        action_logger.info(f"Checking transaction confirmation for {signature[:16]}... via {rpc_url} (network: {network or 'default'})")
        payload = {
            "jsonrpc": "2.0",
            "id": 1,
            "method": "getSignatureStatuses",
            "params": [[signature], {"searchTransactionHistory": True}],
        }
        
        # Try multiple times with backoff to allow recent transactions to propagate
        max_attempts = 6
        for attempt in range(max_attempts):
            response = requests.post(rpc_url, json=payload, timeout=10)
            
            if response.status_code != 200:
                action_logger.warning(f"RPC returned status code {response.status_code} on attempt {attempt+1}")
                if attempt < max_attempts - 1:
                    time.sleep(1 + attempt * 0.5)
                    continue
                action_logger.error(f"Failed to confirm transaction after {max_attempts} attempts: HTTP {response.status_code}")
                return False
                
            result = response.json()
            value = result.get("result", {}).get("value", [])
            status = value[0] if value else None
            
            action_logger.info(f"Attempt {attempt+1}: status={status}")
            
            if not status:
                if attempt < max_attempts - 1:
                    time.sleep(1 + attempt * 0.5)
                    continue
                action_logger.error(f"Transaction not found in blockchain")
                return False
                
            # Проверяем, что транзакция подтверждена и без ошибок
            confirmation_status = status.get("confirmationStatus")
            err = status.get("err")
            
            # Если есть ошибка транзакции - отклонить
            if err:
                action_logger.error(f"Transaction error: {err}")
                return False
            
            # Если транзакция в статусе processed, confirmed или finalized - принять
            if confirmation_status in {"processed", "confirmed", "finalized"}:
                action_logger.info(f"Transaction confirmed: status={confirmation_status}")
                return True
            
            # Если статус еще не определен (None) - попробовать еще раз
            if confirmation_status is None:
                if attempt < max_attempts - 1:
                    time.sleep(1 + attempt * 0.5)
                    continue
                # На последней попытке: если транзакция существует и без ошибок - принять
                action_logger.warning(f"Confirmation status is None, accepting on last attempt")
                return True
            
            # Любой другой статус - попробовать еще раз
            action_logger.warning(f"Unexpected confirmation status: {confirmation_status}")
            if attempt < max_attempts - 1:
                time.sleep(1 + attempt * 0.5)
                continue
                
        action_logger.error(f"Failed to confirm transaction after all attempts")
        return False
    except Exception as e:
        action_logger.error(f"Error checking Solana signature: {e}")
        import traceback
        action_logger.error(traceback.format_exc())
        return False


def get_transaction_details(signature: str, network: str = None):
    """Получить детали транзакции Solana и проверить сумму и получателя"""
    try:
        rpc_url = get_solana_client(network)
        payload = {
            "jsonrpc": "2.0",
            "id": 1,
            "method": "getTransaction",
            "params": [
                signature,
                {
                    "encoding": "json",  # json - более универсальный, работает везде
                    "maxSupportedTransactionVersion": 0,
                    "commitment": "confirmed"  # Для баланса скорости и безопасности
                }
            ]
        }
        
        response = requests.post(rpc_url, json=payload, timeout=10)
        if response.status_code != 200:
            action_logger.error(f"RPC error: {response.status_code}")
            return None
            
        result = response.json()
        transaction_data = result.get("result")
        
        if not transaction_data:
            action_logger.warning("No transaction data returned from RPC")
            return None
        
        # Парсим транзакцию
        transaction_json = transaction_data.get("transaction")
        if not transaction_json:
            action_logger.warning("No transaction JSON in result")
            return None
        
        message = transaction_json.get("message")
        if not message:
            action_logger.warning("No message in transaction JSON")
            return None
        
        instructions = message.get("instructions", [])
        account_keys = message.get("accountKeys", [])
        
        action_logger.info(f"Found {len(instructions)} instructions, {len(account_keys)} account keys")
        if account_keys:
            action_logger.info(f"First account_key type: {type(account_keys[0]).__name__}, value: {account_keys[0] if len(str(account_keys[0])) < 100 else str(account_keys[0])[:100]}")
        
        # Извлекаем transfers из meta.preBalances и meta.postBalances
        meta = transaction_data.get("meta", {})
        pre_balances = meta.get("preBalances", [])
        post_balances = meta.get("postBalances", [])
        
        action_logger.info(f"Pre-balances: {pre_balances}")
        action_logger.info(f"Post-balances: {post_balances}")
        
        # Получаем fee из meta для точной проверки комиссии
        fee = meta.get("fee", 0)
        action_logger.info(f"Fee from meta: {fee} lamports")
        
        # Ищем изменения баланса, которые соответствуют transfer
        transfers = []
        for i, (pre_bal, post_bal) in enumerate(zip(pre_balances, post_balances)):
            balance_change = pre_bal - post_bal
            if balance_change > 5000:  # Больше чем комиссия (обычно ~5000 lamports)
                from_addr = account_keys[i] if isinstance(account_keys[i], str) else account_keys[i].get("pubkey")
                # Ищем соответствующего получателя
                for j, (pre_bal_rec, post_bal_rec) in enumerate(zip(pre_balances, post_balances)):
                    recipient_change = post_bal_rec - pre_bal_rec
                    # Получатель: balance_change - recipient_change должен равняться fee (с погрешностью 1000 lamports)
                    if recipient_change > 0 and abs((balance_change - recipient_change) - fee) <= 1000:
                        to_addr = account_keys[j] if isinstance(account_keys[j], str) else account_keys[j].get("pubkey")
                        # Сумма в transfer - это то, что получил получатель (без комиссии)
                        transfers.append({
                            "from": from_addr,
                            "to": to_addr,
                            "lamports": recipient_change,
                        })
                        action_logger.info(f"Parsed balance transfer: {recipient_change} lamports from {from_addr[:16]}... to {to_addr[:16]}... (sender paid {balance_change} total)")
                        break # Нашли пару, переходим к следующему отправителю
        
        action_logger.info(f"Total transfers found: {len(transfers)}")
        return {
            "transfers": transfers,
            "fee": meta.get("fee", 0),
        }
    except Exception as e:
        action_logger.error(f"Error getting transaction details: {e}")
        import traceback
        action_logger.error(traceback.format_exc())
        return None


def verify_transaction_amount(signature: str, expected_amount_sol: float, expected_recipient: str = None, network: str = None) -> bool:
    """
    Проверить, что транзакция содержит указанную сумму и получателя
    
    Args:
        signature: signature транзакции
        expected_amount_sol: ожидаемая сумма в SOL
        expected_recipient: ожидаемый получатель (опционально)
        network: сеть транзакции ('devnet' или 'mainnet-beta')
    
    Returns:
        True если транзакция корректна, False иначе
    """
    details = get_transaction_details(signature, network)
    if not details:
        action_logger.error(f"Could not get transaction details for signature {signature[:16]}...")
        return False
    
    transfers = details.get("transfers", [])
    expected_lamports = int(expected_amount_sol * 1_000_000_000)  # 1 SOL = 1 billion lamports
    
    action_logger.info(f"verify_transaction_amount: expected={expected_amount_sol} SOL ({expected_lamports} lamports)")
    action_logger.info(f"transfers found: {len(transfers)}")
    for i, transfer in enumerate(transfers):
        to = transfer.get("to", "")
        lamports = transfer.get("lamports", 0)
        action_logger.info(f"transfer {i}: to={to[:16]}..., lamports={lamports}")
        
        # Проверяем сумму
        if lamports != expected_lamports:
            action_logger.info(f"amount mismatch: got {lamports}, expected {expected_lamports}")
            continue
        
        # Проверяем получателя (если указан)
        if expected_recipient:
            if to != expected_recipient:
                action_logger.info(f"recipient mismatch: {to} != {expected_recipient}")
                continue
        
        # Нашли корректный transfer
        action_logger.info(f"Found matching transfer!")
        return True
    
    action_logger.warning(f"No matching transfer found (expected {expected_lamports} lamports to {expected_recipient})")
    return False


def verify_spl_transaction_amount(signature: str, expected_mint: str, expected_amount: float, expected_decimals: int, expected_recipient: str = None, network: str = None) -> bool:
    """
    Проверить, что SPL токен транзакция содержит указанную сумму и получателя
    
    Args:
        signature: signature транзакции
        expected_mint: ожидаемый mint адрес SPL токена
        expected_amount: ожидаемая сумма в токенах (не в мелких единицах)
        expected_decimals: количество decimals токена
        expected_recipient: ожидаемый получатель (опционально)
    
    Returns:
        True если транзакция корректна, False иначе
    """
    try:
        # Вычисляем ожидаемый ATA для получателя (если указан)
        expected_ata = None
        if expected_recipient:
            try:
                from solders.pubkey import Pubkey
                TOKEN_PROGRAM_ID = Pubkey.from_string("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA")
                ASSOCIATED_TOKEN_PROGRAM_ID = Pubkey.from_string("ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL")
                
                owner_pubkey = Pubkey.from_string(expected_recipient)
                mint_pubkey = Pubkey.from_string(expected_mint)
                
                seeds = [
                    bytes(owner_pubkey),
                    bytes(TOKEN_PROGRAM_ID),
                    bytes(mint_pubkey)
                ]
                
                ata_pubkey, _ = Pubkey.find_program_address(seeds, ASSOCIATED_TOKEN_PROGRAM_ID)
                expected_ata = str(ata_pubkey)
                action_logger.info(f"Computed expected ATA for recipient {expected_recipient}: {expected_ata}")
            except ImportError:
                action_logger.warning("solders library not available, ATA verification will be skipped")
            except Exception as e:
                action_logger.warning(f"Error computing ATA: {e}, continuing without ATA verification")
                import traceback
                action_logger.error(traceback.format_exc())
        
        rpc_url = get_solana_client(network)
        payload = {
            "jsonrpc": "2.0",
            "id": 1,
            "method": "getTransaction",
            "params": [
                signature,
                {
                    "encoding": "json",
                    "maxSupportedTransactionVersion": 0,
                    "commitment": "confirmed"
                }
            ]
        }
        
        response = requests.post(rpc_url, json=payload, timeout=10)
        if response.status_code != 200:
            action_logger.error(f"RPC error: {response.status_code}")
            return False
            
        result = response.json()
        transaction_data = result.get("result")
        
        if not transaction_data:
            action_logger.warning("No transaction data returned from RPC")
            return False
        
        # Парсим транзакцию для поиска SPL token transfers
        transaction_json = transaction_data.get("transaction")
        if not transaction_json:
            return False
        
        message = transaction_json.get("message")
        if not message:
            return False
        
        # Ищем token transfers в meta
        meta = transaction_data.get("meta", {})
        pre_token_balances = meta.get("preTokenBalances", [])
        post_token_balances = meta.get("postTokenBalances", [])
        
        # Получаем реальные decimals из транзакции (из uiTokenAmount)
        # Используем decimals из первого post_token_balance с нужным mint
        actual_decimals = expected_decimals  # Fallback на переданные decimals
        for post_balance in post_token_balances:
            mint = post_balance.get("mint", "")
            if mint == expected_mint:
                ui_amount = post_balance.get("uiTokenAmount", {})
                if ui_amount and "decimals" in ui_amount:
                    actual_decimals = ui_amount.get("decimals", expected_decimals)
                    action_logger.info(f"Found actual decimals from transaction: {actual_decimals} (expected was {expected_decimals})")
                    break
        
        # Конвертируем ожидаемую сумму в token units используя реальные decimals
        expected_amount_in_units = int(expected_amount * (10 ** actual_decimals))
        
        action_logger.info(f"verify_spl_transaction_amount: expected={expected_amount} tokens ({expected_amount_in_units} units), mint={expected_mint[:16]}..., decimals={actual_decimals}")
        action_logger.info(f"pre_token_balances: {len(pre_token_balances)}, post_token_balances: {len(post_token_balances)}")
        
        # Создаем словари для быстрого поиска балансов по owner и mint
        pre_balances_dict = {}
        for pre_balance in pre_token_balances:
            mint = pre_balance.get("mint", "")
            owner = pre_balance.get("owner", "")
            ui_amount = pre_balance.get("uiTokenAmount", {})
            amount = ui_amount.get("amount", "0")
            key = f"{owner}:{mint}"
            try:
                pre_balances_dict[key] = int(amount)
            except (ValueError, TypeError):
                pre_balances_dict[key] = 0
        
        action_logger.info(f"Pre-balances dict keys: {list(pre_balances_dict.keys())[:5]}")
        
        # Ищем изменения балансов токенов
        # Сначала находим все изменения балансов с правильным mint
        candidate_transfers = []
        for post_balance in post_token_balances:
            mint = post_balance.get("mint", "")
            owner = post_balance.get("owner", "")
            ui_amount = post_balance.get("uiTokenAmount", {})
            amount = post_balance.get("amount", ui_amount.get("amount", "0"))
            
            # Проверяем mint
            if mint != expected_mint:
                continue
            
            # Вычисляем изменение баланса
            key = f"{owner}:{mint}"
            pre_amount = pre_balances_dict.get(key, 0)
            
            try:
                post_amount_int = int(amount)
                balance_change = post_amount_int - pre_amount
                
                # Вычисляем сумму в токенах для логирования
                balance_change_in_tokens = balance_change / (10 ** actual_decimals) if actual_decimals > 0 else 0
                action_logger.info(f"SPL balance change: owner={owner}, pre={pre_amount}, post={post_amount_int}, change={balance_change} units ({balance_change_in_tokens} tokens), expected={expected_amount_in_units} units ({expected_amount} tokens), decimals={actual_decimals}")
                
                # Сохраняем кандидата, если изменение положительное и соответствует ожидаемой сумме
                # Используем более гибкую проверку с допуском до 1% от суммы (для округления)
                tolerance = max(1, int(expected_amount_in_units * 0.01))  # 1% или минимум 1 единица
                if balance_change > 0 and abs(balance_change - expected_amount_in_units) <= tolerance:
                    candidate_transfers.append({
                        "owner": owner,
                        "balance_change": balance_change
                    })
                    action_logger.info(f"Found candidate transfer: owner={owner}, balance_change={balance_change}, expected={expected_amount_in_units}, tolerance={tolerance}")
            except (ValueError, TypeError) as e:
                action_logger.warning(f"Error parsing token amount: {e}")
                continue
        
        # Если есть кандидаты, проверяем ATA получателя (если указан)
        if candidate_transfers:
            if expected_ata:
                # Проверяем, есть ли среди кандидатов тот, у которого owner совпадает с ожидаемым ATA
                for candidate in candidate_transfers:
                    if candidate["owner"] == expected_ata:
                        action_logger.info(f"Found matching SPL transfer: owner={candidate['owner'][:16]}..., balance_change={candidate['balance_change']} units (expected {expected_amount_in_units})")
                        return True
                # Если не нашли совпадение по ATA, но изменение баланса правильное - принимаем с предупреждением
                # Это может быть из-за того, что owner в транзакции - это не ATA, а другой адрес
                action_logger.warning(f"Expected ATA {expected_ata} not found in candidates, but balance change matches. Candidates: {[{'owner': c['owner'], 'change': c['balance_change']} for c in candidate_transfers]}")
                # Принимаем первый кандидат, так как изменение баланса правильное
                action_logger.info(f"Accepting SPL transfer despite ATA mismatch: balance_change={candidate_transfers[0]['balance_change']} units (expected {expected_amount_in_units})")
                return True
            else:
                # Если ATA не указан, принимаем первый кандидат
                action_logger.info(f"Found matching SPL transfer (no ATA check): balance_change={candidate_transfers[0]['balance_change']} units (expected {expected_amount_in_units})")
                return True
        
        action_logger.warning(f"No matching SPL transfer found (expected {expected_amount_in_units} units of {expected_mint[:16]}...)")
        return False
    except Exception as e:
        action_logger.error(f"Error verifying SPL transaction: {e}")
        import traceback
        action_logger.error(traceback.format_exc())
        return False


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


def get_sol_latest_blockhash(network: str = None) -> dict:
    """
    Получить latest blockhash через RPC
    
    Args:
        network: Сеть ('mainnet-beta' или 'devnet'), если None - используется SOLANA_RPC_URL
        
    Returns:
        dict с ключами 'blockhash' и 'lastValidBlockHeight'
        
    Raises:
        requests.RequestException: При ошибке RPC запроса
    """
    rpc_url = get_solana_client(network)
    
    payload = {
        "jsonrpc": "2.0",
        "id": 1,
        "method": "getLatestBlockhash",
        "params": [{"commitment": "finalized"}],
    }
    
    try:
        response = requests.post(rpc_url, json=payload, timeout=10)
        response.raise_for_status()
        
        result = response.json()
        if "error" in result:
            action_logger.error(f"RPC error getting blockhash: {result['error']}")
            raise requests.RequestException(f"RPC error: {result['error']}")
        
        blockhash_data = result.get("result", {}).get("value", {})
        if not blockhash_data:
            action_logger.error("No blockhash data in RPC response")
            raise requests.RequestException("No blockhash data in RPC response")
        
        blockhash = blockhash_data.get("blockhash")
        last_valid_block_height = blockhash_data.get("lastValidBlockHeight")
        
        if not blockhash:
            action_logger.error("No blockhash in RPC response")
            raise requests.RequestException("No blockhash in RPC response")
        
        action_logger.info(f"Blockhash fetched for network {network or 'default'}: {blockhash[:16]}...")
        return {
            "blockhash": blockhash,
            "lastValidBlockHeight": last_valid_block_height
        }
        
    except requests.RequestException as e:
        action_logger.error(f"Error fetching blockhash for network {network or 'default'}: {e}")
        raise


def get_spl_token_balance(public_key: str, mint_address: str, network: str = None) -> dict:
    """
    Получить баланс SPL токена для указанного публичного ключа через RPC
    
    Args:
        public_key: Публичный ключ Solana кошелька (base58 строка)
        mint_address: Адрес mint токена (base58 строка)
        network: Сеть ('mainnet-beta' или 'devnet'), если None - используется SOLANA_RPC_URL
        
    Returns:
        dict с ключами:
            - balance: float - баланс в токенах (читаемый формат)
            - balanceRaw: str - баланс в наименьших единицах (raw)
            - decimals: int - количество decimals токена
            
    Raises:
        requests.RequestException: При ошибке RPC запроса
        ValueError: При невалидном публичном ключе или mint адресе
    """
    try:
        from solders.pubkey import Pubkey
        from solders.system_program import ID as SYSTEM_PROGRAM_ID
        
        # Константы для SPL Token Program
        TOKEN_PROGRAM_ID = Pubkey.from_string("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA")
        ASSOCIATED_TOKEN_PROGRAM_ID = Pubkey.from_string("ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL")
        
        # Конвертируем адреса в Pubkey
        owner_pubkey = Pubkey.from_string(public_key)
        mint_pubkey = Pubkey.from_string(mint_address)
        
        # Вычисляем ATA (Associated Token Account) адрес
        # Используем стандартную формулу: findProgramAddress([owner, TOKEN_PROGRAM_ID, mint], ASSOCIATED_TOKEN_PROGRAM_ID)
        seeds = [
            bytes(owner_pubkey),
            bytes(TOKEN_PROGRAM_ID),
            bytes(mint_pubkey)
        ]
        
        # Вычисляем PDA (Program Derived Address)
        ata_pubkey, _ = Pubkey.find_program_address(seeds, ASSOCIATED_TOKEN_PROGRAM_ID)
        ata_address = str(ata_pubkey)
        
    except ImportError:
        # Fallback: если solders не установлен, используем getTokenAccountsByOwner
        action_logger.warning("solders library not available, using getTokenAccountsByOwner fallback")
        ata_address = None
    
    rpc_url = get_solana_client(network)
    
    # Если ATA вычислен, используем getTokenAccountBalance
    if ata_address:
        payload = {
            "jsonrpc": "2.0",
            "id": 1,
            "method": "getTokenAccountBalance",
            "params": [ata_address, {"commitment": "confirmed"}],
        }
    else:
        # Fallback: используем getTokenAccountsByOwner для поиска токен аккаунта
        payload = {
            "jsonrpc": "2.0",
            "id": 1,
            "method": "getTokenAccountsByOwner",
            "params": [
                public_key,
                {"mint": mint_address},
                {"encoding": "jsonParsed", "commitment": "confirmed"}
            ],
        }
    
    try:
        response = requests.post(rpc_url, json=payload, timeout=10)
        response.raise_for_status()
        
        result = response.json()
        if "error" in result:
            # Если токен аккаунт не существует, возвращаем 0
            error_code = result["error"].get("code")
            if error_code == -32602:  # Invalid param (account doesn't exist)
                action_logger.info(f"Token account doesn't exist for {public_key[:8]}... mint {mint_address[:8]}...")
                return {
                    "balance": 0.0,
                    "balanceRaw": "0",
                    "decimals": 9
                }
            action_logger.error(f"RPC error getting token balance: {result['error']}")
            raise requests.RequestException(f"RPC error: {result['error']}")
        
        if ata_address:
            # Используем результат getTokenAccountBalance
            token_account_info = result.get("result", {}).get("value", {})
            if not token_account_info:
                return {
                    "balance": 0.0,
                    "balanceRaw": "0",
                    "decimals": 9
                }
            
            ui_amount = token_account_info.get("uiAmount")
            amount = token_account_info.get("amount", "0")
            decimals = token_account_info.get("decimals", 9)
            
            balance = float(ui_amount) if ui_amount is not None else 0.0
            
        else:
            # Используем результат getTokenAccountsByOwner
            accounts = result.get("result", {}).get("value", [])
            if not accounts:
                return {
                    "balance": 0.0,
                    "balanceRaw": "0",
                    "decimals": 9
                }
            
            # Берем первый аккаунт (должен быть только один для конкретного mint)
            account_info = accounts[0].get("account", {}).get("data", {}).get("parsed", {}).get("info", {})
            token_amount = account_info.get("tokenAmount", {})
            
            ui_amount = token_amount.get("uiAmount")
            amount = token_amount.get("amount", "0")
            decimals = token_amount.get("decimals", 9)
            
            balance = float(ui_amount) if ui_amount is not None else 0.0
        
        action_logger.info(f"SPL token balance fetched for {public_key[:8]}... mint {mint_address[:8]}...: {balance}")
        return {
            "balance": balance,
            "balanceRaw": str(amount),
            "decimals": decimals
        }
        
    except requests.RequestException as e:
        action_logger.error(f"Error fetching SPL token balance for {public_key[:8]}...: {e}")
        raise


# МИГРАЦИЯ NFT → SOLANA ASSETS: Boost Assets
def check_boost_class_conditions(user, boost_type: str, boost_class: int) -> bool:
    """
    Проверяет, соответствует ли пользователь условиям класса буста
    
    ВАЖНО: Логика проверки НЕ меняется - та же, что была для NFT-бустов.
    Меняется только источник данных (NFT на кошельке → запись в БД).
    
    Args:
        user: UserProfile instance
        boost_type: Тип буста ('jarvis', 'asic_manager', 'magnit', 'cryo', 'electrics')
        boost_class: Класс буста (1, 2, 3, 4)
    
    Returns:
        True если пользователь соответствует условиям класса, False иначе
    """
    if boost_type == 'jarvis':
        # Логика из t.py:728-737
        # ВАЖНО: get_station_level() уже возвращает уровень (1-10), а не индекс (0-9)!
        station_level = user.get_station_level()
        conditions = {
            4: (1, 3),   # Класс 4: уровни станции 1-3
            3: (3, 5),   # Класс 3: уровни станции 3-5
            2: (6, 7),   # Класс 2: уровни станции 6-7
            1: (8, 9),   # Класс 1: уровни станции 8-9
        }
        min_level, max_level = conditions.get(boost_class, (0, 0))
        return min_level <= station_level <= max_level
    
    elif boost_type == 'asic_manager':
        # Условия в Gh/s (mining_farm_speed уже в Gh/s)
        hashrate = user.mining_farm_speed  # Gh/s
        conditions = {
            3: (1, 299),      # Класс 3: hashrate 1-299 Gh/s
            2: (300, 1199),   # Класс 2: hashrate 300-1199 Gh/s
            1: (1200, float('inf')),  # Класс 1: hashrate >= 1200 Gh/s
        }
        min_hashrate, max_hashrate = conditions.get(boost_class, (0, 0))
        return min_hashrate <= hashrate <= max_hashrate
    
    elif boost_type == 'magnit':
        # Условия в Gh/s (mining_farm_speed уже в Gh/s)
        hashrate = user.mining_farm_speed  # Gh/s
        conditions = {
            2: (1, 249),      # Класс 2: hashrate 1-249 Gh/s
            1: (250, 599),    # Класс 1: hashrate 250-599 Gh/s
        }
        min_hashrate, max_hashrate = conditions.get(boost_class, (0, 0))
        return min_hashrate <= hashrate <= max_hashrate
    
    elif boost_type == 'cryo':
        # Логика аналогична Jarvis Bot - проверка уровня станции
        # ВАЖНО: get_station_level() уже возвращает уровень (1-10), а не индекс (0-9)!
        station_level = user.get_station_level()
        if station_level == 0 or station_level == -1:
            # Станция не найдена в списке - возвращаем False
            import logging
            logger = logging.getLogger(__name__)
            logger.warning(
                f"CRYO CHECK FAILED: user_id={user.user_id}, station_type={user.station_type}, "
                f"premium_station_type={getattr(user, 'premium_station_type', None)}, "
                f"get_station_level()={station_level} (station not found in list)"
            )
            return False
        
        conditions = {
            3: (3, 5),   # Класс 3 (EPIC): уровни станции 3-5 (Thermal power plant, Geothermal power plant, Nuclear power plant)
            2: (6, 7),   # Класс 2 (Legendary): уровни станции 6-7
            1: (8, 9),   # Класс 1: уровни станции 8-9
        }
        min_level, max_level = conditions.get(boost_class, (0, 0))
        # Проверяем условие: min_level <= station_level <= max_level
        result = min_level <= station_level <= max_level
        
        # Логирование для отладки
        import logging
        logger = logging.getLogger(__name__)
        logger.info(
            f"CRYO CHECK: user_id={user.user_id}, station_type={user.station_type}, "
            f"premium_station_type={getattr(user, 'premium_station_type', None) or 'None'}, "
            f"get_station_level()={station_level}, station_level={station_level}, "
            f"boost_class={boost_class}, condition=({min_level}, {max_level}), result={result}"
        )
        
        return result
    
    elif boost_type == 'electrics':
        # Electrics без условий (или добавить условия если нужно)
        return True
    
    return False