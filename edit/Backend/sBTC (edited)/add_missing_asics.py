#!/usr/bin/env python3
"""
Скрипт для начисления асиков пользователям, которые за них заплатили,
но транзакции были отклонены из-за проблемы с проверкой комиссии.
"""

import os
import sys
import django
import hashlib
import base58
import time
from decimal import Decimal

# Настройка Django
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'tonbtc.settings')
django.setup()

from core.models import UserProfile, SolanaPayment, UserAsset, NFTDatabase, asics_data
from django.utils import timezone


def add_missing_asic(tx_data):
    """
    Добавляет асик пользователю, создавая все необходимые записи
    как если бы транзакция прошла нормально.
    """
    signature = tx_data['signature']
    user_id = tx_data['user_id']
    asic_name = tx_data['asic_name']
    
    print(f"\n{'='*60}")
    print(f"Обработка транзакции: {signature[:16]}...")
    print(f"Пользователь: {user_id}")
    print(f"ASIC: {asic_name}")
    print(f"{'='*60}")
    
    # Проверяем, существует ли уже платеж
    existing_payment = SolanaPayment.objects.filter(signature=signature).first()
    if existing_payment:
        print(f"⚠️  Транзакция уже обработана! Payment ID: {existing_payment.id}")
        print(f"   Пользователь: {existing_payment.user.user_id}")
        print(f"   ASIC: {existing_payment.asic_name}")
        return False
    
    # Находим пользователя
    user_profile = UserProfile.objects.filter(user_id=user_id).first()
    if not user_profile:
        print(f"❌ Пользователь {user_id} не найден!")
        return False
    
    print(f"✓ Пользователь найден: {user_profile.username} (ID: {user_profile.user_id})")
    
    # Получаем данные ASIC из asics_data
    asic_info = None
    for name, info in asics_data.items():
        if name.lower() == asic_name.lower():
            asic_info = info
            break
    
    if not asic_info:
        print(f"❌ ASIC '{asic_name}' не найден в asics_data!")
        return False
    
    print(f"✓ ASIC найден в базе данных")
    
    # Извлекаем характеристики ASIC
    mining_speed_value = asic_info.get("mining_speed_tbtc", 0)
    consumption = asic_info.get("consumption_kw", 0)
    hashrate_value = asic_info.get("hash_rate", 0)
    rarity = asic_info.get("rarity", "Common")
    
    print(f"  - Hashrate: {hashrate_value} Mh/s")
    print(f"  - Consumption: {consumption} kW")
    print(f"  - Mining speed: {mining_speed_value} tBTC/день")
    print(f"  - Rarity: {rarity}")
    
    # Создаем запись о платеже
    print("\n1. Создание записи о платеже (SolanaPayment)...")
    payment = SolanaPayment.objects.create(
        user=user_profile,
        signature=signature,
        asic_name=asic_name,
        asic_index=tx_data.get('asic_index'),
        asic_price=tx_data['asic_price'],
        asic_data=tx_data.get('asic_data'),
        network=tx_data.get('network', 'mainnet-beta'),
        created_at=timezone.now()
    )
    print(f"   ✓ Payment создан: ID {payment.id}")
    
    # Генерируем уникальный хэш для ассета
    print("\n2. Генерация уникального хэша для ассета...")
    asset_hash = base58.b58encode(
        hashlib.sha256(f"{user_profile.user_id}_{signature}_{time.time()}".encode()).digest()
    ).decode()
    print(f"   ✓ Asset hash: {asset_hash[:16]}...")
    
    # Создаем внутренний ассет пользователя
    print("\n3. Создание внутреннего ассета (UserAsset)...")
    safe_metadata = {
        "mining_speed_tbtc": mining_speed_value,
        "consumption_kw": consumption,
        "hash_rate": hashrate_value,
        "rarity": rarity,
    }
    
    user_asset = UserAsset.objects.create(
        user=user_profile,
        asset_hash=asset_hash,
        asset_name=asic_name,
        status='success',
        payment=payment,
        metadata=safe_metadata,
    )
    print(f"   ✓ UserAsset создан: ID {user_asset.id}")
    
    # Создаем запись в NFTDatabase для совместимости с фронтендом
    print("\n4. Создание записи в NFTDatabase...")
    nft_db, created = NFTDatabase.objects.get_or_create(
        nft=asset_hash,
        defaults={
            'wallet': user_profile.ton_wallet if hasattr(user_profile, 'ton_wallet') and user_profile.ton_wallet else "",
            'hashrate': hashrate_value,
            'collection': 'solana_asic',
            'name': asic_name,
            'mining_speed_tbtc': mining_speed_value,
            'consumption_kw': consumption,
        }
    )
    if created:
        print(f"   ✓ NFTDatabase создана: ID {nft_db.id}")
    else:
        print(f"   ℹ️  NFTDatabase уже существует: ID {nft_db.id}")
    
    # Обновляем nft_string пользователя
    print("\n5. Обновление nft_string пользователя...")
    old_nft_string = user_profile.nft_string or ""
    if user_profile.nft_string:
        user_profile.nft_string += ";" + asset_hash
    else:
        user_profile.nft_string = asset_hash
    print(f"   ✓ nft_string обновлен (добавлен хэш: {asset_hash[:16]}...)")
    
    # Обновляем характеристики пользователя
    print("\n6. Обновление характеристик пользователя...")
    # hashrate в Mh/s, для mining_farm_speed нужны Gh/s (делим на 1000)
    mining_farm_speed_value = hashrate_value / 1000
    
    old_mining_speed = user_profile.total_mining_speed
    old_farm_consumption = user_profile.total_farm_consumption
    old_farm_speed = user_profile.mining_farm_speed
    
    user_profile.total_mining_speed += mining_farm_speed_value
    user_profile.total_farm_consumption += consumption
    user_profile.mining_farm_speed += mining_farm_speed_value
    
    user_profile.save(update_fields=['nft_string', 'total_mining_speed', 'total_farm_consumption', 'mining_farm_speed'])
    
    print(f"   ✓ Характеристики обновлены:")
    print(f"     - total_mining_speed: {old_mining_speed:.6f} → {user_profile.total_mining_speed:.6f} Gh/s")
    print(f"     - total_farm_consumption: {old_farm_consumption:.2f} → {user_profile.total_farm_consumption:.2f} kW")
    print(f"     - mining_farm_speed: {old_farm_speed:.6f} → {user_profile.mining_farm_speed:.6f} Gh/s")
    
    print(f"\n✅ Асик успешно добавлен пользователю {user_profile.user_id}!")
    print(f"   Payment ID: {payment.id}")
    print(f"   UserAsset ID: {user_asset.id}")
    print(f"   Asset Hash: {asset_hash}")
    
    return True


def main():
    """Основная функция"""
    
    # Данные транзакций из логов
    transactions = [
        {
            'signature': '5rMXf7aKAU8ebqsXdDeECEG455yxc2mPTqT2im4uS7DYDGXEAPb46VetkpXFGry6htJ1FGG4XZz3ehhKQnr1J5R3',
            'user_id': 170,
            'asic_name': 'ASIC S7+',
            'asic_price': Decimal('0.2'),
            'asic_index': 3,
            'asic_data': {'hash_rate': 1000, 'consumption': 10, 'speed': 2.5, 'rarity': 'Rare'},
            'network': 'mainnet-beta'
        },
        {
            'signature': '5Baa8WAcCcqap6EKujewN83Gu8ETo1irCGPV1eJjSyRySwcs46vR8tDA8W4RBSkL9bjLC8Ec5PfX5x353AwQa45W',
            'user_id': 134,
            'asic_name': 'ASIC S9+',
            'asic_price': Decimal('0.8'),
            'asic_index': None,
            'asic_data': {'hash_rate': 2500, 'consumption': 20, 'speed': 6.25, 'rarity': 'Rare'},
            'network': 'mainnet-beta'
        }
    ]
    
    print("="*60)
    print("СКРИПТ ДОБАВЛЕНИЯ АСИКОВ ПОЛЬЗОВАТЕЛЯМ")
    print("="*60)
    print(f"\nБудет обработано транзакций: {len(transactions)}\n")
    
    success_count = 0
    fail_count = 0
    
    for tx in transactions:
        try:
            if add_missing_asic(tx):
                success_count += 1
            else:
                fail_count += 1
        except Exception as e:
            print(f"\n❌ ОШИБКА при обработке транзакции {tx['signature'][:16]}...")
            print(f"   {str(e)}")
            import traceback
            traceback.print_exc()
            fail_count += 1
    
    print("\n" + "="*60)
    print("ИТОГИ")
    print("="*60)
    print(f"Успешно обработано: {success_count}")
    print(f"Ошибок/уже обработано: {fail_count}")
    print("="*60)


if __name__ == '__main__':
    main()

