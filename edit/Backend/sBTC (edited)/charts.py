import csv
from datetime import datetime
from django.utils import timezone
import os
import time
import traceback
import django
import logging
from pytonapi import Tonapi

import requests

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "tonbtc.settings")
django.setup()
from core.models import (
    AsicsCoefs,
    BoosterRefund,
    BoostAsset,
    BufferTransaction,
    GlobalStats,
    NFTDatabase,
    Notification,
    StationLevelStat,
    StationNFTOwner,
    UserProfile,
    NFTRentalAgreement,
)
from core.utils import check_boost_class_conditions

tonapi = Tonapi(
    api_key="AHNKO56KDTDIYGIAAAAKPVWGBLOQ2J4Z6W4ZYIP35GPCI6BSG647XSPXK6YEJHY4MTVHRFA"
)

from django.db.models import F, Sum
from django.utils import timezone
from core.models import UserProfile, ChartData
from datetime import date
from django.db.models import Q


def get_gecko(path):
    url = f"https://api.geckoterminal.com/api/{path}"

    try:
        headers = {
            'Accept': 'application/json',
        }
        response = requests.get(url, headers=headers)
        return response.json()

    except Exception as e:
        pass

def get_tbtc_remaining():
    # Адрес главного трежери-гаманця tBTC
    resp = tonapi.accounts.get_jetton_balance("0:15e23c5949c7ecff3b8b8dec9f641e4a9dd974d75738912181103bfd0787f27a", "0:4ea81880ad1e391949627f1773678d196a1755863b54ec68d8fa556daabb87bd")
    return int(resp.balance) / 10**4

def get_tbtc_staking():
    # Адрес главного трежери-гаманця tBTC
    resp = tonapi.accounts.get_jetton_balance("0:5e925265b4d72e8c61ce308ff226c0102892f147841fcc0aa9f56bb5469d58f5", "0:4ea81880ad1e391949627f1773678d196a1755863b54ec68d8fa556daabb87bd")
    return int(resp.balance) / 10**4

def get_sbtc_price():
    """Получает цену sBTC в USD из DEXScreener API"""
    try:
        # Pair address: 4pwynfhs4ucnsae4sozpl5xmdqnl7untcqangf2nnrtj
        url = "https://api.dexscreener.com/latest/dex/pairs/solana/4pwynfhs4ucnsae4sozpl5xmdqnl7untcqangf2nnrtj"
        headers = {'Accept': 'application/json'}
        response = requests.get(url, headers=headers, timeout=10)
        if response.status_code == 200:
            data = response.json()
            pair = data.get("pairs", [{}])[0]
            price = pair.get("priceUsd")
            if price:
                return float(price)
    except Exception as e:
        logging.error(f"Error fetching sBTC price from DEXScreener: {e}")
    return None

def get_kw_price():
    """Получает цену kW в USD из DEXScreener API"""
    try:
        # Pair address: dw4ulkpb3tvrfuuynvainmzyck85c4zlffaievxuduxf
        url = "https://api.dexscreener.com/latest/dex/pairs/solana/dw4ulkpb3tvrfuuynvainmzyck85c4zlffaievxuduxf"
        headers = {'Accept': 'application/json'}
        response = requests.get(url, headers=headers, timeout=10)
        if response.status_code == 200:
            data = response.json()
            pair = data.get("pairs", [{}])[0]
            price = pair.get("priceUsd")
            if price:
                # Цена из DEXScreener - за 1 kW, сохраняем цену за 1000 kW
                return float(price) * 1000
    except Exception as e:
        logging.error(f"Error fetching kW price from DEXScreener: {e}")
    return None

from django.db import transaction

def get_trans(addr):
    return tonapi.blockchain.get_account_transactions(account_id=addr, limit=100)

def add_chart_burnt(value: float):
    today = timezone.now().date()
    with transaction.atomic():
        if ChartData.objects.filter(date=today, chart_type="energy_burned").first():
            ChartData.objects.filter(date=today, chart_type="energy_burned").update(value=F("value") + value)
        else:
            ChartData.objects.create(date=today, chart_type="energy_burned", value=value)
            

def main():
    today = timezone.now().date()
    now = timezone.now()

    # Получаем пользователей с активным Jarvis из BoostAsset (вечные бусты)
    users_with_jarvis_from_db = set()
    boost_assets = BoostAsset.objects.filter(
        boost_type='jarvis',
        status='success',
        is_enabled=True
    ).select_related('user')
    
    for asset in boost_assets:
        # Проверяем условия класса (та же логика, что была для NFT)
        if check_boost_class_conditions(asset.user, 'jarvis', asset.boost_class):
            users_with_jarvis_from_db.add(asset.user_id)
    
    # Получаем пользователей с временным Jarvis (jarvis_expires)
    users_with_temporary_jarvis = set(
        UserProfile.objects.filter(
            Q(jarvis_expires__gt=now)
            & Q(jarvis_expires__isnull=False)
            & ~Q(jarvis_expires__year=2100)  # Исключаем вечные бусты (год 2100)
        ).values_list('id', flat=True)
    )
    
    # Объединяем оба списка
    all_users_with_jarvis = users_with_jarvis_from_db | users_with_temporary_jarvis
    
    # Подсчитываем генерацию для всех пользователей:
    # 1. Станции, которые еще не заполнены (storage < limit)
    # 2. Станции с активным Jarvis (даже если заполнены)
    # 3. Премиальные станции (работают независимо от building_until)
    total_generation = (
        UserProfile.objects.filter(
            Q(storage__lt=F("storage_limit"))  # Станція ще не заповнена
            | (
                Q(id__in=all_users_with_jarvis)
                & (Q(building_until__lt=now) | Q(building_until__isnull=True))
            )
            | Q(premium_station_type__isnull=False) & ~Q(premium_station_type="")  # Премиальные станции работают всегда
        ).aggregate(total=Sum(F("generation_rate") * F("power") / 100))
    )["total"] or 0

    ChartData.objects.update_or_create(
        chart_type="station_power",
        date=today,
        defaults={"value": total_generation},
    )
    
    # Подсчитываем общий активный хешрейт асиков
    # Логика идентична get_total_active_asic_hashrate() из views.py
    mining_user_ids = UserProfile.objects.filter(is_mining=True).values_list("id", flat=True)
    total_hashrate = (
        NFTRentalAgreement.objects.filter(renter_id__in=mining_user_ids).aggregate(
            total=Sum("hashrate")
        )["total"]
        or 0
    )
    total_hashrate_minus = (
        NFTRentalAgreement.objects.filter(owner_id__in=mining_user_ids).aggregate(
            total=Sum("hashrate")
        )["total"]
        or 0
    )
    total_active_asic_hashrate = (
        total_hashrate / 1000
        - total_hashrate_minus / 1000
        + (
            UserProfile.objects.filter(is_mining=True).aggregate(
                total=Sum("mining_farm_speed")
            )["total"]
            or 0
        )
    )
    
    ChartData.objects.update_or_create(
        chart_type="network_hashrate",
        date=today,
        defaults={"value": total_active_asic_hashrate},
    )
    
    ChartData.objects.update_or_create(
        chart_type="active_stations",
        date=today,
        defaults={"value": UserProfile.objects.filter(
            Q(storage__lt=F("storage_limit"))  # Станція ще не заповнена
            | (
                Q(id__in=all_users_with_jarvis)
                & (Q(building_until__lt=now) | Q(building_until__isnull=True))
            )
            | Q(premium_station_type__isnull=False) & ~Q(premium_station_type="")  # Премиальные станции работают всегда
        ).count()},
        )
    
    ChartData.objects.update_or_create(
        chart_type="active_asics",
        date=today,
        defaults={
            "value": UserProfile.objects
        .filter(
            ton_wallet__isnull=False,
            ton_wallet__gt="",
            is_mining=True
        )
        .aggregate(total=Sum("nft_count"))["total"] or 0
        },
    )
    
    # Обновление цен с обработкой ошибок
    # Обновление цены kW из DEXScreener API
    try:
        kw_price = get_kw_price()
        if kw_price and kw_price > 0:
            ChartData.objects.update_or_create(
                chart_type="kw_price",
                date=today,
                defaults={"value": kw_price},
            )
        else:
            logging.warning("Failed to get kW price from DEXScreener, skipping kw_price update")
    except Exception as e:
        logging.error(f"Error updating kw_price: {e}")
        traceback.print_exc()
    
    # Обновление цены sBTC из DEXScreener API
    try:
        sbtc_price = get_sbtc_price()
        if sbtc_price and sbtc_price > 0:
            ChartData.objects.update_or_create(
                chart_type="tbtc_price",
                date=today,
                defaults={"value": sbtc_price},
            )
        else:
            logging.warning("Failed to get sBTC price from DEXScreener, skipping tbtc_price update")
    except Exception as e:
        logging.error(f"Error updating tbtc_price (sBTC): {e}")
        traceback.print_exc()

    try:
        ChartData.objects.update_or_create(
            chart_type="tbtc_remaining",
            date=today,
            defaults={"value": get_tbtc_remaining()},
        )
    except Exception as e:
        logging.error(f"Error updating tbtc_remaining: {e}")
        traceback.print_exc()

    try:
        ChartData.objects.update_or_create(
            chart_type="tbtc_staked",
            date=today,
            defaults={"value": get_tbtc_staking()},
        )
    except Exception as e:
        logging.error(f"Error updating tbtc_staked: {e}")
        traceback.print_exc()
    
    transactions = get_trans(
        "UQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAJKZ"
    )

    for tx in transactions.transactions:
        try:
            buffer_tx = BufferTransaction.objects.get(tx_hash=tx.hash)
        except BufferTransaction.DoesNotExist:
            if tx.in_msg.decoded_body is None:
                continue
            sender = tx.in_msg.decoded_body.get("sender")
            amount = tx.in_msg.decoded_body.get("amount")
            if sender is None:
                continue
            if (
                tx.in_msg.source.address.root
                != "0:209a346dc1b4b4115593b0dfa9a33d0c2435115499033a99b788fa5924426e1c"
            ):
                continue
            
            add_chart_burnt(float(amount) / 1000000000)
            # logger.info(f"{datetime.now()} | !! valid trans {sender} {amount}")
            # logger.info(tx)
            # with transaction.atomic():
            #     user = (
            #         UserProfile.objects.select_for_update()
            #         .filter(ton_wallet=sender)
            #         .first()
            #     )
            #     if user is None:
            #         continue
            #     logger.info(
            #         f"{datetime.now()} | !!! found trans {user.user_id} +{(float(amount) / 1000000000)} kw"
            #     )
            #     BufferTransaction.objects.create(
            #         tx_hash=tx.hash, address=sender, success=True
            #     )
            #     logger.info(
            #         f"{datetime.now()} | USER {user.user_id} BALANCE BEFORE: {user.kw_wallet}"
            #     )
            #     UserProfile.objects.select_for_update().filter(
            #         ton_wallet=sender
            #     ).update(kw_wallet=F("kw_wallet") + (float(amount) / 1000000000))
            # user = UserProfile.objects.filter(ton_wallet=sender).first()
            # logger.info(
            #     f"{datetime.now()} | USER {user.user_id} BALANCE AFTER: {user.kw_wallet}"
            # )
        except Exception:
            traceback.print_exc()
            # logger.exception("trans error")

    # ADMIN CHARTS
    GlobalStats.objects.update_or_create(
        defaults={
            "total_energy": UserProfile.objects.aggregate(total=Sum("energy"))["total"] or 0,
            "total_kw": UserProfile.objects.aggregate(total=Sum("kw_wallet"))["total"] or 0,
            "total_tbtc": UserProfile.objects.aggregate(total=Sum("tbtc_wallet"))["total"] or 0,
            "total_unclaimed_tbtc": UserProfile.objects.aggregate(total=Sum("mined_tokens_balance"))["total"] or 0,
            "total_ref_kw": UserProfile.objects.aggregate(total=Sum("bonus_kw_level_1") + Sum("bonus_kw_level_2"))["total"] or 0,
            "total_ref_tbtc_mining": UserProfile.objects.aggregate(total=Sum("bonus_tbtc_level_1") + Sum("bonus_tbtc_level_2"))["total"] or 0,
            "total_ref_tbtc_staking": UserProfile.objects.aggregate(total=Sum("bonus_invest_level_1") + Sum("bonus_invest_level_2"))["total"] or 0,
            "total_mining_speed": UserProfile.objects.aggregate(total=Sum("mining_farm_speed"))["total"] or 0,
            "actual_mining_speed": UserProfile.objects.filter(is_mining=True).aggregate(total=Sum("mining_farm_speed"))["total"] or 0,
            "connected_asics": (UserProfile.objects.aggregate(total=Sum("nft_count"))["total"] or 0),
            "mining_asics": (UserProfile.objects.filter(is_mining=True).aggregate(total=Sum("nft_count"))["total"] or 0),
            "setup_asics": (UserProfile.objects.filter(is_mining=False).aggregate(total=Sum("nft_count"))["total"] or 0),
        }
    )
    
    STATION_LEVELS = [
        "Boiler house",
        "Coal power plant",
        "Thermal power plant",
        "Geothermal power plant",
        "Nuclear power plant",
        "Thermonuclear power plant",
        "Dyson Sphere",
        "Neutron star",
        "Antimatter",
        "Galactic core",
    ]
    
    counts = {}
    for station_level in range(1, 11):
        for generation_level in range(1, 4):
            key = f"count_{station_level}_{generation_level}"
            counts[key] = UserProfile.objects.filter(
                station_type=STATION_LEVELS[station_level - 1],
                generation_level=generation_level
            ).count()

    StationLevelStat.objects.update_or_create(
        defaults=counts
    )
    
    print("UPD CHARTS", timezone.now())



if __name__ == "__main__":
    import asyncio

    while True:
        try:
            main()
            # time.sleep(1)
        except Exception:
            traceback.print_exc()

        time.sleep(5)
