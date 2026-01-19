import decimal

# import logging
import math
from datetime import datetime
import traceback
import hashlib
import base58
import time

from aiogram.types import user
from amqp import NotAllowed
import django
import django.http

# Create your views here.
import django_filters
from django.conf import settings
from django.core.cache import cache
from django.shortcuts import render
from rest_framework.viewsets import ReadOnlyModelViewSet

from core.utils import add_chart_kw, verify_signature, is_signature_confirmed, get_solana_client, verify_transaction_amount, verify_spl_transaction_amount, detect_transaction_network, get_sol_balance, get_sol_latest_blockhash, check_boost_class_conditions, get_spl_token_balance
from tasks.models import Booster
from tasks.serializers import UserStakingSerializer

from .models import (  # Import the Notification model
    AutoWithdrawalRequest,
    ChartData,
    EmailSubscription,  # Email subscriptions model
    EngineerConfig,
    GlobalSpendStats,
    HashrateInfo,
    MiningStats,
    NFTDatabase,
    NFTRentalAgreement,
    NFTRentalConfig,
    Notification,
    OrbitalOwner,
    RepairPowerStationConfig,
    RoadmapItem,
    SpecialAsicStaking,
    StakingPeriodConfig,
    GradationConfig,
    StationNFTOwner,
    StationUpgradeCode,  # Коды для перехода между типами станций
    StationUpgradeSolPayment,  # SOL платежи для пропуска кода улучшения станции
    STATION_CODE_REGEX,
    TimedUserNFT,
    UserBurnedTBTC,
    UserStaking,
    WalletInfo,
    WithdrawalConfig,
    add_kw_commission,
    add_mining_commission,
    add_tbtc_commission,
    SolanaPayment,  # МИГРАЦИЯ NFT → SOLANA ASSETS
    UserAsset,  # МИГРАЦИЯ NFT → SOLANA ASSETS
    BoostAsset,  # МИГРАЦИЯ NFT → SOLANA ASSETS: Boost Assets
    BoostAssetConfig,  # МИГРАЦИЯ NFT → SOLANA ASSETS: Boost Assets
    premium_stations_data,  # Премиальные станции
    WalletTopupExchangeRate,  # Пополнение кошелька
    WalletTopup,  # Пополнение кошелька
    SolanaNetworkSettings,  # Настройки сети Solana
)
from .serializers import (
    GradationConfigSerializer,
    NFTRentalAgreementSerializer,
    TimedUserNFTSerializer,  # Import the NFTRentalAgreement serializer
    WalletInfoSerializer
)
from .serializers import NotificationSerializer  # Import the Notification serializer
from .serializers import (
    AsicPurchaseSerializer,  # МИГРАЦИЯ NFT → SOLANA ASSETS
    BoostPurchaseSerializer,  # МИГРАЦИЯ NFT → SOLANA ASSETS: Boost Assets
    PremiumStationPurchaseSerializer,  # Премиальные станции (Solana)
    StationUpgradeSolPaymentSerializer,  # Оплата пропуска кода улучшения станции через Solana
    EngineerConfigSerializer,
    HashrateInfoSerializer,
    NFTRentalConfigSerializer,
    RoadmapItemSerializer,
    StakingPeriodConfigSerializer,
    WithdrawConfigSerializer,
    UserBurnedTBTCSerializer,  # Import the missing serializer
    SolBalanceRequestSerializer,  # API для получения баланса SOL
    SPLBalanceRequestSerializer,  # API для получения баланса SPL токенов
    SolBlockhashRequestSerializer,  # API для получения blockhash
    WalletTopupHistorySerializer,
    InappTopupSerializer,
    WithdrawalHistorySerializer,
)


class RoadmapItemViewSet(ReadOnlyModelViewSet):
    queryset = RoadmapItem.objects.all().order_by("order")  # Сортування за order
    serializer_class = RoadmapItemSerializer


import random
from datetime import timedelta

from asgiref.sync import async_to_sync
from django.utils import timezone
from drf_yasg import openapi
from drf_yasg.utils import swagger_auto_schema
from rest_framework import serializers, status
from rest_framework.exceptions import NotAuthenticated, NotFound, PermissionDenied
from rest_framework.response import Response
from rest_framework.views import APIView

from shared import setup_logger
from tgbot.utils import parse_init_data

from .models import MintRequest  # New import
from .models import NFTStation  # New import
from .models import OverheatConfig  # New import
from .models import StationRollbackLog  # New import
from .models import UserActionLog  # New import
from .models import (
    BoostAsset,
    BufferTransaction,
    GenPowerStationConfig,
    StoragePowerStationConfig,
    UserProfile,
    WithdrawalRequest,
)
from .serializers import NFTStationSerializer  # New import
from .serializers import StationRollbackLogSerializer  # New import
from .serializers import UserActionLogSerializer  # New import
from .serializers import UserProfileSerializer, WithdrawalRequestSerializer

# import sentry_sdk

action_logger = setup_logger()
# def setup_logger2222(log_file="logs/debug.log"):
#     """Sets up a logger that logs to a single file."""
#     logger = logging.getLogger("debugdebug")
#     logger.setLevel(logging.DEBUG)

#     # Create file handler
#     file_handler = logging.FileHandler(log_file)
#     file_handler.setLevel(logging.DEBUG)

#     # Create formatter and add it to the handler
#     formatter = logging.Formatter(
#         "%(asctime)s - %(name)s - %(levelname)s - %(message)s"
#     )
#     file_handler.setFormatter(formatter)

#     # Avoid adding handlers multiple times
#     if not logger.handlers:
#         logger.addHandler(file_handler)

#     return logger

# loger222 = setup_logger2222("logs/debug.log")

from rest_framework.exceptions import AuthenticationFailed
import jwt
from functools import wraps


def sanitize_signature(signature: str) -> str:
    """Очистить и провалидировать base58 подпись (защита от скрытых Unicode)."""
    if not signature or not isinstance(signature, str):
        raise ValueError("Signature is empty")
    normalized = signature.strip()
    try:
        base58.b58decode(normalized)
    except Exception:
        raise ValueError("Invalid base58 signature")
    return normalized


# x-custom-token: dasdasdasdasd
def require_auth(view_func):
    @wraps(view_func)
    def wrapper(self, request, *args, **kwargs):
        token = request.headers.get("Authorization")
        token = token.split("Bearer ")[-1] if token else None
        
        if not token:
            raise AuthenticationFailed("Missing or invalid token")

        try:
            payload = jwt.decode(token, settings.SECRET_KEY, algorithms=["HS256"])
        except jwt.ExpiredSignatureError:
            raise AuthenticationFailed("Token has expired")
        except jwt.InvalidTokenError:
            raise AuthenticationFailed("Invalid token")

        user_id = int(payload.get("user_id"))
        if not user_id:
            raise AuthenticationFailed("Invalid token payload")

        try:
            user = UserProfile.objects.get(user_id=user_id)
        except UserProfile.DoesNotExist:
            raise AuthenticationFailed("User not found")

        if user.blocked:
            from django.http import JsonResponse
            return JsonResponse({"error": "User is blocked"}, status=400)

        # inject user_profile and user_id into request
        request.user_profile = user
        request.user_id = user_id

        return view_func(self, request, *args, **kwargs)

    return wrapper


def require_auth_tg(view_func):
    def wrapper(self, request, *args, **kwargs):
        # return NotAllowed()
        
        data = request.headers.get("X-Custom-Token")

        init_data = parse_init_data(settings.BOT_TOKEN, data)

        if not init_data:
            raise NotAuthenticated("Invalid or missing token.")

        request.init_data = init_data
        user_id = init_data["user"]["id"]
        # if user_id == 678886913:
        #     user_id = 5100403147
        request.user_id = user_id
        try:
            user = UserProfile.objects.get(user_id=user_id)
            UserProfile.objects.filter(user_id=user_id).update(
                first_name=init_data["user"]["first_name"],
                username=init_data["user"].get("username", None),
            )
        except UserProfile.DoesNotExist:
            user = UserProfile.objects.create(
                user_id=user_id,
                first_name=init_data["user"]["first_name"],
                username=init_data["user"].get("username", None),
                ton_wallet="",  # Initialize with an empty string or appropriate default value
            )
            user.storage_limit = StoragePowerStationConfig.objects.get(
                station_type=user.station_type, level=user.storage_level
            ).storage_limit
            user.generation_rate = GenPowerStationConfig.objects.get(
                station_type=user.station_type, level=user.generation_level
            ).generation_rate
            user.kw_per_tap = EngineerConfig.objects.get(
                level=user.engineer_level
            ).tap_power
            user.save()

            try:
                code = init_data["start_param"]
                if code and code.startswith("ref_id"):
                    ref_id = int(code.replace("ref_id", ""))
                    referrer = UserProfile.objects.filter(user_id=ref_id).first()
                    if referrer is not None:
                        UserProfile.objects.filter(user_id=user_id).update(
                            referrer=referrer,
                            referrer_level_2=referrer.referrer,
                        )
            except Exception as e:
                action_logger.exception(f"startapp data {user_id}")

        user.refresh_from_db()
        request.user_profile = user

        if user.blocked:
            return django.http.JsonResponse({"error": "User is blocked"}, status=400)

        return view_func(self, request, *args, **kwargs)

    return wrapper


from django.db.models import F
from rest_framework.decorators import api_view, throttle_classes

# class UserProfileThrottle(SimpleRateThrottle):
#     """
#     Limits the rate of API calls that may be made by a given user.

#     The user id will be used as a unique cache key if the user is
#     authenticated.  For anonymous requests, the IP address of the request will
#     be used.
#     """

#     scope = "tap"
#     rate = "1/s"

#     def get_cache_key(self, request, view):
#         ident = request.user_profile.user_id

#         return self.cache_format % {"scope": self.scope, "ident": ident}


overheat_hours_by_type = {
    "Thermal power plant": 4,  # station #3
    "Geothermal power plant": 2,  # station #4
    "Nuclear power plant": 2,  # station #5
    "Thermonuclear power plant": 1,  # station #6
    "Dyson Sphere": 1,  # station #7
}

# from rest_framework.throttling import SimpleRateThrottle

# class TapEnergyThrottle(SimpleRateThrottle):
#     rate = '2/minute'
    
#     def get_cache_key(self, request, view):
#         ident = getattr(request, 'user_id', None)
#         if ident is None:
#             return None
#         return self.cache_format % {
#             'scope': self.scope,
#             'ident': ident
#         }

class TapEnergyView(APIView):
    # def get_throttles(self):
    #     return [TapEnergyThrottle()]
    
    @swagger_auto_schema(
        tags=["station"],
        operation_description="Додає енергії за один тап",
        responses={
            200: openapi.Response(
                description="Успішне оновлення енергії",
                examples={
                    "application/json": {
                        "message": "Energy updated",
                        "energy_added": 0.1,
                        "total_energy": 10.5,
                    }
                },
            ),
            400: "Неправильні дані або користувача не знайдено",
        },
    )
    @require_auth
    def post(self, request):
        # self.check_throttles(request)
        user_id = request.user_profile.user_id
        # if user_id==678886913:
        #     loger222.info(f"tap {user_id}")

        last_tap_time = cache.get(f"last_tap_time_{user_id}")

        if last_tap_time and (timezone.now() - last_tap_time).total_seconds() < 0.15:
            return Response(
                {"error": "Taps are too frequent. Please wait a moment."},
                status=status.HTTP_429_TOO_MANY_REQUESTS,
            )

        user_profile: UserProfile = request.user_profile
        cache.set(f"last_tap_time_{user_id}", timezone.now(), timeout=1)

        # МИГРАЦИЯ NFT → SOLANA ASSETS: Используем get_active_boosts() вместо проверки jarvis_expires
        # Проверяем как вечные бусты из БД, так и временные
        active_boosts = user_profile.get_active_boosts()
        if 'jarvis' in active_boosts:
            return Response(
                {"error": "Jarvis is active. Please wait until it expires."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if user_profile.is_building():
            return Response({"error": "Station is under construction"})

        if WalletInfo.objects.filter(user=user_profile, wallet=user_profile.ton_wallet, block_until__gt=timezone.now()).exists():
            return Response({"error": "Wallet is blocked until cooldown period ends."})

        orbital_nft = user_profile.current_station_nft
        if orbital_nft:
            orbital_owner = OrbitalOwner.objects.filter(nft_address=orbital_nft).first()
            if orbital_owner is not None and orbital_owner.user.user_id != user_profile.user_id:
                UserProfile.objects.filter(
                    user_id=orbital_owner.user.user_id
                ).update(orbital_first_owner=False, orbital_is_blue=False)
                orbital_owner.user.refresh_from_db()
                orbital_owner.user.check_storage_generation()

        overheat_config = OverheatConfig.objects.first() or OverheatConfig(
            taps_before_power_reduction=5,
            power_reduction_percentage=1,
            min_duration=15,
            max_duration=300,
        )
        try:
            # OVERHEAT
            if user_profile.overheated_until:
                if user_profile.tap_count_since_overheat >= (
                    overheat_config.taps_before_power_reduction
                ):
                    UserProfile.objects.filter(
                        user_id=request.user_profile.user_id
                    ).update(
                        tap_count_since_overheat=F("tap_count_since_overheat") + 1,
                        power=F("power") - overheat_config.power_reduction_percentage,
                    )
                    UserProfile.objects.filter(
                        user_id=request.user_profile.user_id, power__lt=0
                    ).update(power=0)
                else:
                    UserProfile.objects.filter(
                        user_id=request.user_profile.user_id
                    ).update(
                        tap_count_since_overheat=F("tap_count_since_overheat") + 1,
                    )
                user_profile.refresh_from_db()
                return Response(
                    {
                        "message": "Station is overheated. Please wait until it cools down.",
                        "overheated_until": user_profile.overheated_until,
                        "total_energy": user_profile.energy,
                        "power": user_profile.power,
                        "storage": user_profile.storage,
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )
            # END OVERHEAT
            
            user_profile.check_storage_generation()

            real_engs = user_profile.get_real_engs()
            kw_per_tap = EngineerConfig.objects.get(level=real_engs).tap_power
            tapped_kw = (
                kw_per_tap * user_profile.sbt_get_tap_power_bonus()
            )
            if kw_per_tap > user_profile.storage:
                tapped_kw = user_profile.storage

            if tapped_kw <= 0:
                return Response(
                    {"error": "Not enough energy in storage"},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            # withdraw_config = WithdrawalConfig.objects.first() or None
            # tap_power_config = getattr(withdraw_config, "tap_power", 0.5)
            final_power_minus = (
                tapped_kw / F("generation_rate") / 2 * user_profile.sbt_get_power()
            )
            GlobalSpendStats.objects.update(
                total_energy_accumulated=F("total_energy_accumulated") + tapped_kw
            )
            UserProfile.objects.filter(user_id=request.user_profile.user_id).update(
                energy=F("energy") + tapped_kw,
                tap_count=F("tap_count") + 1,
                storage=F("storage") - tapped_kw,
                power=F("power") - final_power_minus,
                overheat_energy_collected=F("overheat_energy_collected") + tapped_kw,
            )
            UserProfile.objects.filter(
                user_id=request.user_profile.user_id, power__lt=0
            ).update(power=0)
            WalletInfo.objects.filter(user=user_profile, wallet=user_profile.ton_wallet).update(kw_amount=F("kw_amount") + tapped_kw)
            add_chart_kw(tapped_kw)
            user_profile = UserProfile.objects.get(user_id=request.user_profile.user_id)
            try:
                if user_profile.referrer:
                    UserProfile.objects.filter(
                        user_id=user_profile.referrer.user_id
                    ).update(bonus_kw_level_1=F("bonus_kw_level_1") + tapped_kw * 0.1)

                    UserProfile.objects.filter(user_id=user_profile.user_id).update(
                        bring_bonus_kw_level_1=F("bring_bonus_kw_level_1")
                        + tapped_kw * 0.1
                    )

                    if user_profile.referrer_level_2:
                        UserProfile.objects.filter(
                            user_id=user_profile.referrer_level_2.user_id
                        ).update(
                            bonus_kw_level_2=F("bonus_kw_level_2") + tapped_kw * 0.05
                        )

                        UserProfile.objects.filter(
                            user_id=user_profile.referrer.user_id
                        ).update(
                            bring_bonus_kw_level_2=F("bring_bonus_kw_level_2")
                            + tapped_kw * 0.05
                        )

            except Exception as e:
                pass

            user_profile.refresh_from_db()
            needed_hours = overheat_hours_by_type.get(user_profile.station_type, None)
            
            # МИГРАЦИЯ NFT → SOLANA ASSETS: Используем get_active_boosts() вместо проверки cryo_expires
            # ЛОГИКА ПЕРЕГРЕВА НЕ МЕНЯЕТСЯ - меняется только способ проверки наличия буста
            active_boosts = user_profile.get_active_boosts()
            is_cryo_active = 'cryo' in active_boosts  # Проверка БД вместо проверки NFT на кошельке
            
            if needed_hours and not is_cryo_active:
                if user_profile.was_overheated:
                    if (
                        user_profile.overheat_energy_collected
                        >= float(user_profile.generation_rate) * needed_hours
                    ):
                        UserProfile.objects.filter(
                            user_id=request.user_profile.user_id
                        ).update(
                            was_overheated=False,
                            overheat_energy_collected=0,
                            overheat_goal=None,
                        )
                else:
                    if user_profile.overheat_goal is None:
                        UserProfile.objects.filter(
                            user_id=request.user_profile.user_id
                        ).update(
                            overheat_goal=random.uniform(
                                0,
                                float(user_profile.generation_rate)
                                * needed_hours
                                * float(user_profile.power / 100),
                            )
                        )
                    user_profile.refresh_from_db()
                    if (
                        user_profile.overheat_energy_collected
                        >= user_profile.overheat_goal
                    ):
                        duration = random.randint(
                            overheat_config.min_duration, overheat_config.max_duration
                        )
                        UserProfile.objects.filter(
                            user_id=request.user_profile.user_id
                        ).update(
                            overheated_until=timezone.now()
                            + timedelta(seconds=duration),
                            was_overheated=True,
                        )

            user_profile.refresh_from_db()
            return Response(
                {
                    "message": "Energy updated",
                    "energy_added": tapped_kw,
                    "total_energy": user_profile.energy,
                    "power": user_profile.power,
                    "storage": user_profile.storage,
                    "overheated_until": user_profile.overheated_until,
                },
                status=status.HTTP_200_OK,
            )
        except Exception as e:
            return Response({"error": str(e)}, status=status.HTTP_400_BAD_REQUEST)


# class UpgradeStationView(APIView):
#     @swagger_auto_schema(
#         operation_description="Покращення станції користувача",
#         request_body=openapi.Schema(
#             type=openapi.TYPE_OBJECT,
#             required=["user_id"],
#             properties={
#                 "user_id": openapi.Schema(type=openapi.TYPE_INTEGER),
#             },
#         ),
#     )
#     def post(self, request):
#         user_id = request.data["user_id"]
#         try:
#             user_profile = UserProfile.objects.get(user_id=user_id)
#             if user_profile.level < 3:
#                 next_level = user_profile.level + 1
#                 config = PowerStationConfig.objects.get(
#                     station_type=user_profile.station_type, level=next_level
#                 )

#                 if user_profile.energy >= config.price_kw:
#                     user_profile.level = next_level
#                     user_profile.storage_limit = config.storage_limit
#                     user_profile.generation_rate = config.generation_rate
#                     user_profile.energy -= config.price_kw
#                     user_profile.save()
#                     return Response(
#                         {"message": "Station upgraded successfully"}, status=200
#                     )
#                 else:
#                     return Response({"error": "Not enough kW for upgrade"}, status=400)
#             else:
#                 return Response({"error": "Maximum level reached"}, status=400)
#         except UserProfile.DoesNotExist:
#             return Response({"error": "User not found"}, status=404)


from .serializers import (
    GenPowerStationConfigSerializer,
    RepairPowerStationConfigSerializer,
    StoragePowerStationConfigSerializer,
)


class PowerStationConfigView(APIView):
    @swagger_auto_schema(
        tags=["station", "config"],
        operation_description="Отримати дані по конфігураціям станцій",
    )
    @require_auth
    def get(self, request):
        gen_configs = GenPowerStationConfigSerializer(
            GenPowerStationConfig.objects.all(), many=True
        )
        storage_configs = StoragePowerStationConfigSerializer(
            StoragePowerStationConfig.objects.all(), many=True
        )
        repair_configs = RepairPowerStationConfigSerializer(
            RepairPowerStationConfig.objects.all(), many=True
        )
        eng_configs = EngineerConfigSerializer(EngineerConfig.objects.all(), many=True)
        return Response(
            {
                "gen_configs": gen_configs.data,
                "storage_configs": storage_configs.data,
                "repair_configs": repair_configs.data,
                "eng_configs": eng_configs.data,
                "withdraw_config": WithdrawConfigSerializer(
                    WithdrawalConfig.objects.first()
                ).data,
                "rental_config": NFTRentalConfigSerializer(
                    NFTRentalConfig.objects.first()
                ).data,
                "gradation_config": GradationConfigSerializer(
                    GradationConfig.objects.all(), many=True
                ).data,
            },
            status=status.HTTP_200_OK,
        )


class RepairPowerStationConfigView(APIView):
    @swagger_auto_schema(
        tags=["station", "config"],
        operation_description="Отримати дані по конфігураціям станцій",
        responses={200: RepairPowerStationConfigSerializer(many=True)},
    )
    @require_auth
    def get(self, request):
        configs = RepairPowerStationConfig.objects.all()
        serializer = RepairPowerStationConfigSerializer(configs, many=True)
        return Response(serializer.data, status=status.HTTP_200_OK)


class GenPowerStationConfigView(APIView):
    @swagger_auto_schema(
        tags=["station", "config"],
        operation_description="Отримати дані по конфігураціям станцій",
        responses={200: GenPowerStationConfigSerializer(many=True)},
    )
    @require_auth
    def get(self, request):
        configs = GenPowerStationConfig.objects.all()
        serializer = GenPowerStationConfigSerializer(configs, many=True)
        return Response(serializer.data, status=status.HTTP_200_OK)


class StoragePowerStationConfigView(APIView):
    @swagger_auto_schema(
        tags=["station", "config"],
        operation_description="Отримати дані по конфігураціям станцій",
        responses={200: StoragePowerStationConfigSerializer(many=True)},
    )
    @require_auth
    def get(self, request):
        configs = StoragePowerStationConfig.objects.all()
        serializer = StoragePowerStationConfigSerializer(configs, many=True)
        return Response(serializer.data, status=status.HTTP_200_OK)


class EngineerConfigView(APIView):
    @swagger_auto_schema(
        tags=["station", "config"],
        operation_description="Отримати дані по Engineer",
        responses={200: EngineerConfigSerializer(many=True)},
    )
    @require_auth
    def get(self, request):
        configs = EngineerConfig.objects.all()
        serializer = EngineerConfigSerializer(configs, many=True)
        return Response(serializer.data, status=status.HTTP_200_OK)


class RepairStationView(APIView):
    @swagger_auto_schema(
        tags=["station"],
        operation_description="Ремонт станції користувача",
    )
    @require_auth
    def post(self, request):
        try:
            user_profile: UserProfile = request.user_profile
            action_logger.info(
                f"user {user_profile.user_id} | repair {user_profile.energy} kw, {user_profile.tbtc_wallet} tbtc"
            )
            base_cost_kw = RepairPowerStationConfig.objects.get(
                station_type=user_profile.station_type
            ).price_kw
            base_cost_tbtc = RepairPowerStationConfig.objects.get(
                station_type=user_profile.station_type
            ).price_tbtc
            repair_cost_kw = decimal.Decimal(
                100 - user_profile.power
            ) * decimal.Decimal(base_cost_kw)
            repair_cost_tbtc = decimal.Decimal(
                100 - user_profile.power
            ) * decimal.Decimal(base_cost_tbtc)

            if repair_cost_kw > 0 and user_profile.energy >= repair_cost_kw:
                GlobalSpendStats.objects.update(
                    energy_spent_repair=F("energy_spent_repair") + repair_cost_kw
                )
                UserProfile.objects.filter(user_id=user_profile.user_id).update(
                    energy=F("energy") - repair_cost_kw,
                    power=100,
                )
                user_profile.refresh_from_db()
                return Response(
                    {
                        "message": "Station repaired successfully",
                        "cost_kw": repair_cost_kw,
                        "kw_wallet": user_profile.kw_wallet,
                        "energy": user_profile.energy,
                    },
                    status=status.HTTP_200_OK,
                )
            elif repair_cost_kw > 0 and user_profile.kw_wallet >= repair_cost_kw:
                GlobalSpendStats.objects.update(
                    energy_spent_repair=F("energy_spent_repair") + repair_cost_kw
                )
                UserProfile.objects.filter(user_id=user_profile.user_id).update(
                    kw_wallet=F("kw_wallet") - repair_cost_kw,
                    power=100,
                )
                user_profile.refresh_from_db()
                return Response(
                    {
                        "message": "Station repaired successfully",
                        "cost_kw": repair_cost_kw,
                        "kw_wallet": user_profile.kw_wallet,
                        "energy": user_profile.energy,
                    },
                    status=status.HTTP_200_OK,
                )
            elif repair_cost_tbtc > 0 and user_profile.tbtc_wallet >= repair_cost_tbtc:
                GlobalSpendStats.objects.update(
                    tbtc_spent_repair=F("tbtc_spent_repair") + repair_cost_tbtc
                )
                UserProfile.objects.filter(user_id=user_profile.user_id).update(
                    tbtc_wallet=F("tbtc_wallet") - repair_cost_tbtc,
                    power=100,
                )
                user_profile.refresh_from_db()
                return Response(
                    {
                        "message": "Station repaired successfully",
                        "cost_tbtc": repair_cost_tbtc,
                        "tbtc_wallet": user_profile.tbtc_wallet,
                    },
                    status=status.HTTP_200_OK,
                )
            else:
                return Response(
                    {"error": "Not enough resources for repair"},
                    status=status.HTTP_400_BAD_REQUEST,
                )
        except UserProfile.DoesNotExist:
            return Response(
                {"error": "User not found"}, status=status.HTTP_404_NOT_FOUND
            )


import pytoniq_core
from django.conf import settings
from pytoniq_core import Address, begin_cell
from tonutils.client import TonapiClient
from tonutils.jetton import JettonMaster, JettonWallet
from tonutils.wallet import WalletV5R1


async def send_tbtc(dest: str, amount: int, comment: str) -> None:
    JETTON_MASTER_ADDRESS = "EQBDdyCZeFFRoOmvEPZw3q_xuwGAb4qXgE2_q4WdmiBTnZLu"
    JETTON_DECIMALS = 4
    DESTINATION_ADDRESS = dest
    JETTON_AMOUNT = amount
    COMMENT = comment

    client = TonapiClient(
        api_key="AHNKO56KDTDIYGIAAAAKPVWGBLOQ2J4Z6W4ZYIP35GPCI6BSG647XSPXK6YEJHY4MTVHRFA"
    )
    wallet, _, _, _ = WalletV5R1.from_mnemonic(client, settings.TBTC_MNEMONICS_SECRET.split())

    jetton_wallet_address = await JettonMaster.get_wallet_address(
        client=client,
        owner_address=wallet.address.to_str(),
        jetton_master_address=JETTON_MASTER_ADDRESS,
    )

    body = JettonWallet.build_transfer_body(
        recipient_address=Address(DESTINATION_ADDRESS),
        response_address=wallet.address,
        jetton_amount=int(JETTON_AMOUNT * (10**JETTON_DECIMALS)),
        forward_payload=(
            begin_cell()
            .store_uint(0, 32)  # Text comment opcode
            .store_snake_string(COMMENT)
            .end_cell()
        ),
        forward_amount=1,
    )

    tx_hash = await wallet.transfer(
        destination=jetton_wallet_address,
        amount=0.05,
        body=body,
    )

    return tx_hash


async def send_kw(dest: str, amount: int, comment: str) -> None:
    JETTON_MASTER_ADDRESS = "EQBhF8jWase_Cn1dNTTe_3KMWQQzDbVw_lUUkvW5k6s61ikb"
    JETTON_DECIMALS = 9
    DESTINATION_ADDRESS = dest
    JETTON_AMOUNT = amount
    COMMENT = comment

    client = TonapiClient(
        api_key="AHNKO56KDTDIYGIAAAAKPVWGBLOQ2J4Z6W4ZYIP35GPCI6BSG647XSPXK6YEJHY4MTVHRFA"
    )
    wallet, _, _, _ = WalletV5R1.from_mnemonic(client, settings.KW_MNEMONICS_SECRET.split())

    jetton_wallet_address = await JettonMaster.get_wallet_address(
        client=client,
        owner_address=wallet.address.to_str(),
        jetton_master_address=JETTON_MASTER_ADDRESS,
    )

    body = JettonWallet.build_transfer_body(
        recipient_address=Address(DESTINATION_ADDRESS),
        response_address=wallet.address,
        jetton_amount=int(JETTON_AMOUNT * (10**JETTON_DECIMALS)),
        forward_payload=(
            begin_cell()
            .store_uint(0, 32)  # Text comment opcode
            .store_snake_string(COMMENT)
            .end_cell()
        ),
        forward_amount=1,
    )

    tx_hash = await wallet.transfer(
        destination=jetton_wallet_address,
        amount=0.05,
        body=body,
    )

    return tx_hash


from django.db import transaction


class CreateWithdrawalRequestView(APIView):
    @swagger_auto_schema(
        tags=["withdraw"],
        operation_description="Створити запит на вивід kW або tBTC",
        request_body=openapi.Schema(
            type=openapi.TYPE_OBJECT,
            required=[
                "user_id",
                "wallet_address",
                "token_amount",
                "token_contract_address",
            ],
            properties={
                "user_id": openapi.Schema(type=openapi.TYPE_INTEGER),
                "wallet_address": openapi.Schema(type=openapi.TYPE_STRING),
                "token_amount": openapi.Schema(type=openapi.TYPE_NUMBER),
                "token_contract_address": openapi.Schema(type=openapi.TYPE_STRING),
                "is_mining": openapi.Schema(type=openapi.TYPE_BOOLEAN),
                "is_staking": openapi.Schema(type=openapi.TYPE_BOOLEAN),
            },
        ),
        responses={
            200: openapi.Response(
                description="Запит на вивід створено успішно",
                examples={
                    "application/json": {
                        "message": "Withdrawal request created successfully",
                        "request_id": 1,
                    }
                },
            ),
            400: "Неправильні дані або користувача не знайдено",
        },
    )
    @require_auth
    def post(self, request):
        return common_withdrawal(request)


def common_withdrawal(request):
    withdrawal_type = request.data.get("withdrawal_type", "blockchain")  # По умолчанию blockchain
    
    # Валидация withdrawal_type
    if withdrawal_type not in ["blockchain", "inapp"]:
        return Response(
            {"error": "Invalid withdrawal_type. Must be 'blockchain' or 'inapp'"},
            status=status.HTTP_400_BAD_REQUEST,
        )
    
    token_amount = request.data.get("token_amount")
    # Преобразуем token_amount в float для корректного сравнения
    try:
        token_amount = float(token_amount) if token_amount is not None else None
    except (ValueError, TypeError):
        return Response(
            {"error": "token_amount must be a valid number"},
            status=status.HTTP_400_BAD_REQUEST,
        )
    # Сохраняем исходную запрошенную сумму (до любых перерасчётов/комиссий)
    requested_amount = token_amount

    token_contract_address = request.data.get("token_contract_address")
    is_mining = request.data.get("is_mining", False)
    is_staking = request.data.get("is_staking", False)
    is_rent = request.data.get("is_rent", False)
    
    # Для In-App не требуется wallet_address
    if withdrawal_type == "inapp":
        wallet_address = None  # Игнорируем переданный адрес
    else:
        wallet_address = request.data.get("wallet_address")
        if not wallet_address:
            return Response(
                {"error": "wallet_address is required for blockchain withdrawal"},
                status=status.HTTP_400_BAD_REQUEST,
            )

    if not all([token_amount, token_contract_address]):
        return Response(
            {"error": "All fields are required"},
            status=status.HTTP_400_BAD_REQUEST,
        )

    user_id = request.user_profile.user_id
    last_withdraw_time = cache.get(f"last_withdraw_{user_id}")

    if (
        last_withdraw_time
        and (timezone.now() - last_withdraw_time).total_seconds() < 5
    ):
        return Response(
            {"error": "Withdraw are too frequent. Please wait a moment."},
            status=status.HTTP_429_TOO_MANY_REQUESTS,
        )

    user_profile: UserProfile = request.user_profile
    cache.set(f"last_withdraw_{user_id}", timezone.now(), timeout=10)

    if token_contract_address not in [
        "4fFS8haXMKTWfcSWjve5dxN1TX5bM1qTaxbKREhhxLa3",
        "Bed7NA23HErs4AaQuiVbSAuxigb4aDjMGFXDZhWviCL4",
    ]:
        return Response(
            {"error": "Wrong token_contract_address"},
            status=status.HTTP_400_BAD_REQUEST,
        )

    # Валидация wallet_address только для blockchain
    # Теперь используем Solana адреса вместо TON
    if withdrawal_type == "blockchain":
        if not wallet_address:
            return Response(
                {"error": "Wallet address is required for blockchain withdrawal"},
                status=status.HTTP_400_BAD_REQUEST,
            )
        
        # Проверяем, что адрес совпадает с сохраненным в профиле пользователя
        # Solana адреса хранятся в поле ton_wallet (для обратной совместимости)
        user_wallet = request.user_profile.ton_wallet
        if not user_wallet:
            action_logger.info(
                f"User {request.user_profile.id} has no wallet address in profile"
            )
            return Response(
                {"error": "Wallet not connected. Please connect your wallet first."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        
        # Сравниваем адреса напрямую (без преобразования, так как это Solana адреса)
        if wallet_address != user_wallet:
            action_logger.info(
                f"wrong wallet address: {wallet_address}, need {user_wallet} for {request.user_profile.id}"
            )
            return Response(
                {"error": "Wrong wallet address"}, status=status.HTTP_400_BAD_REQUEST
            )

    user_profile: UserProfile = request.user_profile
    energy = user_profile.energy
    tbtc_claimed_period = float(user_profile.tbtc_claimed_period)
    
    # Определяем note в зависимости от типа токена и типа вывода
    # Значение note будет установлено позже, после определения типа токена
    note = ""  # Будет установлено позже
    comment = ""
    is_auto = False

    withdraw_config = WithdrawalConfig.objects.first() or None
    min_kw = getattr(withdraw_config, "min_kw", 500)
    min_tbtc = getattr(withdraw_config, "min_tbtc", 50)
    min_claim = getattr(withdraw_config, "min_claim", 0)
    max_auto_kw = getattr(withdraw_config, "max_auto_kw", 10000)
    max_auto_tbtc = getattr(withdraw_config, "max_auto_tbtc", 500)
    max_auto_claim = getattr(withdraw_config, "max_auto_claim", 500)
    real_amount = 0
    min_staking_out = getattr(withdraw_config, "min_staking_out", 10)
    max_auto_staking_out = getattr(withdraw_config, "max_auto_staking_out", 0)
    commision_percent = 0

    min_rent = getattr(withdraw_config, "min_rent", 10)
    max_auto_rent = getattr(withdraw_config, "max_auto_rent", 1000)
    wallet_info = WalletInfo.objects.filter(user=user_profile, wallet=user_profile.ton_wallet).first()

    try:
        # Ограничение: один запрос вывода в сутки для данного токена и пользователя
        # Учитываем все blockchain-запросы (включая отменённые), чтобы нельзя было
        # обойти лимит через cancel.
        # Ограничение: один запрос в сутки для blockchain и In-App отдельно
        if withdrawal_type == "blockchain":
            last_request = (
                WithdrawalRequest.objects.filter(
                    user=user_profile,
                    token_contract_address=token_contract_address,
                    wallet_address__gt="",  # blockchain
                )
                .order_by("-claimed_at")
                .first()
            )
        else:  # inapp
            last_request = (
                WithdrawalRequest.objects.filter(
                    user=user_profile,
                    token_contract_address=token_contract_address,
                    wallet_address="",  # In-App храним пустую строку
                )
                .order_by("-claimed_at")
                .first()
            )

        if last_request and (timezone.now() - last_request.claimed_at).days < 1:
            return Response(
                {
                    "error": "You can only make one withdrawal request per day",
                    "last_date": last_request.claimed_at,
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        if (
            token_contract_address
            == "4fFS8haXMKTWfcSWjve5dxN1TX5bM1qTaxbKREhhxLa3"
        ):
            token_type = "kw"
            # Устанавливаем note для kW токена
            if withdrawal_type == "inapp":
                note = "In-app mint"
            else:
                note = "mint"
            
            if user_profile.energy < token_amount or token_amount < min_kw or (wallet_info and wallet_info.kw_amount < token_amount):
                return Response(
                    {"error": "Not enough kW in wallet"},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            
            # Списываем с energy и WalletInfo
            with transaction.atomic():
                UserProfile.objects.filter(user_id=user_profile.user_id).update(
                    energy=F("energy") - token_amount
                )
                WalletInfo.objects.filter(
                    user=user_profile, wallet=user_profile.ton_wallet
                ).update(kw_amount=F("kw_amount") - token_amount)
            
            if withdrawal_type == "inapp":
                # In-App: -10% комиссия, кредитуем внутренний баланс
                commision_percent = 0.10
                real_amount = token_amount * 0.9
                
                # Кредитуем внутренний баланс
                UserProfile.objects.filter(user_id=user_profile.user_id).update(
                    kw_wallet=F("kw_wallet") + real_amount
                )
                
                action_logger.info(
                    f"INAPP TRANSFER {user_profile.user_id}, {real_amount} kW credited to internal wallet (from {token_amount} kW)"
                )
                is_auto = True
                tx_hash = ""
                comment = f"In-App Mint {user_profile.user_id}"
            else:
                # Blockchain: комиссия = 4 * базовая ставка (0.05 → 0.20, 0.045 → 0.18, 0.04 → 0.16)
                base_comm = user_profile.sbt_get_kw_commision()  # 0.05 / 0.045 / 0.04
                commision_percent = base_comm * 4

                if token_amount < max_auto_kw:
                    real_amount = token_amount * (1 - commision_percent)
                    add_kw_commission(token_amount - real_amount)
                    tx_hash = ""
                    comment = f"Mint {user_profile.user_id}"
                    # try:
                    #     tx_hash = async_to_sync(send_kw)(
                    #         wallet_address, real_amount, f"Mint {user_profile.user_id}"
                    #     )
                    # except Exception as e:
                    #     tx_hash = "error"
                    #     action_logger.exception("Error mint")
                    action_logger.info(
                        f"AUTOCLAIM {wallet_address}, {real_amount}, Mint {user_profile.user_id}, {tx_hash}"
                    )
                    is_auto = True
        else:
            token_type = "tbtc"
            # Устанавливаем note для sBTC токена
            if withdrawal_type == "inapp":
                note = "In-app claim"
            else:
                note = "claim"
            
            if withdrawal_type == "inapp":
                # In-App: без комиссии, списание ТОЛЬКО с mined_tokens_balance
                commision_percent = 0.0
                real_amount = token_amount
                
                # Проверяем баланс mined_tokens_balance
                total_mined_tokens_balance = user_profile.total_mined_tokens_balance()
                if total_mined_tokens_balance < token_amount:
                    return Response(
                        {"error": "Not enough tBTC in mined balance"},
                        status=status.HTTP_400_BAD_REQUEST,
                    )
                
                # Распределяем списание пропорционально между mined_tokens_balance, s21, sx
                s1s19_available = user_profile.mined_tokens_balance
                s21_available = user_profile.mined_tokens_balance_s21
                sx_available = user_profile.mined_tokens_balance_sx
                
                # Сначала списываем с s1-s19
                s1s19_to_deduct = min(token_amount, s1s19_available)
                remaining = token_amount - s1s19_to_deduct
                
                # Затем с s21
                s21_to_deduct = min(remaining, s21_available)
                remaining = remaining - s21_to_deduct
                
                # Затем с sx
                sx_to_deduct = min(remaining, sx_available)
                
                # Списываем с mined_tokens_balance
                with transaction.atomic():
                    UserProfile.objects.filter(user_id=user_profile.user_id).update(
                        mined_tokens_balance=F("mined_tokens_balance") - s1s19_to_deduct,
                        mined_tokens_balance_s21=F("mined_tokens_balance_s21") - s21_to_deduct,
                        mined_tokens_balance_sx=F("mined_tokens_balance_sx") - sx_to_deduct,
                    )
                    
                    WalletInfo.objects.filter(
                        user=user_profile, wallet=user_profile.ton_wallet
                    ).update(
                        tbtc_amount=F("tbtc_amount") - s1s19_to_deduct,
                        tbtc_amount_s21=F("tbtc_amount_s21") - s21_to_deduct,
                        tbtc_amount_sx=F("tbtc_amount_sx") - sx_to_deduct
                    )
                
                # Кредитуем внутренний баланс
                UserProfile.objects.filter(user_id=user_profile.user_id).update(
                    tbtc_wallet=F("tbtc_wallet") + real_amount
                )
                
                action_logger.info(
                    f"INAPP TRANSFER {user_profile.user_id}, {real_amount} sBTC credited to internal wallet (from {token_amount} sBTC mined balance)"
                )
                is_auto = True
                tx_hash = ""
                comment = f"In-App Claim {user_profile.user_id}"
            elif is_mining:
                with transaction.atomic():
                    total_mined_tokens_balance = (
                        user_profile.total_mined_tokens_balance()
                    )
                    # Проверяем запрошенную сумму
                    if requested_amount is None or requested_amount <= 0:
                        return Response(
                            {"error": "token_amount must be greater than 0"},
                            status=status.HTTP_400_BAD_REQUEST,
                        )
                    if requested_amount < min_claim:
                        return Response(
                            {"error": "Not enough tBTC in wallet 2"},
                            status=status.HTTP_400_BAD_REQUEST,
                        )
                    if requested_amount > total_mined_tokens_balance:
                        return Response(
                            {"error": "Not enough tBTC in wallet 2"},
                            status=status.HTTP_400_BAD_REQUEST,
                        )

                    commision_percent = user_profile.sbt_get_claim_commision()
                    low_sum = requested_amount < 100

                    s1s19_available = user_profile.mined_tokens_balance
                    s21_available = user_profile.mined_tokens_balance_s21
                    sx_available = user_profile.mined_tokens_balance_sx

                    # Списываем поочерёдно: сначала s1-s19, потом s21, потом sx
                    s1s19_to_deduct = min(requested_amount, s1s19_available)
                    remaining = requested_amount - s1s19_to_deduct

                    s21_to_deduct = min(remaining, s21_available)
                    remaining -= s21_to_deduct

                    sx_to_deduct = min(remaining, sx_available)

                    # Применяем комиссию
                    if low_sum:
                        net_s1s19 = max(0, s1s19_to_deduct - 1)  # правило "минус 1" для малых сумм
                    else:
                        net_s1s19 = s1s19_to_deduct * (1 - commision_percent)
                    net_s21 = s21_to_deduct * (1 - commision_percent)
                    net_sx = sx_to_deduct * (1 - commision_percent)

                    token_amount = net_s1s19 + net_s21 + net_sx  # фактически получит пользователь
                    commission_taken = max(
                        0, (s1s19_to_deduct + s21_to_deduct + sx_to_deduct) - token_amount
                    )

                    UserProfile.objects.filter(user_id=user_profile.user_id).update(
                        mined_tokens_balance=F("mined_tokens_balance") - s1s19_to_deduct,
                        mined_tokens_balance_s21=F("mined_tokens_balance_s21") - s21_to_deduct,
                        mined_tokens_balance_sx=F("mined_tokens_balance_sx") - sx_to_deduct,
                        tbtc_claimed_period=F("tbtc_claimed_period") + token_amount,
                    )
                    WalletInfo.objects.filter(
                        user=user_profile, wallet=user_profile.ton_wallet
                    ).update(
                        tbtc_amount=F("tbtc_amount") - s1s19_to_deduct,
                        tbtc_amount_s21=F("tbtc_amount_s21") - s21_to_deduct,
                        tbtc_amount_sx=F("tbtc_amount_sx") - sx_to_deduct
                    )

                    # Специальный стейкинг для S21-SX Ultra больше не используется
                    # Все токены теперь идут на кошелек или In-App

                MiningStats.objects.update(
                    total_tbtc_claimed=F("total_tbtc_claimed") + token_amount
                )
                if token_amount < max_auto_claim:
                    real_amount = token_amount
                    add_tbtc_commission(commission_taken)
                    tx_hash = ""
                    comment = f"Claim {user_profile.user_id}"
                    # try:
                    #     tx_hash = async_to_sync(send_tbtc)(
                    #         wallet_address,
                    #         real_amount,
                    #         f"Claim {user_profile.user_id}",
                    #     )
                    # except Exception as e:
                    #     tx_hash = "error"
                    #     action_logger.exception("Error claim")
                    action_logger.info(
                        f"AUTOCLAIM {wallet_address}, {real_amount}, Claim {user_profile.user_id}, {tx_hash}"
                    )
                    is_auto = True
            else:
                token_type = "staking"
                if is_staking:
                    now = timezone.now()
                    stakings = UserStaking.objects.filter(
                        user=user_profile,
                        last_collected__lt=F("end_date"),
                        confirmed=True,
                    )
                    info = []
                    token_amount = decimal.Decimal(0)
                    for s in stakings:
                        curr = now
                        if s.end_date < now:
                            curr = s.end_date
                        days_passed = (
                            decimal.Decimal(
                                (curr - s.last_collected).total_seconds()
                            )
                            / 24
                            / 60
                            / 60
                        )
                        daily_profit = (
                            decimal.Decimal(s.token_amount)
                            * decimal.Decimal(s.apr)
                            / 100
                            / 365
                        )
                        collected = daily_profit * days_passed
                        token_amount += collected
                        info.append([collected, s.id])

                    with transaction.atomic():
                        if token_amount <= min_staking_out:
                            return Response(
                                {"error": "Not enough staking"},
                                status=status.HTTP_400_BAD_REQUEST,
                            )
                        for num, i in info:
                            UserStaking.objects.filter(id=i).update(
                                last_collected=now,
                                collected=F("collected") + num,
                            )
                    try:
                        if user_profile.referrer:
                            UserProfile.objects.filter(
                                user_id=user_profile.referrer.user_id
                            ).update(
                                bonus_invest_level_1=F("bonus_invest_level_1")
                                + token_amount * decimal.Decimal(0.05)
                            )

                            UserProfile.objects.filter(
                                user_id=user_profile.user_id
                            ).update(
                                bring_bonus_invest_level_1=F(
                                    "bring_bonus_invest_level_1"
                                )
                                + token_amount * decimal.Decimal(0.05)
                            )

                            if user_profile.referrer_level_2:
                                UserProfile.objects.filter(
                                    user_id=user_profile.referrer_level_2.user_id
                                ).update(
                                    bonus_invest_level_2=F("bonus_invest_level_2")
                                    + token_amount * decimal.Decimal(0.02)
                                )

                                UserProfile.objects.filter(
                                    user_id=user_profile.referrer.user_id
                                ).update(
                                    bring_bonus_invest_level_2=F(
                                        "bring_bonus_invest_level_2"
                                    )
                                    + token_amount * decimal.Decimal(0.02)
                                )

                    except Exception as e:
                        pass
                    if token_amount < max_auto_staking_out:
                        tx_hash = ""
                        comment = f"tBTC staking earnings {user_profile.user_id}"
                        real_amount = token_amount
                        # try:
                        #     tx_hash = async_to_sync(send_tbtc)(
                        #         wallet_address,
                        #         real_amount,
                        #         f"Claim {user_profile.user_id}",
                        #     )
                        # except Exception as e:
                        #     tx_hash = "error"
                        #     action_logger.exception("Error claim")
                        action_logger.info(
                            f"AUTOCLAIM {wallet_address}, {real_amount}, Claim {user_profile.user_id}, {tx_hash}"
                        )
                        is_auto = True
                else:
                    token_type = "rent"
                    if is_rent:
                        token_amount = user_profile.rent_mined_tokens_balance
                        if token_amount < min_rent:
                            return Response(
                                {"error": "Not enough rent in wallet"},
                                status=status.HTTP_400_BAD_REQUEST,
                            )
                        with transaction.atomic():
                            UserProfile.objects.filter(
                                user_id=user_profile.user_id
                            ).update(rent_mined_tokens_balance=0)
                        commision_percent = user_profile.sbt_get_claim_commision()
                        if token_amount < max_auto_rent:
                            tx_hash = ""
                            comment = f"Rent {user_profile.user_id}"
                            # try:
                            #     tx_hash = async_to_sync(send_kw)(
                            #         wallet_address, real_amount, f"Mint {user_profile.user_id}"
                            #     )
                            # except Exception as e:
                            #     tx_hash = "error"
                            #     action_logger.exception("Error mint")
                            action_logger.info(
                                f"AUTOCLAIM {wallet_address}, {real_amount}, Rent {user_profile.user_id}, {tx_hash}"
                            )
                            is_auto = True
                    else:
                        return Response(
                            {"error": "Not active"},
                            status=status.HTTP_400_BAD_REQUEST,
                        )
                        if (
                            user_profile.tbtc_wallet < token_amount
                            or token_amount < min_tbtc
                        ):
                            return Response(
                                {"error": "Not enough tBTC in wallet"},
                                status=status.HTTP_400_BAD_REQUEST,
                            )
                        UserProfile.objects.filter(
                            user_id=user_profile.user_id
                        ).update(
                            tbtc_wallet=F("tbtc_wallet") - token_amount,
                            tbtc_claimed_period=0,
                        )
                # if token_amount < max_auto_tbtc:
                #     if token_amount < 100:
                #         real_amount = token_amount - 1
                #     else:
                #         real_amount = token_amount * 0.99
                # add_tbtc_commission(token_amount - real_amount)
                # try:
                #     tx_hash = async_to_sync(send_tbtc)(
                #         wallet_address,
                #         real_amount,
                #         f"Withdraw {user_profile.user_id}",
                #     )
                # except Exception as e:
                #     tx_hash = "error"
                #     action_logger.exception("Error withdraw")
                # action_logger.info(
                #     f"AUTOCLAIM {wallet_address}, {real_amount}, Withdraw {user_profile.user_id}, {tx_hash}"
                # )
                # is_auto = True

        user_profile.refresh_from_db()
        token_amount_full_value = requested_amount if requested_amount is not None else token_amount

        if is_auto:
            AutoWithdrawalRequest.objects.create(
                user=user_profile,
                username=user_profile.username,
                token_amount_full=token_amount_full_value,
                token_amount=real_amount,
                token_type=token_type,
                claimed_at=timezone.now(),
                status="wait_auto",
                tx_id=tx_hash,
                wallet_address=wallet_address if withdrawal_type == "blockchain" else "",  # Для In-App wallet_address = пустая строка
                comment=comment,
            )

        # В истории и админке хотим видеть ИМЕННО ЗАПРОШЕННУЮ сумму (до комиссии),
        # чтобы поведение kW и sBTC было единым и при отмене можно вернуть полный запрос.
        display_token_amount = token_amount
        if withdrawal_type == "blockchain" and note.startswith("claim"):
            # Для sBTC claim (майнинг) token_amount выше уже был перерасчитан с учётом комиссии,
            # поэтому для отображения/отмены используем исходное значение из запроса.
            display_token_amount = requested_amount

        # Вычисляем total_mining_speed для sBTC на момент запроса
        total_mining_speed_value = None
        if token_contract_address == "Bed7NA23HErs4AaQuiVbSAuxigb4aDjMGFXDZhWviCL4":
            total_mining_speed_value = (
                user_profile.total_mining_speed - user_profile.rent_total_mining_speed_minus
            )

        withdrawal_request = WithdrawalRequest.objects.create(
            user=user_profile,
            wallet_address=wallet_address if withdrawal_type == "blockchain" else "",  # Для In-App wallet_address = пустая строка
            token_amount=display_token_amount,
            token_contract_address=token_contract_address,
            claimed_at=timezone.now(),
            is_auto=is_auto,
            energy=energy,
            station_type=user_profile.station_type,
            generation_level=user_profile.generation_level,
            storage_level=user_profile.storage_level,
            generation_rate=user_profile.generation_rate,
            tbtc_left=user_profile.mined_tokens_balance,
            tbtc_claimed_period=tbtc_claimed_period,
            note=note,
            commision_percent=commision_percent,
            total_mining_speed=total_mining_speed_value,
        )
        return Response(
            {
                "message": "Withdrawal request created successfully",
                "request_id": withdrawal_request.id,
            },
            status=status.HTTP_200_OK,
        )
    except UserProfile.DoesNotExist:
        return Response(
            {"error": "User not found"}, status=status.HTTP_404_NOT_FOUND
        )
    except Exception as e:
        action_logger.exception(
            f"Error creating withdrawal request for {user_id} | {real_amount} {token_type} | {wallet_address}"
        )
        return Response({"error": str(e)}, status=status.HTTP_400_BAD_REQUEST)


class UserProfileView(APIView):
    @swagger_auto_schema(
        tags=["profile"],
        operation_description="Отримати інформацію про профіль користувача",
        responses={
            200: openapi.Response(
                description="Інформація про профіль користувача",
                schema=UserProfileSerializer(),
            ),
            404: "Користувача не знайдено",
        },
    )
    @require_auth
    def get(self, request):
        try:
            serializer = UserProfileSerializer(request.user_profile)
            return Response(serializer.data, status=status.HTTP_200_OK)
        except UserProfile.DoesNotExist:
            return Response(
                {"error": "User not found"}, status=status.HTTP_404_NOT_FOUND
            )


from rest_framework.pagination import PageNumberPagination
from rest_framework.response import Response
from rest_framework.status import HTTP_200_OK


class ReferralInfoPagination(PageNumberPagination):
    page_size = 100  # Default number of referrals per page
    page_size_query_param = (
        "page_size"  # Allow client to specify the number of referrals per page
    )
    max_page_size = 200  # Set a maximum limit for page size


import django_filters
from django.db.models import F, Sum


class UserProfileFilter(django_filters.FilterSet):
    class Meta:
        model = UserProfile
        fields = []
        order_by = [
            "bonus_kw_level_1",
            "bonus_tbtc_level_1",
            "nft_count",
        ]


from django_filters.rest_framework import DjangoFilterBackend
from rest_framework.filters import OrderingFilter
from rest_framework.generics import ListAPIView


class ReferralInfoView(ListAPIView):
    queryset = UserProfile.objects.all()
    serializer_class = UserProfileSerializer
    filter_backends = [DjangoFilterBackend, OrderingFilter]
    ordering_fields = [
        "bonus_kw_level_1",
        "bonus_tbtc_level_1",
        "bring_bonus_kw_level_1",
        "bring_bonus_tbtc_level_1",
        "nft_count",
    ]
    pagination_class = ReferralInfoPagination

    @swagger_auto_schema(
        tags=["referral"],
        operation_description="Отримати інформацію про рефералів користувача та скільки вони принесли бонусів",
        responses={
            200: openapi.Response(
                description="Інформація про рефералів користувача",
            ),
            404: "Користувача не знайдено",
        },
    )
    @require_auth
    def get(self, request):
        user_profile: UserProfile = request.user_profile

        # Fetch all referrals for the user
        referrals = user_profile.referrals.all()

        # Apply filters and ordering
        filtered_referrals = self.filter_queryset(referrals)

        # Apply pagination
        paginated_referrals: list[UserProfile] = self.paginate_queryset(
            filtered_referrals
        )

        # Prepare referral data
        referral_data = [
            {
                "user_id": referral.user_id,
                "username": referral.username or "",
                "name": referral.first_name or "",
                "bonus_kw_level_1": round(referral.bring_bonus_kw_level_1, 2),
                "bonus_kw_level_2": round(referral.bring_bonus_kw_level_2, 2),
                "bonus_tbtc_level_1": round(referral.bring_bonus_tbtc_level_1, 2),
                "bonus_tbtc_level_2": round(referral.bring_bonus_tbtc_level_2, 2),
                "bonus_investor_level_1": round(referral.bring_bonus_invest_level_1, 2),
                "bonus_investor_level_2": round(referral.bring_bonus_invest_level_2, 2),
                "nft_count": referral.nft_count,
            }
            for referral in paginated_referrals
        ]

        first_level_count = UserProfile.objects.filter(referrer=user_profile).count()
        second_level_count = UserProfile.objects.filter(
            referrer_level_2=user_profile
        ).count()

        return Response(
            {
                "referrals": referral_data,
                "total_bonus_kw": user_profile.bonus_kw_level_1
                + user_profile.bonus_kw_level_2,
                "total_bonus_tbtc": user_profile.bonus_tbtc_level_1
                + user_profile.bonus_tbtc_level_2,
                "total_staking_bonus": user_profile.bonus_invest_level_1
                + user_profile.bonus_invest_level_2,
                "first_level_count": first_level_count,
                "second_level_count": second_level_count,
            },
            status=status.HTTP_200_OK,
        )


class UserReferralView(APIView):
    """Получение реферального кода и списков рефералов через JWT-авторизацию."""

    @require_auth
    def get(self, request):
        payload = referral_v2.build_referral_payload(request.user_profile)
        return Response(payload, status=status.HTTP_200_OK)


def start_mining_common(request):
    user_profile: UserProfile = request.user_profile
    action_logger.info(
        f"starting mining user {user_profile.user_id} | {user_profile.kw_wallet} kw"
    )
    if user_profile.is_mining:
        return Response(
            {"error": "Mining is already running"},
            status=status.HTTP_400_BAD_REQUEST,
        )

    # МИГРАЦИЯ NFT → SOLANA ASSETS: TON NFT отключены
    # Проверка ассетов Solana
    has_solana_assets = UserAsset.objects.filter(user=user_profile, status='success').exists()
    has_at_least_one_rented_nft = NFTRentalAgreement.objects.filter(
        renter=user_profile, end_date__gte=timezone.now()
    ).exists()
    
    # Условие: нужна либо аренда, либо Solana assets
    if not has_at_least_one_rented_nft and not has_solana_assets:
        return Response(
            {"error": "No Assets available for mining. Purchase ASICs in the shop."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    if user_profile.rent_farm_consumption_plus * 24 > user_profile.kw_wallet:
        user_profile.remove_point()
        return Response(
            {"error": "Not enough kW in wallet"},
            status=status.HTTP_400_BAD_REQUEST,
        )

    user_profile.upd_stopper()

    booster = Booster.objects.filter(slug="magnit").first()
    magnit_percent = float(getattr(booster, "n1", 20))

    user_profile.recalc_rent()

    farm_consumption = (
        user_profile.total_farm_consumption
        - user_profile.rent_farm_consumption_minus
        + user_profile.rent_farm_consumption_plus
    )

    if user_profile.is_powerbank_active:
        farm_consumption -= user_profile.powerbank_max_consume

    energy_saved_magnet = 0
    if user_profile.premium_sub_expires and user_profile.premium_sub_expires > timezone.now():
        magnit_percent = 24
    
    # МИГРАЦИЯ NFT → SOLANA ASSETS: Используем get_active_boosts() вместо проверки magnit_expires
    # ЛОГИКА ПРИМЕНЕНИЯ MAGNIT НЕ МЕНЯЕТСЯ - меняется только способ проверки наличия буста
    active_boosts = user_profile.get_active_boosts()
    if 'magnit' in active_boosts:  # Проверка БД вместо проверки NFT на кошельке
        # ЛОГИКА ПРИМЕНЕНИЯ MAGNIT (ОСТАЕТСЯ ПРЕЖНЕЙ)
        energy_saved_magnet = farm_consumption * (magnit_percent / 100)
        farm_consumption = farm_consumption * (1 - magnit_percent / 100)

    if farm_consumption <= 0:
        farm_consumption = 1

    if farm_consumption > user_profile.kw_wallet:
        if farm_consumption / 2 > user_profile.kw_wallet:
            return Response(
                {"error": "Not enough kW in wallet"},
                status=status.HTTP_400_BAD_REQUEST,
            )
        else:
            UserProfile.objects.filter(user_id=user_profile.user_id).update(
                kw_wallet=F("kw_wallet") - farm_consumption / 2,
                battery_balance=farm_consumption / 2,
                mining_period=1800,
                is_mining=True,
                started_mining_at=timezone.now(),
                true_started_mining_at=timezone.now(),
                last_tbtc_added=timezone.now(),
                farm_runtime=F("kw_wallet") / float(farm_consumption),
                mining_was_stopped=False,
                mining_last_stopped=None,
            )
            add_mining_commission(farm_consumption / 2)
            MiningStats.objects.update(
                energy_spent_mining=F("energy_spent_mining") + farm_consumption / 2
            )
    else:
        UserProfile.objects.filter(user_id=user_profile.user_id).update(
            kw_wallet=F("kw_wallet") - farm_consumption,
            battery_balance=farm_consumption,
            mining_period=3600,
            is_mining=True,
            started_mining_at=timezone.now(),
            true_started_mining_at=timezone.now(),
            last_tbtc_added=timezone.now(),
            farm_runtime=F("kw_wallet") / float(farm_consumption),
            mining_was_stopped=False,
            mining_last_stopped=None,
        )
        add_mining_commission(farm_consumption)
        MiningStats.objects.update(
            energy_spent_mining=F("energy_spent_mining") + farm_consumption
        )
    if user_profile.is_powerbank_active:
        UserProfile.objects.filter(user_id=user_profile.user_id).update(
            is_powerbank_active=False,
            powerbank_activated=timezone.now(),
        )
        MiningStats.objects.update(
            energy_saved_powerbank=F("energy_saved_powerbank")
            + user_profile.powerbank_max_consume
        )
    MiningStats.objects.update(
        energy_saved_magnet=F("energy_saved_magnet") + energy_saved_magnet
    )

    user_profile.refresh_from_db()
    action_logger.info(
        f"started mining user {user_profile.user_id} | {user_profile.kw_wallet} kw | {farm_consumption} consumption | mining period {user_profile.mining_period}"
    )
    return None


class StartMiningView(APIView):
    @swagger_auto_schema(
        tags=["mining"],
        operation_description="Запуск майнінг ферми",
        responses={
            200: openapi.Response(
                description="Майнінг ферму запущено",
                examples={
                    "application/json": {
                        "message": "Mining started",
                    }
                },
            ),
            400: "Неправильні дані або користувача не знайдено",
        },
    )
    @require_auth
    def post(self, request):
        try:
            returned = start_mining_common(request)
            request.user_profile.refresh_from_db()
            if returned is not None:
                return returned
            return Response(
                {
                    "message": "Mining started",
                    "kw_wallet": request.user_profile.kw_wallet,
                    "user": UserProfileSerializer(request.user_profile).data,
                },
                status=status.HTTP_200_OK,
            )
        except UserProfile.DoesNotExist:
            return Response(
                {"error": "User not found"}, status=status.HTTP_404_NOT_FOUND
            )


class StopMiningView(APIView):
    @swagger_auto_schema(
        tags=["mining"],
        operation_description="Зупинка майнінг ферми",
        responses={
            200: openapi.Response(
                description="Майнінг ферму зупинено",
                examples={
                    "application/json": {
                        "message": "Mining stopped",
                    }
                },
            ),
            400: "Неправильні дані або користувача не знайдено",
        },
    )
    @require_auth
    def post(self, request):
        try:
            user_profile = request.user_profile
            if not user_profile.is_mining:
                return Response(
                    {"error": "Mining is not running"},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            action_logger.info(f"manual mining stop {user_profile.user_id}")
            user_profile.stop_mining("manual stop")
            return Response({"message": "Mining stopped"}, status=status.HTTP_200_OK)
        except UserProfile.DoesNotExist:
            return Response(
                {"error": "User not found"}, status=status.HTTP_404_NOT_FOUND
            )


class AddKwToWalletView(APIView):
    @swagger_auto_schema(
        operation_description="Додає кіловати до гаманця користувача",
        request_body=openapi.Schema(
            type=openapi.TYPE_OBJECT,
            required=["kw_amount"],
            properties={
                "kw_amount": openapi.Schema(type=openapi.TYPE_NUMBER),
            },
        ),
        responses={
            200: openapi.Response(
                description="Кіловати успішно додано до гаманця",
                examples={
                    "application/json": {
                        "message": "Kilowatts added to wallet",
                        "kw_wallet": 100.0,
                    }
                },
            ),
            400: "Неправильні дані або користувача не знайдено",
        },
    )
    @require_auth
    def post(self, request):
        kw_amount = request.data.get("kw_amount")
        # if kw_amount is None or kw_amount <= 0:
        #     return Response(
        #         {"error": "Invalid kilowatt amount"}, status=status.HTTP_400_BAD_REQUEST
        #     )

        try:
            user_profile = request.user_profile
            # action_logger.info(
            #     f"user {user_profile.user_id} | add wallet"
            # )
            # user_profile.kw_wallet += kw_amount
            # user_profile.save()
            return Response(
                {
                    "message": "Kilowatts added to wallet",
                    "kw_wallet": user_profile.kw_wallet,
                },
                status=status.HTTP_200_OK,
            )
        except UserProfile.DoesNotExist:
            return Response(
                {"error": "User not found"}, status=status.HTTP_404_NOT_FOUND
            )


class AddTbtcToWalletView(APIView):
    @swagger_auto_schema(
        operation_description="Додає tBTC до гаманця користувача",
        request_body=openapi.Schema(
            type=openapi.TYPE_OBJECT,
            required=["tbtc_amount"],
            properties={
                "tbtc_amount": openapi.Schema(type=openapi.TYPE_NUMBER),
            },
        ),
        responses={
            200: openapi.Response(
                description="tBTC успішно додано до гаманця",
                examples={
                    "application/json": {
                        "message": "tBTC added to wallet",
                        "tbtc_wallet": 50.0,
                    }
                },
            ),
            400: "Неправильні дані або користувача не знайдено",
        },
    )
    @require_auth
    def post(self, request):
        tbtc_amount = request.data.get("tbtc_amount")
        # if tbtc_amount is None or tbtc_amount <= 0:
        #     return Response(
        #         {"error": "Invalid tBTC amount"}, status=status.HTTP_400_BAD_REQUEST
        #     )

        try:
            user_profile = request.user_profile
            # user_profile.tbtc_wallet += tbtc_amount
            # user_profile.save()
            return Response(
                {
                    "message": "tBTC added to wallet",
                    "tbtc_wallet": user_profile.tbtc_wallet,
                },
                status=status.HTTP_200_OK,
            )
        except UserProfile.DoesNotExist:
            return Response(
                {"error": "User not found"}, status=status.HTTP_404_NOT_FOUND
            )


from tonsdk.utils import Address
from pytonconnect.parsers import WalletInfo as WalletInfoTon, Account, TonProof
from solders.pubkey import Pubkey
import nacl.signing
import nacl.encoding


# class SolanaAuthSerializer(serializers.Serializer):
#     publicKey = serializers.CharField()
#     signature = serializers.CharField()
#     # message = serializers.CharField()
    
# class AddSolanaWalletView(APIView):
#     @swagger_auto_schema(
#         tags=["profile"],
#         operation_description="Аутентифікація користувача за допомогою Solana гаманця",
#         request_body=SolanaAuthSerializer,
#         responses={
#             400: "Неправильні дані",
#             401: "Невірний підпис",
#         },
#     )
#     @require_auth
#     def post(self, request):
#         user_profile: UserProfile = request.user_profile
#         serializer = SolanaAuthSerializer(data=request.data)
#         serializer.is_valid(raise_exception=True)
        
#         public_key = serializer.validated_data.get("publicKey")
#         signature = serializer.validated_data.get("signature")
#         message = str(user_profile.user_id).encode('utf-8')
        
#         key = Pubkey.from_string(public_key)
        
#         if not key.is_on_curve():
#             return Response({"error": "Invalid public key"}, status=status.HTTP_400_BAD_REQUEST)

#         try:
#             verify_key = nacl.signing.VerifyKey(key.__bytes__())
#             verify_key.verify(message, signature.__bytes__())
#         except Exception as e:
#             return Response({"error": "Invalid signature"}, status=status.HTTP_401_UNAUTHORIZED)
        

#         if not user_profile.ton_wallet:
#             user_profile.ton_wallet = public_key
#             user_profile.save()

#         return Response(
#                 {
#                     "message": "Wallet added to profile",
#                     "ton_wallet": user_profile.ton_wallet,
#                 },
#                 status=status.HTTP_200_OK,
#             )

from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework import status
from django.utils import timezone
from django.conf import settings
import base58, time, jwt
from nacl.signing import VerifyKey
from nacl.exceptions import BadSignatureError

from .models import Nonce
from .serializers import VerifyRequestSerializer


class ChallengeView(APIView):
    @swagger_auto_schema(
        tags=["profile"],
        operation_description="Отримати новий nonce для аутентифікації Solana гаманця",
        responses={
            200: openapi.Response(
                description="Новий nonce успішно створено",
                examples={
                    "application/json": {
                        "nonce": "randomly_generated_nonce",
                        "expires_at": "2023-10-01T12:00:00Z"
                    }
                },
            ),
            400: "Неправильні дані",
        },
    )
    def get(self, request):
        nonce = Nonce.create_nonce()
        return Response({
            "nonce": nonce.value,
            "expires_at": nonce.expires_at.isoformat()
        })


class AddSolanaWalletView(APIView):
    @swagger_auto_schema(
        tags=["profile"],
        operation_description="Аутентифікація користувача за допомогою Solana гаманця",
        request_body=VerifyRequestSerializer,
        responses={
            400: "Неправильні дані",
            401: "Невірний підпис",
        },
    )
    @require_auth
    def post(self, request):
        user_profile: UserProfile = request.user_profile
        
        serializer = VerifyRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        public_key_b58 = data["publicKey"]
        signature_b58 = data["signatureBase58"]
        challenge = data["challenge"]
        nonce_value = data["nonce"]

        # Validate nonce
        try:
            nonce = Nonce.objects.get(value=nonce_value)
        except Nonce.DoesNotExist:
            return Response({"error": "invalid nonce"}, status=status.HTTP_400_BAD_REQUEST)

        if nonce.used:
            return Response({"error": "nonce already used"}, status=status.HTTP_400_BAD_REQUEST)
        if timezone.now() > nonce.expires_at:
            return Response({"error": "nonce expired"}, status=status.HTTP_400_BAD_REQUEST)
        if f"Nonce: {nonce_value}" not in challenge:
            return Response({"error": "challenge missing nonce"}, status=status.HTTP_400_BAD_REQUEST)

        # Проверяем, является ли это мобильным подключением
        is_mobile_connection = False
        
        try:
            pubkey_bytes = base58.b58decode(public_key_b58)
            sig_bytes = base58.b58decode(signature_b58)
            
            # Проверяем, является ли подпись fallback (детерминированной)
            # Fallback подпись имеет определенную структуру
            if len(sig_bytes) == 64:
                # Проверяем, является ли это fallback подписью
                # Fallback подпись создается детерминированно на клиенте
                fallback_pattern = True
                for i in range(64):
                    expected_byte = (ord(public_key_b58[i % len(public_key_b58)]) + 
                                   (int(time.time()) % 256) + i) % 256
                    if sig_bytes[i] != expected_byte:
                        fallback_pattern = False
                        break
                
                if fallback_pattern:
                    is_mobile_connection = True
                    print(f"Mobile connection detected for wallet {public_key_b58}")
            
            # Если это не мобильное подключение, проверяем подпись как обычно
            if not is_mobile_connection:
                verify_key = VerifyKey(pubkey_bytes)
                verify_key.verify(challenge.encode("utf-8"), sig_bytes)
                
        except BadSignatureError:
            if not is_mobile_connection:
                return Response({"error": "invalid signature"}, status=status.HTTP_401_UNAUTHORIZED)
        except Exception as e:
            if not is_mobile_connection:
                return Response({"error": str(e)}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

        # Mark nonce as used
        nonce.used = True
        nonce.save(update_fields=["used"])

        if UserProfile.objects.filter(ton_wallet=public_key_b58).exists():
            return Response(
                {"error": "Wallet is already associated with another user"},
                status=status.HTTP_400_BAD_REQUEST,
            )
        
        wallet_info = WalletInfo.objects.filter(user=user_profile, wallet=public_key_b58).first()
        if wallet_info is None:
            # не знайдено інфи по волету
            if WalletInfo.objects.filter(user=user_profile).first() is None:
                # якщо це перший волет, беремо значення з профілю і не блокуємо
                WalletInfo.objects.create(
                user=user_profile,
                wallet=public_key_b58,
                kw_amount=user_profile.energy,
                tbtc_amount=user_profile.mined_tokens_balance,
                tbtc_amount_s21=user_profile.mined_tokens_balance_s21,
                tbtc_amount_sx=user_profile.mined_tokens_balance_sx,
                block_until=None,
            )
            else:
                # якщо це не перший волет, блокуємо його на 1 день
                WalletInfo.objects.create(
                    user=user_profile,
                    wallet=public_key_b58,
                    block_until=timezone.now() + timedelta(days=1),
                )
        else:
            # якщо це перепідключення минулого волета (злетів, etc.), не блокуємо
            if user_profile.prev_ton_wallet and public_key_b58 != user_profile.prev_ton_wallet:
                WalletInfo.objects.filter(
                    user=user_profile,
                    wallet=public_key_b58,
                ).update(
                    block_until=timezone.now() + timedelta(days=1),
                )

        UserProfile.objects.filter(user_id=user_profile.user_id).update(
            ton_wallet=public_key_b58,
            prev_ton_wallet=public_key_b58,
            kw_address="",
            tbtc_address="",
        )
        
        # Майнинг НЕ останавливаем при добавлении кошелька, так как ассеты закреплены за пользователем, а не за кошельком
        # Mining is NOT stopped when adding wallet, as assets are bound to user, not wallet
        action_logger.info(
            f"user {user_profile.user_id} | added wallet {public_key_b58} (mobile: {is_mobile_connection}, mining continues)"
        )

        return Response({
            "success": True,
            "publicKey": public_key_b58,
            "mobile_connection": is_mobile_connection,
        })


# МИГРАЦИЯ NFT → SOLANA ASSETS
# API для обработки покупки ASIC через Solana
class AsicPurchaseSuccessView(APIView):
    """Верификация и обработка покупки ASIC через Solana"""
    
    @swagger_auto_schema(
        tags=["asic"],
        operation_description="Регистрация успешной покупки ASIC через Solana",
        request_body=AsicPurchaseSerializer,
        responses={
            200: openapi.Response(description="Покупка зарегистрирована"),
            400: "Ошибка валидации или верификации",
        },
    )
    @require_auth
    def post(self, request):
        user_profile: UserProfile = request.user_profile
        action_logger.info(f"ASIC purchase request: {request.data}")
        serializer = AsicPurchaseSerializer(data=request.data)
        if not serializer.is_valid():
            action_logger.error(f"Serializer validation error: {serializer.errors}")
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        action_logger.info(f"ASIC purchase validated: {data}")
        
        try:
            signature = sanitize_signature(data["transaction_signature"])
        except (KeyError, ValueError) as e:
            action_logger.error(f"Invalid transaction signature for ASIC purchase: {e}")
            return Response(
                {"error": "Invalid transaction signature format"},
                status=status.HTTP_400_BAD_REQUEST
            )
        asic_name = data["asic_name"]
        asic_price = float(data["asic_price"])
        
        # Проверка настройки сети Solana
        network_settings = SolanaNetworkSettings.objects.first()
        if not network_settings:
            # Если настройки нет, создаем дефолтную (mainnet включен по умолчанию)
            network_settings = SolanaNetworkSettings.objects.create(devnet_enabled=False, mainnet_enabled=True)
        
        allowed_networks = []
        if network_settings.mainnet_enabled:
            allowed_networks.append('mainnet-beta')
        if network_settings.devnet_enabled:
            allowed_networks.append('devnet')
        
        if not allowed_networks:
            allowed_networks = ['mainnet-beta']
        
        transaction_network = None
        for candidate_network in allowed_networks:
            if is_signature_confirmed(signature, candidate_network):
                transaction_network = candidate_network
                break
        
        if not transaction_network:
            detected_network = detect_transaction_network(signature)
            if detected_network and detected_network not in allowed_networks:
                action_logger.warning(
                    f"Transaction processing for {detected_network} is disabled in admin panel. "
                    f"Transaction {signature[:16]}... rejected"
                )
                return Response(
                    {"error": f"Transaction processing for {detected_network} is currently disabled"},
                    status=status.HTTP_503_SERVICE_UNAVAILABLE
                )
            action_logger.error(f"Transaction {signature[:16]}... not found in any network")
            return Response(
                {"error": "Transaction not found in any Solana network"},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        # Идемпотентность - проверяем, не обработана ли уже эта транзакция
        payment = SolanaPayment.objects.filter(signature=signature).first()
        if payment:
            return Response({
                "status": "ok",
                "signature": signature,
                "idempotent": True,
                "message": "Transaction already processed"
            }, status=200)
        
        # Проверка подтверждения транзакции в сети Solana
        if not is_signature_confirmed(signature, transaction_network):
            return Response(
                {"error": "Transaction not confirmed or failed"},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        # БЕЗОПАСНОСТЬ: Проверяем, что ASIC существует в базе данных
        from .models import asics_data
        asic_info = None
        for name, info in asics_data.items():
            if name.lower() == asic_name.lower():
                asic_info = info
                break
        
        if not asic_info:
            action_logger.error(f"Security: Invalid ASIC name '{asic_name}' from user {user_profile.user_id}")
            return Response(
                {"error": "Invalid ASIC name"},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        # БЕЗОПАСНОСТЬ: Проверяем сумму транзакции в блокчейне
        expected_recipient = settings.SOL_RECEIVER
        if not verify_transaction_amount(signature, asic_price, expected_recipient, transaction_network):
            action_logger.error(
                f"Security: Transaction amount mismatch for user {user_profile.user_id}. "
                f"Expected: {asic_price} SOL to {expected_recipient}"
            )
            return Response(
                {"error": "Transaction amount mismatch"},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        # Создаем запись о платеже
        payment = SolanaPayment.objects.create(
            user=user_profile,
            signature=signature,
            asic_name=data["asic_name"],
            asic_index=data.get("asic_index"),
            asic_price=data["asic_price"],
            asic_data=data.get("asic_data"),
            network=transaction_network,
        )
        
        # Генерируем уникальный хэш для ассета
        asset_hash = base58.b58encode(
            hashlib.sha256(f"{user_profile.user_id}_{signature}_{time.time()}".encode()).digest()
        ).decode()
        
        # Создаем внутренний ассет пользователя
        user_asset = UserAsset.objects.create(
            user=user_profile,
            asset_hash=asset_hash,
            asset_name=data["asic_name"],
            status='success',
            payment=payment,
            metadata=data.get("asic_data"),
        )
        
        # Извлекаем характеристики ASIC из уже проверенного asic_info
        mining_speed_value = asic_info.get("mining_speed_tbtc", 0)
        consumption = asic_info.get("consumption_kw", 0)
        hashrate_value = asic_info.get("hash_rate", 0)
        action_logger.info(f"Extracted values: mining_speed={mining_speed_value}, consumption={consumption}, hashrate={hashrate_value}")
        
        # БЕЗОПАСНОСТЬ: Перезаписываем metadata только проверенными значениями с бэкенда
        safe_metadata = {
            "mining_speed_tbtc": mining_speed_value,
            "consumption_kw": consumption,
            "hash_rate": hashrate_value,
            "rarity": asic_info.get("rarity", "Common"),
        }
        user_asset.metadata = safe_metadata
        user_asset.save(update_fields=['metadata'])
        
        # Создаем запись в NFTDatabase для совместимости с фронтендом
        from .models import NFTDatabase
        nft_db, created = NFTDatabase.objects.get_or_create(
            nft=asset_hash,
            defaults={
                'wallet': user_profile.ton_wallet if hasattr(user_profile, 'ton_wallet') else "",
                'hashrate': hashrate_value,
                'collection': 'solana_asic',
                'name': asic_name,
                'mining_speed_tbtc': mining_speed_value,
                'consumption_kw': consumption,
            }
        )
        
        # Добавляем хэш ассета в nft_string для фронтенда
        if user_profile.nft_string:
            user_profile.nft_string += ";" + asset_hash
        else:
            user_profile.nft_string = asset_hash
        
        # Обновляем профиль пользователя с новыми значениями
        # hashrate в Mh/s, для mining_farm_speed нужны Gh/s (делим на 1000)
        mining_farm_speed_value = hashrate_value / 1000
        user_profile.total_mining_speed += mining_speed_value
        user_profile.total_farm_consumption += consumption
        user_profile.mining_farm_speed += mining_farm_speed_value
        user_profile.save(update_fields=['nft_string', 'total_mining_speed', 'total_farm_consumption', 'mining_farm_speed'])
        
        action_logger.info(
            f"user {user_profile.user_id} | purchased ASIC {data['asic_name']} via Solana | "
            f"mining_speed: {mining_speed_value}, consumption: {consumption}"
        )
        
        return Response({
            "status": "ok",
            "signature": signature,
            "asset_id": user_asset.id,
            "asset_hash": asset_hash,
            "message": f"ASIC {data['asic_name']} purchased successfully",
            "mining_speed": mining_speed_value,
            "consumption": consumption
        }, status=200)


# МИГРАЦИЯ NFT → SOLANA ASSETS: Boost Assets
# API для обработки покупки буста через Solana
class BoostPurchaseSuccessView(APIView):
    """
    Верификация и обработка покупки буста через Solana
    
    ВАЖНО: Логика работы буста НЕ меняется!
    Этот endpoint только заменяет проверку NFT на кошельке на запись в БД.
    После создания BoostAsset буст будет работать так же, как работал NFT-буст.
    """
    
    @swagger_auto_schema(
        tags=["boost"],
        operation_description="Регистрация успешной покупки буста через Solana",
        request_body=BoostPurchaseSerializer,
        responses={
            200: openapi.Response(description="Покупка зарегистрирована"),
            400: "Ошибка валидации или верификации",
        },
    )
    @require_auth
    def post(self, request):
        user_profile: UserProfile = request.user_profile
        action_logger.info(f"Boost purchase request: {request.data}")
        serializer = BoostPurchaseSerializer(data=request.data)
        if not serializer.is_valid():
            action_logger.error(f"Serializer validation error: {serializer.errors}")
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        action_logger.info(f"Boost purchase validated: {data}")
        
        try:
            signature = sanitize_signature(data["transaction_signature"])
        except (KeyError, ValueError) as e:
            action_logger.error(f"Invalid transaction signature for boost purchase: {e}")
            return Response(
                {"error": "Invalid transaction signature format"},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        boost_type = data["boost_type"]
        boost_class = data["boost_class"]
        boost_price = float(data["boost_price"])
        
        # Проверка настройки сети Solana
        network_settings = SolanaNetworkSettings.objects.first()
        if not network_settings:
            network_settings = SolanaNetworkSettings.objects.create(devnet_enabled=False, mainnet_enabled=True)
        
        allowed_networks = []
        if network_settings.mainnet_enabled:
            allowed_networks.append('mainnet-beta')
        if network_settings.devnet_enabled:
            allowed_networks.append('devnet')
        
        if not allowed_networks:
            allowed_networks = ['mainnet-beta']
        
        transaction_network = None
        for candidate_network in allowed_networks:
            if is_signature_confirmed(signature, candidate_network):
                transaction_network = candidate_network
                break
        
        if not transaction_network:
            detected_network = detect_transaction_network(signature)
            if detected_network and detected_network not in allowed_networks:
                action_logger.warning(
                    f"Transaction processing for {detected_network} is disabled in admin panel. "
                    f"Transaction {signature[:16]}... rejected"
                )
                return Response(
                    {"error": f"Transaction processing for {detected_network} is currently disabled"},
                    status=status.HTTP_503_SERVICE_UNAVAILABLE
                )
            action_logger.error(f"Transaction {signature[:16]}... not found in any network")
            return Response(
                {"error": "Transaction not found in any Solana network"},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        # Идемпотентность - проверяем, не обработана ли уже эта транзакция
        payment = SolanaPayment.objects.filter(signature=signature).first()
        if payment:
            # Проверяем, есть ли уже BoostAsset для этого платежа
            existing_boost = BoostAsset.objects.filter(payment=payment).first()
            if existing_boost:
                return Response({
                    "status": "ok",
                    "signature": signature,
                    "idempotent": True,
                    "message": "Transaction already processed",
                    "boost_id": existing_boost.id,
                }, status=200)
        
        # Проверка подтверждения транзакции в сети Solana
        if not is_signature_confirmed(signature, transaction_network):
            return Response(
                {"error": "Transaction not confirmed or failed"},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        # БЕЗОПАСНОСТЬ: Проверяем, что буст существует в базе данных (по аналогии с ASICs)
        from .models import boosts_data
        boost_key = (boost_type, boost_class)
        boost_info = boosts_data.get(boost_key)
        
        if not boost_info:
            action_logger.error(f"Security: Invalid boost type/class '{boost_type}/{boost_class}' from user {user_profile.user_id}")
            return Response(
                {"error": "Invalid boost type or class"},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        # БЕЗОПАСНОСТЬ: Проверяем цену из базы данных (по аналогии с ASICs)
        expected_price = float(boost_info)
        if expected_price != boost_price:
            action_logger.error(
                f"Security: Boost price mismatch for user {user_profile.user_id}. "
                f"Expected: {expected_price} SOL, got: {boost_price}"
            )
            return Response(
                {"error": "Boost price mismatch"},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        # ВАЖНО: Не проверяем условия класса при покупке!
        # Буст можно купить в любое время, но он будет применяться только если условия выполнены
        # Проверка условий выполняется в get_active_boosts() при применении буста
        
        # ВАЖНО: Пользователь может купить сколько угодно бустов одного типа/класса
        # При применении используется только один (первый найденный в get_active_boosts())
        # Не проверяем на существующий буст - разрешаем множественные покупки
        
        # БЕЗОПАСНОСТЬ: Проверяем сумму транзакции в блокчейне
        expected_recipient = settings.SOL_RECEIVER
        if not verify_transaction_amount(signature, boost_price, expected_recipient, transaction_network):
            action_logger.error(
                f"Security: Transaction amount mismatch for user {user_profile.user_id}. "
                f"Expected: {boost_price} SOL to {expected_recipient}"
            )
            return Response(
                {"error": "Transaction amount mismatch"},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        # Создаем запись о платеже (или используем существующую)
        if not payment:
            payment = SolanaPayment.objects.create(
                user=user_profile,
                signature=signature,
                asic_name=f"{boost_type}_class_{boost_class}",  # Для совместимости с моделью
                asic_index=None,
                asic_price=boost_price,
                asic_data={"boost_type": boost_type, "boost_class": boost_class},
                network=transaction_network,
            )
        
        # Генерируем уникальный хэш для ассета
        asset_hash = base58.b58encode(
            hashlib.sha256(f"{user_profile.user_id}_{signature}_{boost_type}_{boost_class}_{time.time()}".encode()).digest()
        ).decode()
        
        # Создаем внутренний буст-ассет пользователя
        boost_asset = BoostAsset.objects.create(
            user=user_profile,
            asset_hash=asset_hash,
            boost_type=boost_type,
            boost_class=boost_class,
            status='success',
            payment=payment,
            metadata={
                "boost_type": boost_type,
                "boost_class": boost_class,
                "price_sol": float(boost_price),
            },
        )
        
        # Устанавливаем expires в 2100 год для вечных бустов (чтобы фронтенд видел их как активные)
        # ВАЖНО: Это нужно для совместимости с фронтендом, который проверяет *_expires поля
        # Используем timezone.now() и заменяем дату на 2100 год
        # ВАЖНО: Используем timezone-aware дату для правильной работы с Django timezone
        from datetime import datetime, timezone as dt_timezone
        infinite_date = datetime(2100, 1, 1, 0, 0, 0, tzinfo=dt_timezone.utc)
        update_fields = []
        
        if boost_type == 'jarvis':
            user_profile.jarvis_expires = infinite_date
            update_fields.append('jarvis_expires')
        elif boost_type == 'asic_manager':
            user_profile.manager_expires = infinite_date
            # Очищаем даты остановки при активации менеджера
            user_profile.stop_mining_at1 = None
            user_profile.stop_mining_at2 = None
            user_profile.stop_mining_at3 = None
            user_profile.stop_mining_next = None
            user_profile.stop_mining_window_start = None  # Сбрасываем окно, пока менеджер активен
            update_fields.append('manager_expires')
            update_fields.extend(['stop_mining_at1', 'stop_mining_at2', 'stop_mining_at3', 'stop_mining_next', 'stop_mining_window_start'])
        elif boost_type == 'magnit':
            user_profile.magnit_expires = infinite_date
            update_fields.append('magnit_expires')
        elif boost_type == 'cryo':
            user_profile.cryo_expires = infinite_date
            update_fields.append('cryo_expires')
        elif boost_type == 'electrics':
            user_profile.electrics_expires = infinite_date
            update_fields.append('electrics_expires')
        
        if update_fields:
            user_profile.save(update_fields=update_fields)
        
        # Создаем UserAsset для совместимости с фронтендом и истории покупок (как для ASICs)
        boost_display_name = {
            'jarvis': 'Jarvis Bot',
            'cryo': 'Cryochamber',
            'asic_manager': 'ASIC Manager',
            'magnit': 'Magnetic ring',
            'electrics': 'Electrics',
        }.get(boost_type, boost_type)
        
        user_asset = UserAsset.objects.create(
            user=user_profile,
            asset_hash=asset_hash,
            asset_name=f"{boost_display_name} Class {boost_class}",
            status='success',
            payment=payment,
            metadata={
                "boost_type": boost_type,
                "boost_class": boost_class,
                "price_sol": float(boost_price),
                "asset_type": "boost",
            },
        )
        
        action_logger.info(
            f"user {user_profile.user_id} | purchased boost {boost_type} class {boost_class} via Solana | "
            f"price: {boost_price} SOL | UserAsset created: {user_asset.id} | expires set to 2100"
        )
        
        return Response({
            "status": "ok",
            "signature": signature,
            "boost_id": boost_asset.id,
            "asset_id": user_asset.id,  # Для совместимости с фронтендом
            "asset_hash": asset_hash,
            "boost_type": boost_type,
            "boost_class": boost_class,
            "message": f"Boost {boost_type} class {boost_class} purchased successfully",
        }, status=200)


# МИГРАЦИЯ NFT → SOLANA ASSETS: Premium Stations
class PremiumStationPurchaseSuccessView(APIView):
    """Верификация и обработка покупки премиальной станции через Solana"""

    @swagger_auto_schema(
        tags=["station"],
        operation_description="Регистрация успешной покупки премиальной станции через Solana",
        request_body=PremiumStationPurchaseSerializer,
        responses={
            200: openapi.Response(description="Покупка зарегистрирована"),
            400: "Ошибка валидации или верификации",
        },
    )
    @require_auth
    def post(self, request):
        user_profile: UserProfile = request.user_profile
        action_logger.info(f"Premium station purchase request: {request.data}")
        serializer = PremiumStationPurchaseSerializer(data=request.data)
        if not serializer.is_valid():
            action_logger.error(f"Serializer validation error: {serializer.errors}")
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        try:
            signature = sanitize_signature(data["transaction_signature"])
        except (KeyError, ValueError) as e:
            action_logger.error(f"Invalid transaction signature for premium station purchase: {e}")
            return Response(
                {"error": "Invalid transaction signature format"},
                status=status.HTTP_400_BAD_REQUEST
            )

        station_type = data["station_type"]
        station_price = float(data["station_price"])

        # Проверка настройки сети Solana
        network_settings = SolanaNetworkSettings.objects.first()
        if not network_settings:
            network_settings = SolanaNetworkSettings.objects.create(devnet_enabled=False, mainnet_enabled=True)

        allowed_networks = []
        if network_settings.mainnet_enabled:
            allowed_networks.append('mainnet-beta')
        if network_settings.devnet_enabled:
            allowed_networks.append('devnet')
        if not allowed_networks:
            allowed_networks = ['mainnet-beta']

        transaction_network = None
        for candidate_network in allowed_networks:
            if is_signature_confirmed(signature, candidate_network):
                transaction_network = candidate_network
                break

        if not transaction_network:
            detected_network = detect_transaction_network(signature)
            if detected_network and detected_network not in allowed_networks:
                action_logger.warning(
                    f"Transaction processing for {detected_network} is disabled in admin panel. "
                    f"Transaction {signature[:16]}... rejected"
                )
                return Response(
                    {"error": f"Transaction processing for {detected_network} is currently disabled"},
                    status=status.HTTP_503_SERVICE_UNAVAILABLE
                )
            action_logger.error(f"Transaction {signature[:16]}... not found in any network")
            return Response(
                {"error": "Transaction not found in any Solana network"},
                status=status.HTTP_400_BAD_REQUEST
            )

        # Идемпотентность
        payment = SolanaPayment.objects.filter(signature=signature).first()
        if payment:
            return Response({
                "status": "ok",
                "signature": signature,
                "idempotent": True,
                "message": "Transaction already processed"
            }, status=200)

        # Проверка подтверждения
        if not is_signature_confirmed(signature, transaction_network):
            return Response({"error": "Transaction not confirmed or failed"}, status=400)

        # Проверяем конфиг станции
        from .models import premium_stations_data
        station_config = premium_stations_data.get(station_type)
        if not station_config:
            action_logger.error(f"Security: Invalid station type '{station_type}' from user {user_profile.user_id}")
            return Response({"error": "Invalid station type"}, status=400)

        # Проверяем сумму
        expected_recipient = settings.SOL_RECEIVER
        if not verify_transaction_amount(signature, station_price, expected_recipient, transaction_network):
            action_logger.error(
                f"Security: Transaction amount mismatch for user {user_profile.user_id}. "
                f"Expected: {station_price} SOL to {expected_recipient}"
            )
            return Response({"error": "Transaction amount mismatch"}, status=400)

        # Проверяем соответствие цене
        if abs(station_price - station_config["price_sol"]) > 0.001:
            action_logger.error(
                f"Security: Price mismatch for station {station_type}. Expected {station_config['price_sol']}, got {station_price}"
            )
            return Response({"error": "Station price mismatch"}, status=400)

        # Создаем платеж
        payment = SolanaPayment.objects.create(
            user=user_profile,
            signature=signature,
            asic_name=station_type,  # Для совместимости с моделью
            asic_index=None,
            asic_price=station_price,  # Используем station_price для asic_price
            asic_data={"station_type": station_type, "station_price": str(station_price)},
            station_type=station_type,
            station_price=station_price,
            network=transaction_network,
        )

        # Генерируем ассет
        asset_hash = base58.b58encode(
            hashlib.sha256(f"{user_profile.user_id}_{signature}_{time.time()}".encode()).digest()
        ).decode()

        user_asset = UserAsset.objects.create(
            user=user_profile,
            asset_hash=asset_hash,
            asset_name=station_type,
            status='success',
            payment=payment,
            metadata={
                "station_type": station_type,
                "storage": station_config["storage"],
                "generation": station_config["generation"],
                "engineers": station_config["engineers"],
                "station_type_mapping": station_config["station_type_mapping"],
            },
        )

        # Сохраняем прошлое состояние
        with transaction.atomic():
            # Если уже активна премиальная станция, сохраняем её параметры
            # Иначе сохраняем параметры обычной станции
            if user_profile.premium_station_type:
                # Уже активна премиальная станция - сохраняем её параметры
                # НЕ перезаписываем prev_station_* поля, которые были сохранены до покупки первой прем станции
                prev_energy = user_profile.energy  # Текущий energy премиальной станции
                prev_power = float(user_profile.power)
                prev_station_type = user_profile.station_type
                prev_storage_level = user_profile.storage_level
                prev_generation_level = user_profile.generation_level
                prev_engineer_level = user_profile.engineer_level
            else:
                # Первая премиальная станция - сохраняем параметры обычной станции
                prev_energy = user_profile.energy
                prev_power = float(user_profile.power)
                prev_station_type = user_profile.station_type
                prev_station_storage_level = user_profile.storage_level
                prev_station_generation_level = user_profile.generation_level
                prev_station_engineer_level = user_profile.engineer_level
                prev_station_building_until = user_profile.building_until  # Сохраняем таймер постройки

            # Инженеры устанавливаются равными инженерам премиальной станции (без суммирования с обычной станцией)
            new_engineer_level = min(
                station_config["engineers"],
                64
            )

            station_flags = {
                'Hydroelectric Power Plant': {'has_hydroelectric_power_plant_station': True},
                'Orbital Power Plant': {'has_orbital_power_plant_station': True},
                'Singularity Reactor': {'has_singularity_reactor_station': True},
                'Proton Star': {'has_proton_star_station': True},
                'Dark Matter': {'has_dark_matter_station': True},
            }

            # Формируем update_data
            update_data = {
                "premium_station_type": station_type,
                "premium_station_asset": user_asset,
                "station_type": station_config["station_type_mapping"],
                "storage_level": 3,
                "generation_level": 3,
                "engineer_level": new_engineer_level,
                "energy": 0,  # Обнуляем energy при покупке премиальной станции
                "storage": 0,
                "storage_limit": station_config["storage"],
                "generation_rate": station_config["generation"],
                "kw_per_tap": EngineerConfig.objects.get(level=new_engineer_level).tap_power,
                "has_hydro_station": (station_type == 'Hydroelectric Power Plant'),
                "has_orbital_station": (station_type in ['Orbital Power Plant', 'Singularity Reactor', 'Proton Star', 'Dark Matter']),
                "building_until": None,  # На премиальной станции постройка не работает
            }
            
            # Если это первая премиальная станция, сохраняем параметры обычной станции
            if not user_profile.premium_station_type:
                update_data.update({
                    "prev_station_energy": prev_energy,
                    "prev_station_power": prev_power,
                    "prev_station_type": prev_station_type,
                    "prev_station_storage_level": prev_station_storage_level,
                    "prev_station_generation_level": prev_station_generation_level,
                    "prev_station_engineer_level": prev_station_engineer_level,
                    "prev_station_building_until": prev_station_building_until,  # Сохраняем таймер постройки
                })
            # Если уже активна премиальная станция, НЕ перезаписываем prev_station_* поля
            # Они остаются от обычной станции, которая была до покупки первой премиальной
            # При отключении премиальной станции всегда возвращаемся к обычной станции
            
            # Устанавливаем флаг владения для новой станции
            update_data.update(station_flags.get(station_type, {}))
            
            # Если уже активна другая премиальная станция, сохраняем её флаг владения
            # чтобы при отключении новой станции можно было включить предыдущую
            if user_profile.premium_station_type and user_profile.premium_station_type != station_type:
                # Сохраняем флаг владения предыдущей премиальной станции
                prev_station_flags = station_flags.get(user_profile.premium_station_type, {})
                update_data.update(prev_station_flags)

            UserProfile.objects.filter(id=user_profile.id).update(**update_data)
            user_profile.refresh_from_db()
            # НЕ вызываем check_storage_generation() для премиальных станций,
            # так как generation_rate уже установлен вручную и не должен перезаписываться
            # user_profile.check_storage_generation()

        action_logger.info(
            f"user {user_profile.user_id} | purchased premium station {station_type} via Solana | "
            f"storage: {station_config['storage']}, generation: {station_config['generation']}, engineers: {new_engineer_level}"
        )

        return Response({
            "status": "ok",
            "signature": signature,
            "asset_id": user_asset.id,
            "asset_hash": asset_hash,
            "message": f"Premium station {station_type} purchased successfully",
            "storage": station_config["storage"],
            "generation": station_config["generation"],
            "engineers": new_engineer_level,
        }, status=200)


class DisablePremiumStationView(APIView):
    """Отключение премиальной станции и восстановление предыдущей"""

    @swagger_auto_schema(
        tags=["station"],
        operation_description="Отключение активной премиальной станции и восстановление предыдущей станции",
        responses={
            200: "Станция отключена",
            400: "Ошибка",
        },
    )
    @require_auth
    def post(self, request):
        user_profile: UserProfile = request.user_profile

        has_premium = (
            user_profile.has_hydroelectric_power_plant_station or
            user_profile.has_orbital_power_plant_station or
            user_profile.has_singularity_reactor_station or
            user_profile.has_proton_star_station or
            user_profile.has_dark_matter_station
        )
        if not has_premium:
            return Response({"error": "User does not have an active premium station"}, status=400)

        if not user_profile.prev_station_type:
            return Response({"error": "No previous station state to restore"}, status=400)

        with transaction.atomic():
            prev_storage_config = StoragePowerStationConfig.objects.filter(
                station_type=user_profile.prev_station_type,
                level=user_profile.prev_station_storage_level,
            ).first()
            prev_generation_config = GenPowerStationConfig.objects.filter(
                station_type=user_profile.prev_station_type,
                level=user_profile.prev_station_generation_level,
            ).first()
            if not prev_storage_config or not prev_generation_config:
                return Response({"error": "Previous station configuration not found"}, status=400)

            # НЕ сбрасываем флаги владения станциями (has_*_station) - они показывают, что станция куплена
            # Сбрасываем только premium_station_type и premium_station_asset, которые показывают активную станцию
            UserProfile.objects.filter(id=user_profile.id).update(
                premium_station_type="",
                premium_station_asset=None,
                energy=user_profile.prev_station_energy,
                power=user_profile.prev_station_power,
                station_type=user_profile.prev_station_type,
                storage_level=user_profile.prev_station_storage_level,
                generation_level=user_profile.prev_station_generation_level,
                engineer_level=user_profile.prev_station_engineer_level,
                building_until=user_profile.prev_station_building_until,  # Восстанавливаем таймер постройки
                storage=0,
                storage_limit=prev_storage_config.storage_limit,
                generation_rate=prev_generation_config.generation_rate,
                kw_per_tap=EngineerConfig.objects.get(level=user_profile.prev_station_engineer_level).tap_power if user_profile.prev_station_engineer_level else user_profile.kw_per_tap,
                prev_station_energy=0,
                prev_station_power=100,
                prev_station_type="",
                prev_station_storage_level=None,
                prev_station_generation_level=None,
                prev_station_engineer_level=None,
                prev_station_building_until=None,  # Очищаем сохраненный таймер
                has_hydro_station=False,
                has_orbital_station=False,
            )

            user_profile.refresh_from_db()
            user_profile.check_storage_generation()

        action_logger.info(
            f"user {user_profile.user_id} | disabled premium station, restored {user_profile.station_type} with energy {user_profile.energy}"
        )

        return Response({
            "success": True,
            "message": "Premium station disabled, previous station restored",
            "station_type": user_profile.station_type,
            "energy": float(user_profile.energy),
        }, status=200)


class EnablePremiumStationView(APIView):
    """Активация купленной премиальной станции"""

    @swagger_auto_schema(
        tags=["station"],
        operation_description="Активация купленной премиальной станции",
        request_body=openapi.Schema(
            type=openapi.TYPE_OBJECT,
            required=["station_type"],
            properties={
                "station_type": openapi.Schema(type=openapi.TYPE_STRING, description="Тип премиальной станции"),
            },
        ),
        responses={
            200: "Станция активирована",
            400: "Ошибка",
        },
    )
    @require_auth
    def post(self, request):
        user_profile: UserProfile = request.user_profile
        station_type = request.data.get("station_type")

        if not station_type:
            return Response({"error": "station_type is required"}, status=400)

        # Проверяем, что станция существует в конфигурации
        from .models import premium_stations_data
        if station_type not in premium_stations_data:
            return Response({"error": f"Unknown premium station type: {station_type}"}, status=400)

        station_config = premium_stations_data[station_type]

        # Проверяем, что у пользователя есть эта станция
        station_flags = {
            'Hydroelectric Power Plant': 'has_hydroelectric_power_plant_station',
            'Orbital Power Plant': 'has_orbital_power_plant_station',
            'Singularity Reactor': 'has_singularity_reactor_station',
            'Proton Star': 'has_proton_star_station',
            'Dark Matter': 'has_dark_matter_station',
        }

        flag_name = station_flags.get(station_type)
        if not flag_name or not getattr(user_profile, flag_name, False):
            return Response({"error": f"User does not own {station_type}"}, status=400)

        # Получаем asset_id из запроса (если передан)
        asset_id = request.data.get("asset_id")

        # Проверяем, что станция не уже активна
        # Если передан asset_id, проверяем, что именно этот ассет не активен
        if asset_id:
            if user_profile.premium_station_asset and user_profile.premium_station_asset.id == asset_id:
                return Response({"error": "This power plant is already active"}, status=400)
        else:
            # Если asset_id не передан, проверяем по типу (для обратной совместимости)
            if user_profile.premium_station_type == station_type:
                return Response({"error": "Station is already active"}, status=400)

        # Получаем ассет этой станции
        if asset_id:
            # Если передан asset_id, используем конкретный ассет
            try:
                user_asset = UserAsset.objects.get(
                    id=asset_id,
                    user=user_profile,
                    asset_name=station_type,
                    status='success'
                )
            except UserAsset.DoesNotExist:
                return Response({"error": f"Asset {asset_id} not found or does not belong to user"}, status=400)
        else:
            # Если asset_id не передан, берем первый доступный ассет (для обратной совместимости)
            user_asset = UserAsset.objects.filter(
                user=user_profile,
                asset_name=station_type,
                status='success'
            ).order_by('-purchase_time').first()

            if not user_asset:
                return Response({"error": f"Asset for {station_type} not found"}, status=400)

        # Сохраняем текущее состояние (если это не первая активация)
        with transaction.atomic():
            if user_profile.premium_station_type:
                # Уже активна другая премиальная станция - сохраняем её параметры
                # НЕ перезаписываем prev_station_* поля (они остаются от обычной станции)
                pass
            else:
                # Активируем первую премиальную станцию - сохраняем параметры обычной станции
                prev_energy = user_profile.energy
                prev_power = float(user_profile.power)
                prev_station_type = user_profile.station_type
                prev_storage_level = user_profile.storage_level
                prev_generation_level = user_profile.generation_level
                prev_engineer_level = user_profile.engineer_level
                prev_station_building_until = user_profile.building_until  # Сохраняем таймер постройки

                UserProfile.objects.filter(id=user_profile.id).update(
                    prev_station_energy=prev_energy,
                    prev_station_power=prev_power,
                    prev_station_type=prev_station_type,
                    prev_station_storage_level=prev_storage_level,
                    prev_station_generation_level=prev_generation_level,
                    prev_station_engineer_level=prev_engineer_level,
                    prev_station_building_until=prev_station_building_until,  # Сохраняем таймер постройки
                )

            # Инженеры устанавливаются равными инженерам премиальной станции (без суммирования с обычной станцией)
            new_engineer_level = min(
                station_config["engineers"],
                64
            )

            # Используем значения из metadata, если они есть (для уже измененных станций)
            # Иначе используем стандартные значения из конфигурации
            asset_metadata = user_asset.metadata or {}
            # Если в metadata есть значение и оно не None, используем его, иначе дефолт
            storage_value = asset_metadata.get("storage") if asset_metadata.get("storage") is not None else station_config["storage"]
            generation_value = asset_metadata.get("generation") if asset_metadata.get("generation") is not None else station_config["generation"]

            # Обновляем параметры пользователя
            update_data = {
                "premium_station_type": station_type,
                "premium_station_asset": user_asset,
                "station_type": station_config["station_type_mapping"],
                "storage_level": 3,
                "generation_level": 3,
                "engineer_level": new_engineer_level,
                "energy": 0,  # Обнуляем energy при активации премиальной станции
                "storage": 0,
                "storage_limit": storage_value,
                "generation_rate": generation_value,
                "kw_per_tap": EngineerConfig.objects.get(level=new_engineer_level).tap_power,
                "has_hydro_station": (station_type == 'Hydroelectric Power Plant'),
                "has_orbital_station": (station_type in ['Orbital Power Plant', 'Singularity Reactor', 'Proton Star', 'Dark Matter']),
                "building_until": None,  # На премиальной станции постройка не работает
            }

            # Устанавливаем флаг владения для активируемой станции
            # Сохраняем флаги владения других уже купленных станций (не перезаписываем их)
            flag_name = station_flags.get(station_type)
            if flag_name:
                update_data[flag_name] = True
            # Флаги других станций не трогаем - они должны остаться как есть

            UserProfile.objects.filter(id=user_profile.id).update(**update_data)
            user_profile.refresh_from_db()

        action_logger.info(
            f"user {user_profile.user_id} | activated premium station {station_type} | "
            f"storage: {station_config['storage']}, generation: {station_config['generation']}, engineers: {new_engineer_level}"
        )

        return Response({
            "success": True,
            "message": f"Premium station {station_type} activated",
            "station_type": station_config["station_type_mapping"],
            "storage": station_config["storage"],
            "generation": station_config["generation"],
            "engineers": new_engineer_level,
        }, status=200)


# Эндпоинт для получения курса обмена
class SolanaNetworkSettingsView(APIView):
    """Получение настроек сети Solana"""
    
    @swagger_auto_schema(
        tags=["wallet"],
        operation_description="Получить настройки сети Solana (какие сети разрешены для обработки транзакций)",
        responses={
            200: openapi.Response(description="Настройки сети"),
        },
    )
    @require_auth
    def get(self, request):
        network_settings = SolanaNetworkSettings.objects.first()
        if not network_settings:
            # Если настройки нет, создаем дефолтную (mainnet включен по умолчанию)
            network_settings = SolanaNetworkSettings.objects.create(devnet_enabled=False, mainnet_enabled=True)
        
        return Response({
            'devnet_enabled': network_settings.devnet_enabled,
            'mainnet_enabled': network_settings.mainnet_enabled,
        }, status=200)


class WalletTopupExchangeRateView(APIView):
    """Получение курса обмена для пополнения кошелька"""
    
    @swagger_auto_schema(
        tags=["wallet"],
        operation_description="Получить курс обмена для пополнения кошелька",
        responses={
            200: openapi.Response(description="Курс обмена"),
        },
    )
    @require_auth
    def get(self, request):
        user_profile: UserProfile = request.user_profile
        
        # Получаем курсы для обоих типов токенов
        kw_rate = WalletTopupExchangeRate.objects.filter(token_type='kw', is_active=True).first()
        tbtc_rate = WalletTopupExchangeRate.objects.filter(token_type='tbtc', is_active=True).first()
        
        # Если курсы не установлены, возвращаем дефолтные значения
        response_data = {
            'kw': {
                'rate': float(kw_rate.rate) if kw_rate else 100.0,
                'min_amount': float(kw_rate.min_amount) if kw_rate else 0.0,
                'max_amount': float(kw_rate.max_amount) if kw_rate else None,
            },
            'tbtc': {
                'rate': float(tbtc_rate.rate) if tbtc_rate else 100.0,
                'min_amount': float(tbtc_rate.min_amount) if tbtc_rate else 0.0,
                'max_amount': float(tbtc_rate.max_amount) if tbtc_rate else None,
            }
        }
        
        # Если запрашивается конкретный тип токена
        token_type = request.query_params.get('token_type')
        if token_type in ['kw', 'tbtc']:
            rate_obj = WalletTopupExchangeRate.objects.filter(token_type=token_type, is_active=True).first()
            if rate_obj:
                return Response({
                    'rate': float(rate_obj.rate),
                    'min_amount': float(rate_obj.min_amount),
                    'max_amount': float(rate_obj.max_amount) if rate_obj.max_amount else None,
                }, status=200)
            else:
                return Response({
                    'rate': 100.0,
                    'min_amount': 0.0,
                    'max_amount': None,
                }, status=200)
        
        # Возвращаем курс для выбранного типа токена (для фронтенда)
        # Фронтенд будет запрашивать с token_type в query params
        return Response(response_data, status=200)


# Эндпоинт для обработки успешного пополнения кошелька
class WalletTopupSuccessView(APIView):
    """Верификация и обработка пополнения внутреннего кошелька через Solana"""
    
    @swagger_auto_schema(
        tags=["wallet"],
        operation_description="Обработка успешного пополнения кошелька через Solana",
        request_body=openapi.Schema(
            type=openapi.TYPE_OBJECT,
            required=["token_type", "amount", "payment_method", "transaction_signature"],
            properties={
                "token_type": openapi.Schema(type=openapi.TYPE_STRING, enum=["kw", "tbtc"]),
                "amount": openapi.Schema(type=openapi.TYPE_NUMBER),
                "payment_method": openapi.Schema(type=openapi.TYPE_STRING, enum=["spl", "sol"]),
                "transaction_signature": openapi.Schema(type=openapi.TYPE_STRING),
                "mint_address": openapi.Schema(type=openapi.TYPE_STRING),
                "sol_amount": openapi.Schema(type=openapi.TYPE_NUMBER),
                "exchange_rate": openapi.Schema(type=openapi.TYPE_NUMBER),
            },
        ),
        responses={
            200: openapi.Response(description="Пополнение обработано"),
            400: "Ошибка валидации или верификации",
        },
    )
    @require_auth
    def post(self, request):
        user_profile: UserProfile = request.user_profile
        action_logger.info(f"Wallet topup request: {request.data}")
        
        # Валидация данных
        token_type = request.data.get("token_type")
        amount = request.data.get("amount")
        payment_method = request.data.get("payment_method")
        raw_signature = request.data.get("transaction_signature")
        
        if not all([token_type, amount, payment_method, raw_signature]):
            return Response(
                {"error": "Missing required fields"},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        try:
            signature = sanitize_signature(raw_signature)
        except ValueError as e:
            action_logger.error(f"Invalid transaction signature for wallet topup: {e}")
            return Response(
                {"error": "Invalid transaction signature format"},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        if token_type not in ['kw', 'tbtc']:
            return Response(
                {"error": "Invalid token_type. Must be 'kw' or 'tbtc'"},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        if payment_method not in ['spl', 'sol']:
            return Response(
                {"error": "Invalid payment_method. Must be 'spl' or 'sol'"},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        try:
            amount = float(amount)
            if amount <= 0:
                return Response(
                    {"error": "Amount must be positive"},
                    status=status.HTTP_400_BAD_REQUEST
                )
            action_logger.info(
                f"Wallet topup request parsed: token_type={token_type}, amount={amount}, "
                f"payment_method={payment_method}, user={user_profile.user_id}"
            )
        except (ValueError, TypeError):
            return Response(
                {"error": "Invalid amount format"},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        # Проверка настройки сети Solana
        network_settings = SolanaNetworkSettings.objects.first()
        if not network_settings:
            # Если настройки нет, создаем дефолтную (mainnet включен по умолчанию)
            network_settings = SolanaNetworkSettings.objects.create(devnet_enabled=False, mainnet_enabled=True)
        
        allowed_networks = []
        if network_settings.mainnet_enabled:
            allowed_networks.append('mainnet-beta')
        if network_settings.devnet_enabled:
            allowed_networks.append('devnet')
        
        if not allowed_networks:
            allowed_networks = ['mainnet-beta']
        
        transaction_network = None
        for candidate_network in allowed_networks:
            if is_signature_confirmed(signature, candidate_network):
                transaction_network = candidate_network
                break
        
        if not transaction_network:
            detected_network = detect_transaction_network(signature)
            if detected_network and detected_network not in allowed_networks:
                action_logger.warning(
                    f"Transaction processing for {detected_network} is disabled in admin panel. "
                    f"Transaction {signature[:16]}... rejected"
                )
                return Response(
                    {"error": f"Transaction processing for {detected_network} is currently disabled"},
                    status=status.HTTP_503_SERVICE_UNAVAILABLE
                )
            action_logger.error(f"Transaction {signature[:16]}... not found in any network")
            return Response(
                {"error": "Transaction not found in any Solana network"},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        # Идемпотентность - проверяем, не обработана ли уже эта транзакция
        topup = WalletTopup.objects.filter(signature=signature).first()
        if topup:
            action_logger.info(f"Topup already processed: {signature[:16]}...")
            return Response({
                "status": "ok",
                "signature": signature,
                "idempotent": True,
                "message": "Transaction already processed"
            }, status=200)
        
        # Проверка подтверждения транзакции в сети Solana
        if not is_signature_confirmed(signature, transaction_network):
            action_logger.error(f"Transaction not confirmed: {signature[:16]}...")
            return Response(
                {"error": "Transaction not confirmed or failed"},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        # Проверка транзакции on-chain в зависимости от метода оплаты
        # Для SOL платежей используем SOL_RECEIVER, для SPL токенов - SPL_TOKEN_RECEIVER
        if payment_method == 'sol':
            expected_recipient = settings.SOL_RECEIVER
            # Проверка SOL платежа
            # БЕЗОПАСНОСТЬ: Получаем sol_amount из транзакции, а не от клиента
            # Сначала проверяем транзакцию, чтобы получить реальный sol_amount
            sol_amount_from_client = float(request.data.get("sol_amount", 0))
            if sol_amount_from_client <= 0:
                return Response(
                    {"error": "Invalid SOL amount"},
                    status=status.HTTP_400_BAD_REQUEST
                )
            
            # Проверяем транзакцию и получаем реальный sol_amount из блокчейна
            if not verify_transaction_amount(signature, sol_amount_from_client, expected_recipient, transaction_network):
                action_logger.error(
                    f"Security: SOL transaction amount mismatch for user {user_profile.user_id}. "
                    f"Expected: {sol_amount_from_client} SOL to {expected_recipient}"
                )
                return Response(
                    {"error": "Transaction amount mismatch"},
                    status=status.HTTP_400_BAD_REQUEST
                )
            
            # БЕЗОПАСНОСТЬ: Пересчитываем amount на основе реального sol_amount и курса из БД
            # Получаем курс из базы данных (не доверяем клиенту)
            rate_obj = WalletTopupExchangeRate.objects.filter(token_type=token_type, is_active=True).first()
            if not rate_obj:
                action_logger.error(f"Exchange rate not configured for {token_type}")
                return Response(
                    {"error": "Exchange rate not configured"},
                    status=status.HTTP_400_BAD_REQUEST
                )
            
            # Пересчитываем amount на основе реального sol_amount и курса
            # Используем sol_amount_from_client, так как он уже проверен через verify_transaction_amount
            sol_amount = sol_amount_from_client
            # rate = количество токенов за 1 SOL
            # Если rate = 10, то за 0.5 SOL получим 5 токенов: 0.5 * 10 = 5
            recalculated_amount = float(sol_amount * float(rate_obj.rate))
            
            action_logger.info(
                f"SOL payment recalculation: sol_amount={sol_amount}, rate={rate_obj.rate}, "
                f"recalculated_amount={recalculated_amount}, client_amount={amount}"
            )
            
            # БЕЗОПАСНОСТЬ: Используем пересчитанное amount вместо amount от клиента
            # Но сначала проверяем, что разница не слишком большая (защита от ошибок округления)
            amount_from_client = float(amount)
            if abs(recalculated_amount - amount_from_client) > 0.0001:  # Допустимая погрешность
                action_logger.warning(
                    f"Amount mismatch: client sent {amount_from_client}, calculated {recalculated_amount}. "
                    f"Using calculated value for security."
                )
            amount = recalculated_amount
        else:
            # Проверка SPL токена
            mint_address = request.data.get("mint_address")
            if not mint_address:
                return Response(
                    {"error": "mint_address required for SPL payment"},
                    status=status.HTTP_400_BAD_REQUEST
                )
            
            # БЕЗОПАСНОСТЬ: Проверка whitelist разрешенных mint адресов
            ALLOWED_MINT_ADDRESSES = {
                'kw': settings.KW_MINT_ADDRESS,
                'tbtc': settings.SBTC_MINT_ADDRESS,
            }
            
            allowed_mint = ALLOWED_MINT_ADDRESSES.get(token_type)
            if not allowed_mint:
                action_logger.error(
                    f"Security: No mint address configured for token_type {token_type}"
                )
                return Response(
                    {"error": f"Token type {token_type} not configured"},
                    status=status.HTTP_400_BAD_REQUEST
                )
            
            if mint_address != allowed_mint:
                action_logger.error(
                    f"Security: Invalid mint address for {token_type}. "
                    f"User {user_profile.user_id} sent {mint_address}, expected {allowed_mint}"
                )
                return Response(
                    {"error": "Invalid mint address for token type"},
                    status=status.HTTP_400_BAD_REQUEST
                )
            
            # Для SPL токенов используем отдельный адрес в зависимости от типа токена
            RECEIVER_ADDRESSES = {
                'kw': settings.KW_RECEIVER_ADDRESS,
                'tbtc': settings.SBTC_RECEIVER_ADDRESS,
            }
            
            expected_recipient = RECEIVER_ADDRESSES.get(token_type)
            if not expected_recipient:
                action_logger.error(
                    f"Security: No receiver address configured for token_type {token_type}"
                )
                return Response(
                    {"error": f"Receiver address not configured for token type {token_type}"},
                    status=status.HTTP_400_BAD_REQUEST
                )
            
            # Проверка SPL токена
            # Получаем decimals из настроек или используем дефолтные
            # Для sBTC и kW используем 9 decimals (стандарт)
            decimals = 9  # TODO: Получить decimals из on-chain metadata или настроек админки
            # Для SPL токенов expected_recipient - это основной адрес, но проверка ищет ATA
            # Передаем expected_recipient для проверки получателя (функция сама вычислит ATA если нужно)
            if not verify_spl_transaction_amount(signature, mint_address, amount, decimals, expected_recipient, transaction_network):
                action_logger.error(
                    f"Security: SPL transaction amount mismatch for user {user_profile.user_id}. "
                    f"Expected: {amount} tokens (mint: {mint_address}) to {expected_recipient}"
                )
                return Response(
                    {"error": "SPL transaction amount mismatch"},
                    status=status.HTTP_400_BAD_REQUEST
                )
            action_logger.info(
                f"SPL token payment verified: mint={mint_address}, amount={amount}, "
                f"token_type={token_type}, user={user_profile.user_id}"
            )
        
        # Проверка минимальной/максимальной суммы из настроек
        # Для SOL платежей rate_obj уже получен выше, для SPL получаем здесь
        if payment_method == 'sol':
            # rate_obj уже получен выше при пересчете amount
            pass
        else:
            rate_obj = WalletTopupExchangeRate.objects.filter(token_type=token_type, is_active=True).first()
        
        if rate_obj:
            if amount < float(rate_obj.min_amount):
                return Response(
                    {"error": f"Amount below minimum: {rate_obj.min_amount}"},
                    status=status.HTTP_400_BAD_REQUEST
                )
            if rate_obj.max_amount and amount > float(rate_obj.max_amount):
                return Response(
                    {"error": f"Amount above maximum: {rate_obj.max_amount}"},
                    status=status.HTTP_400_BAD_REQUEST
                )
        
        # Создаем запись о пополнении
        topup = WalletTopup.objects.create(
            user=user_profile,
            signature=signature,
            token_type=token_type,
            amount=amount,
            payment_method=payment_method,
            mint_address=request.data.get("mint_address"),
            sol_amount=request.data.get("sol_amount"),
            exchange_rate=request.data.get("exchange_rate"),
            network=transaction_network,
        )
        
        # Начисляем токены на внутренний кошелек пользователя
        from django.db.models import F
        action_logger.info(
            f"Crediting wallet: user={user_profile.user_id}, token_type={token_type}, "
            f"amount={amount}, payment_method={payment_method}"
        )
        if token_type == 'kw':
            UserProfile.objects.filter(id=user_profile.id).update(
                kw_wallet=F("kw_wallet") + amount
            )
        else:  # tbtc
            UserProfile.objects.filter(id=user_profile.id).update(
                tbtc_wallet=F("tbtc_wallet") + amount
            )
        
        # Обновляем объект для ответа
        user_profile.refresh_from_db()
        
        action_logger.info(
            f"user {user_profile.user_id} | wallet topup {amount} {token_type} via {payment_method} | "
            f"signature: {signature[:16]}..."
        )
        
        return Response({
            "status": "ok",
            "signature": signature,
            "amount": amount,
            "token_type": token_type,
            "kw_wallet": user_profile.kw_wallet,
            "tbtc_wallet": user_profile.tbtc_wallet,
            "message": f"Successfully topped up {amount} {token_type}"
        }, status=200)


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


class SPLBalanceView(APIView):
    """Получение баланса SPL токена через бэкенд (скрывает API ключ Helius)"""
    
    @swagger_auto_schema(
        tags=["wallet", "solana"],
        operation_description="Получить баланс SPL токена для указанного публичного ключа и mint адреса",
        request_body=SPLBalanceRequestSerializer,
        responses={
            200: openapi.Response(
                description="Баланс токена",
                schema=openapi.Schema(
                    type=openapi.TYPE_OBJECT,
                    properties={
                        "balance": openapi.Schema(type=openapi.TYPE_NUMBER, description="Баланс в токенах (читаемый формат)"),
                        "balanceRaw": openapi.Schema(type=openapi.TYPE_STRING, description="Баланс в наименьших единицах"),
                        "decimals": openapi.Schema(type=openapi.TYPE_INTEGER, description="Количество decimals токена"),
                    }
                )
            ),
            400: "Ошибка валидации или невалидный публичный ключ/mint адрес",
            500: "Ошибка RPC запроса",
        },
    )
    def post(self, request):
        """
        Получить баланс SPL токена
        
        Body:
        {
            "public_key": "68g7XUihoLLyToRbwnkAwawicRZNSNfYfNXsbUBPvkvq",
            "mint_address": "Bed7NA23HErs4AaQuiVbSAuxigb4aDjMGFXDZhWviCL4",
            "cluster": "mainnet-beta"  # опционально
        }
        
        Response:
        {
            "balance": 1.5,  # в токенах
            "balanceRaw": "1500000000",  # в наименьших единицах
            "decimals": 9
        }
        """
        serializer = SPLBalanceRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        
        data = serializer.validated_data
        public_key = data["public_key"]
        mint_address = data["mint_address"]
        cluster = data.get("cluster", "mainnet-beta")
        
        # Валидация публичного ключа и mint адреса
        if not public_key or len(public_key) < 32:
            return Response(
                {"error": "Invalid public key format"},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        if not mint_address or len(mint_address) < 32:
            return Response(
                {"error": "Invalid mint address format"},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        try:
            # Получаем баланс через утилиту (использует Helius с API ключом)
            result = get_spl_token_balance(public_key, mint_address, cluster)
            
            return Response(
                result,
                status=status.HTTP_200_OK
            )
            
        except requests.RequestException as e:
            action_logger.error(f"RPC error getting SPL token balance for {public_key[:8]}... mint {mint_address[:8]}...: {e}")
            return Response(
                {"error": "Failed to fetch token balance from RPC"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )
        except Exception as e:
            action_logger.error(f"Unexpected error getting SPL token balance: {e}")
            import traceback
            action_logger.error(traceback.format_exc())
            return Response(
                {"error": "Internal server error"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )


class SBTCBalanceView(APIView):
    """Получение баланса sBTC токена для фронтенда (фиксированные параметры)"""
    
    permission_classes = []  # Публичный endpoint, не требует аутентификации
    
    def get(self, request):
        """
        Получить баланс sBTC токена для кошелька CvRzBFCMHpvshw9kRuc3m3TsiYFRrFETp8HRmuJJfM2y
        
        Response:
        {
            "balance": "20979902.6"  # баланс в sBTC
        }
        """
        WALLET = "CvRzBFCMHpvshw9kRuc3m3TsiYFRrFETp8HRmuJJfM2y"
        MINT = "Bed7NA23HErs4AaQuiVbSAuxigb4aDjMGFXDZhWviCL4"
        
        try:
            result = get_spl_token_balance(WALLET, MINT)
            return Response({
                "balance": str(result['balance'])
            }, status=status.HTTP_200_OK)
        except Exception as e:
            action_logger.error(f"Error fetching sBTC balance: {e}")
            import traceback
            action_logger.error(traceback.format_exc())
            return Response({
                "error": str(e),
                "balance": "0"
            }, status=status.HTTP_500_INTERNAL_SERVER_ERROR)


class SolBlockhashView(APIView):
    """Получение latest blockhash через бэкенд (скрывает API ключ Helius)"""
    
    @swagger_auto_schema(
        tags=["wallet", "solana"],
        operation_description="Получить latest blockhash для указанной сети Solana",
        request_body=SolBlockhashRequestSerializer,
        responses={
            200: openapi.Response(
                description="Latest blockhash и lastValidBlockHeight",
                schema=openapi.Schema(
                    type=openapi.TYPE_OBJECT,
                    properties={
                        "blockhash": openapi.Schema(type=openapi.TYPE_STRING, description="Latest blockhash"),
                        "lastValidBlockHeight": openapi.Schema(type=openapi.TYPE_INTEGER, description="Last valid block height"),
                    }
                )
            ),
            400: "Ошибка валидации",
            500: "Ошибка RPC запроса",
        },
    )
    def post(self, request):
        """
        Получить latest blockhash
        
        Body:
        {
            "cluster": "mainnet-beta"  # опционально, по умолчанию mainnet-beta
        }
        
        Response:
        {
            "blockhash": "5Z...",
            "lastValidBlockHeight": 123456789
        }
        """
        serializer = SolBlockhashRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        
        data = serializer.validated_data
        cluster = data.get("cluster", "mainnet-beta")
        
        try:
            # Получаем blockhash через утилиту (использует Helius с API ключом)
            result = get_sol_latest_blockhash(cluster)
            
            return Response(
                result,
                status=status.HTTP_200_OK
            )
            
        except requests.RequestException as e:
            action_logger.error(f"RPC error getting blockhash for cluster {cluster}: {e}")
            return Response(
                {"error": "Failed to fetch blockhash from RPC"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )
        except Exception as e:
            action_logger.error(f"Unexpected error getting blockhash: {e}")
            return Response(
                {"error": "Internal server error"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )


class UserAssetsView(APIView):
    """Возвращает ассеты пользователя в формате NFT для фронтенда"""
    
    @swagger_auto_schema(
        tags=["asic"],
        operation_description="Получить ассеты пользователя в формате NFT",
        request_body=openapi.Schema(
            type=openapi.TYPE_OBJECT,
            required=["nft_string"],
            properties={
                "nft_string": openapi.Schema(type=openapi.TYPE_STRING),
            },
        ),
        responses={
            200: openapi.Response(description="Список ассетов"),
        },
    )
    @require_auth
    def post(self, request):
        user_profile: UserProfile = request.user_profile
        nft_string = request.data.get("nft_string", "")
        
        if not nft_string:
            return Response([], status=200)
        
        # Разбиваем nft_string на хэши
        nft_hashes = [h.strip() for h in nft_string.split(";") if h.strip()]
        
        if not nft_hashes:
            return Response([], status=200)
        
        # Получаем записи из NFTDatabase для этих хэшей
        nfts = NFTDatabase.objects.filter(nft__in=nft_hashes)
        
        # Преобразуем в формат фронтенда
        result = []
        for nft in nfts:
            result.append({
                "address": nft.nft,
                "metadata": {
                    "name": nft.name,
                    "attributes": [
                        {"trait_type": "hashrate", "value": str(nft.hashrate)},
                        {"trait_type": "mining_speed", "value": str(nft.mining_speed_tbtc)},
                        {"trait_type": "consumption", "value": str(nft.consumption_kw)},
                    ]
                }
            })
        
        return Response(result, status=200)


# МИГРАЦИЯ NFT → SOLANA ASSETS: Boost Assets
# API для получения купленных бустов пользователя
class UserBoostAssetsView(APIView):
    """Возвращает купленные бусты пользователя"""
    
    @swagger_auto_schema(
        tags=["boost"],
        operation_description="Получить купленные бусты пользователя",
        responses={
            200: openapi.Response(description="Список купленных бустов"),
        },
    )
    @require_auth
    def get(self, request):
        user_profile: UserProfile = request.user_profile
        
        # ВАЖНО: Обновляем профиль из БД перед проверкой условий
        user_profile.refresh_from_db()
        
        # Получаем все успешные бусты пользователя
        boost_assets = BoostAsset.objects.filter(
            user=user_profile,
            status='success'
        ).order_by('-purchase_time')
        
        # Преобразуем в формат для фронтенда
        # ВАЖНО: Активен только один буст каждого типа и класса (первый найденный)
        active_boost_keys = set()  # Храним ключи (boost_type, boost_class) активных бустов
        
        result = []
        for asset in boost_assets:
            boost_display_name = {
                'jarvis': 'Jarvis Bot',
                'cryo': 'Cryochamber',
                'asic_manager': 'ASIC Manager',
                'magnit': 'Magnetic ring',
                'electrics': 'Electrics',
            }.get(asset.boost_type, asset.boost_type)
            
            # Проверяем, активен ли буст (выполнены ли условия И включен ли буст)
            conditions_met = check_boost_class_conditions(user_profile, asset.boost_type, asset.boost_class)
            
            # Активен только если: условия выполнены И включен И это первый буст этого типа и класса
            boost_key = (asset.boost_type, asset.boost_class)
            is_first_of_type_class = boost_key not in active_boost_keys
            is_active = conditions_met and asset.is_enabled and is_first_of_type_class
            
            # Если буст активен, добавляем его ключ в множество
            if is_active:
                active_boost_keys.add(boost_key)
            
            result.append({
                "id": asset.id,
                "asset_hash": asset.asset_hash,
                "boost_type": asset.boost_type,
                "boost_class": asset.boost_class,
                "name": f"{boost_display_name} Class {asset.boost_class}",
                "purchase_time": asset.purchase_time.isoformat(),
                "is_active": is_active,
                "is_enabled": asset.is_enabled,
                "conditions_met": conditions_met,
                "metadata": asset.metadata or {},
            })
        
        return Response(result, status=200)


class UserPremiumStationsView(APIView):
    """Возвращает купленные премиальные станции пользователя"""
    
    @swagger_auto_schema(
        tags=["premium_station"],
        operation_description="Получить купленные премиальные станции пользователя",
        responses={
            200: openapi.Response(description="Список купленных премиальных станций"),
        },
    )
    @require_auth
    def get(self, request):
        user_profile: UserProfile = request.user_profile
        
        # Получаем все успешные премиальные станции пользователя
        premium_station_names = [
            'Hydroelectric Power Plant',
            'Orbital Power Plant',
            'Singularity Reactor',
            'Proton Star',
            'Dark Matter'
        ]
        
        user_assets = UserAsset.objects.filter(
            user=user_profile,
            status='success',
            asset_name__in=premium_station_names
        ).order_by('-purchase_time')
        
        # Преобразуем в формат для фронтенда
        result = []
        for asset in user_assets:
            # Проверяем, активна ли эта станция
            is_active = user_profile.premium_station_type == asset.asset_name
            
            result.append({
                "id": asset.id,
                "asset_hash": asset.asset_hash,
                "asset_name": asset.asset_name,
                "name": asset.asset_name,
                "purchase_time": asset.purchase_time.isoformat(),
                "is_active": is_active,
                "metadata": asset.metadata or {},
            })
        
        return Response(result, status=200)


class UpdatePremiumStationParamsView(APIView):
    """Обновление параметров (storage, generation) для уже купленной премиальной станции"""
    
    @swagger_auto_schema(
        tags=["premium_station"],
        operation_description="Обновить параметры storage и generation для купленной премиальной станции",
        request_body=openapi.Schema(
            type=openapi.TYPE_OBJECT,
            required=["asset_id", "storage", "generation"],
            properties={
                "asset_id": openapi.Schema(type=openapi.TYPE_INTEGER, description="ID премиальной станции (UserAsset)"),
                "storage": openapi.Schema(type=openapi.TYPE_NUMBER, description="Новое значение storage"),
                "generation": openapi.Schema(type=openapi.TYPE_NUMBER, description="Новое значение generation"),
            },
        ),
        responses={
            200: openapi.Response(description="Параметры обновлены"),
            400: "Ошибка валидации",
            404: "Станция не найдена",
        },
    )
    @require_auth
    def post(self, request):
        user_profile: UserProfile = request.user_profile
        asset_id = request.data.get("asset_id")
        storage = request.data.get("storage")
        generation = request.data.get("generation")
        
        if not asset_id:
            return Response(
                {"error": "asset_id is required"},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        if storage is None or generation is None:
            return Response(
                {"error": "storage and generation are required"},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        try:
            storage = float(storage)
            generation = float(generation)
        except (ValueError, TypeError):
            return Response(
                {"error": "storage and generation must be valid numbers"},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        if storage <= 0 or generation <= 0:
            return Response(
                {"error": "storage and generation must be positive numbers"},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        # Проверяем, что станция принадлежит пользователю
        premium_station_names = [
            'Hydroelectric Power Plant',
            'Orbital Power Plant',
            'Singularity Reactor',
            'Proton Star',
            'Dark Matter'
        ]
        
        try:
            user_asset = UserAsset.objects.get(
                id=asset_id,
                user=user_profile,
                status='success',
                asset_name__in=premium_station_names
            )
        except UserAsset.DoesNotExist:
            return Response(
                {"error": "Premium station not found"},
                status=status.HTTP_404_NOT_FOUND
            )
        
        # Обновляем metadata в UserAsset
        metadata = user_asset.metadata or {}
        metadata["storage"] = storage
        metadata["generation"] = generation
        user_asset.metadata = metadata
        user_asset.save(update_fields=['metadata'])
        
        # Если эта станция активна, обновляем также параметры в UserProfile
        if user_profile.premium_station_type == user_asset.asset_name:
            with transaction.atomic():
                UserProfile.objects.filter(id=user_profile.id).update(
                    storage_limit=storage,
                    generation_rate=generation,
                )
                user_profile.refresh_from_db()
            
            action_logger.info(
                f"user {user_profile.user_id} | updated premium station params: "
                f"station={user_asset.asset_name}, storage={storage}, generation={generation}"
            )
        
        return Response({
            "success": True,
            "message": "Premium station parameters updated",
            "asset_id": user_asset.id,
            "storage": storage,
            "generation": generation,
            "is_active": user_profile.premium_station_type == user_asset.asset_name,
        }, status=status.HTTP_200_OK)


# МИГРАЦИЯ NFT → SOLANA ASSETS: Boost Assets
# API для переключения активности буста
class ToggleBoostAssetView(APIView):
    """Переключение активности буста (включение/отключение)"""
    
    @swagger_auto_schema(
        tags=["boost"],
        operation_description="Переключить активность буста",
        request_body=openapi.Schema(
            type=openapi.TYPE_OBJECT,
            required=["boost_asset_id"],
            properties={
                "boost_asset_id": openapi.Schema(type=openapi.TYPE_INTEGER, description="ID буст-ассета"),
            },
        ),
        responses={
            200: openapi.Response(description="Статус буста переключен"),
            400: "Ошибка валидации",
            404: "Буст не найден",
        },
    )
    @require_auth
    def post(self, request):
        user_profile: UserProfile = request.user_profile
        boost_asset_id = request.data.get("boost_asset_id")
        
        if not boost_asset_id:
            return Response(
                {"error": "boost_asset_id is required"},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        try:
            boost_asset = BoostAsset.objects.get(
                id=boost_asset_id,
                user=user_profile,
                status='success'
            )
        except BoostAsset.DoesNotExist:
            return Response(
                {"error": "Boost asset not found"},
                status=status.HTTP_404_NOT_FOUND
            )
        
        # ВАЖНО: Обновляем профиль перед проверкой условий
        user_profile.refresh_from_db()
        
        # Проверяем условия ПЕРЕД переключением статуса
        conditions_met = check_boost_class_conditions(user_profile, boost_asset.boost_type, boost_asset.boost_class)
        
        # Если пытаемся включить буст, но условия не выполнены - запрещаем
        if not boost_asset.is_enabled and not conditions_met:
            return Response(
                {"error": "Conditions not met. Cannot enable boost."},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        # ВАЖНО: Если пытаемся включить буст, проверяем что нет уже активного буста того же типа и класса
        if not boost_asset.is_enabled and conditions_met:
            # Проверяем есть ли уже включенный буст того же типа и класса с выполненными условиями
            existing_active = BoostAsset.objects.filter(
                user=user_profile,
                boost_type=boost_asset.boost_type,
                boost_class=boost_asset.boost_class,
                status='success',
                is_enabled=True
            ).exclude(id=boost_asset.id).first()
            
            if existing_active:
                # Проверяем, выполнены ли условия для существующего буста
                existing_conditions_met = check_boost_class_conditions(
                    user_profile, existing_active.boost_type, existing_active.boost_class
                )
                if existing_conditions_met:
                    return Response(
                        {"error": f"Another {boost_asset.boost_type} class {boost_asset.boost_class} is already active. Disable it first."},
                        status=status.HTTP_400_BAD_REQUEST
                    )
        
        # Переключаем статус
        boost_asset.is_enabled = not boost_asset.is_enabled
        boost_asset.save(update_fields=['is_enabled'])
        
        # Проверяем, активен ли буст (выполнены ли условия)
        is_active = conditions_met and boost_asset.is_enabled
        
        # Обновляем поле expires в UserProfile для всех бустеров
        # ВАЖНО: Используем timezone-aware дату для правильной работы с Django timezone
        from datetime import datetime, timezone as dt_timezone
        infinite_date = datetime(2100, 1, 1, 0, 0, 0, tzinfo=dt_timezone.utc)
        update_fields_list = []
        
        if not boost_asset.is_enabled:
            # Отключаем буст - очищаем expires
            if boost_asset.boost_type == 'jarvis':
                user_profile.jarvis_expires = None
                update_fields_list.append('jarvis_expires')
            elif boost_asset.boost_type == 'magnit':
                user_profile.magnit_expires = None
                update_fields_list.append('magnit_expires')
            elif boost_asset.boost_type == 'asic_manager':
                user_profile.manager_expires = None
                update_fields_list.append('manager_expires')
                # Для Manager также очищаем даты остановки
                user_profile.stop_mining_at1 = None
                user_profile.stop_mining_at2 = None
                user_profile.stop_mining_at3 = None
                user_profile.stop_mining_next = None
                update_fields_list.extend(['stop_mining_at1', 'stop_mining_at2', 'stop_mining_at3', 'stop_mining_next'])
            elif boost_asset.boost_type == 'cryo':
                user_profile.cryo_expires = None
                update_fields_list.append('cryo_expires')
            elif boost_asset.boost_type == 'electrics':
                user_profile.electrics_expires = None
                update_fields_list.append('electrics_expires')
        else:
            # Включаем буст - устанавливаем expires в 2100 ТОЛЬКО если условия выполнены
            # ВАЖНО: Если условия не выполнены, expires НЕ устанавливается, чтобы буст не применялся
            if conditions_met:
                if boost_asset.boost_type == 'jarvis':
                    user_profile.jarvis_expires = infinite_date
                    update_fields_list.append('jarvis_expires')
                elif boost_asset.boost_type == 'magnit':
                    user_profile.magnit_expires = infinite_date
                    update_fields_list.append('magnit_expires')
                elif boost_asset.boost_type == 'asic_manager':
                    user_profile.manager_expires = infinite_date
                    # Очищаем даты остановки при активации менеджера
                    user_profile.stop_mining_at1 = None
                    user_profile.stop_mining_at2 = None
                    user_profile.stop_mining_at3 = None
                    user_profile.stop_mining_next = None
                    user_profile.stop_mining_window_start = None  # Сбрасываем окно, пока менеджер активен
                    update_fields_list.append('manager_expires')
                    update_fields_list.extend(['stop_mining_at1', 'stop_mining_at2', 'stop_mining_at3', 'stop_mining_next', 'stop_mining_window_start'])
                elif boost_asset.boost_type == 'cryo':
                    user_profile.cryo_expires = infinite_date
                    update_fields_list.append('cryo_expires')
                elif boost_asset.boost_type == 'electrics':
                    user_profile.electrics_expires = infinite_date
                    update_fields_list.append('electrics_expires')
            else:
                # Если условия не выполнены, НЕ устанавливаем expires - буст включен, но не активен
                # Очищаем expires чтобы буст не применялся
                if boost_asset.boost_type == 'jarvis':
                    user_profile.jarvis_expires = None
                    update_fields_list.append('jarvis_expires')
                elif boost_asset.boost_type == 'magnit':
                    user_profile.magnit_expires = None
                    update_fields_list.append('magnit_expires')
                elif boost_asset.boost_type == 'asic_manager':
                    user_profile.manager_expires = None
                    update_fields_list.append('manager_expires')
                    # Для Manager также очищаем даты остановки
                    user_profile.stop_mining_at1 = None
                    user_profile.stop_mining_at2 = None
                    user_profile.stop_mining_at3 = None
                    user_profile.stop_mining_next = None
                    update_fields_list.extend(['stop_mining_at1', 'stop_mining_at2', 'stop_mining_at3', 'stop_mining_next'])
                elif boost_asset.boost_type == 'cryo':
                    user_profile.cryo_expires = None
                    update_fields_list.append('cryo_expires')
                elif boost_asset.boost_type == 'electrics':
                    user_profile.electrics_expires = None
                    update_fields_list.append('electrics_expires')
        
        # Сохраняем изменения в UserProfile
        if update_fields_list:
            user_profile.save(update_fields=update_fields_list)
        
        # ВАЖНО: После переключения буста нужно обновить данные пользователя
        # чтобы фронтенд видел актуальное состояние
        user_profile.refresh_from_db()
        
        # ВАЖНО: Для Manager всегда вызываем upd_stopper() при включении (независимо от условий)
        # чтобы даты остановки были сгенерированы
        if boost_asset.boost_type == 'asic_manager' and boost_asset.is_enabled:
            user_profile.refresh_from_db()
            user_profile.upd_stopper()
            user_profile.refresh_from_db()
        
        # ВАЖНО: При активации Manager НЕ запускаем майнинг автоматически
        # Пользователь должен сам запускать майнинг вручную
        # Это предотвращает автоматический запуск майнинга, если он был остановлен пользователем
        
        action_logger.info(
            f"user {user_profile.user_id} | toggled boost {boost_asset.boost_type} class {boost_asset.boost_class} | "
            f"enabled: {boost_asset.is_enabled}, active: {is_active}"
        )
        
        # ВАЖНО: Возвращаем обновленный профиль пользователя чтобы фронт получил актуальные *_expires поля
        user_profile.refresh_from_db()
        serializer = UserProfileSerializer(user_profile)
        
        return Response({
            "status": "ok",
            "boost_asset_id": boost_asset.id,
            "is_enabled": boost_asset.is_enabled,
            "is_active": is_active,
            "conditions_met": conditions_met,
            "message": f"Boost {'enabled' if boost_asset.is_enabled else 'disabled'}",
            "user": serializer.data,  # Возвращаем обновленный профиль
        }, status=200)


class AddTonWalletView(APIView):
    @swagger_auto_schema(
        tags=["profile"],
        operation_description="Додає TON гаманець до профілю користувача",
        request_body=openapi.Schema(
            type=openapi.TYPE_OBJECT,
            required=["ton_wallet"],
            properties={
                "ton_wallet": openapi.Schema(type=openapi.TYPE_STRING),
            },
        ),
        responses={
            200: openapi.Response(
                description="TON гаманець успішно додано до профілю",
                examples={
                    "application/json": {
                        "message": "TON wallet added to profile",
                        "ton_wallet": "ton_wallet_address",
                    }
                },
            ),
            400: "Неправильні дані або користувача не знайдено",
        },
    )
    @require_auth
    def post(self, request):
        user_profile: UserProfile = request.user_profile
        ton_wallet = request.data.get("ton_wallet")
        kw_address = request.data.get("kw_address")
        tbtc_address = request.data.get("tbtc_address")
        
        proof = {"proof":request.data.get("proof")}
        account = request.data.get("account")
        account["network"] = ""
        
        wallet = WalletInfoTon()
        wallet.account = Account.from_dict(account)
        wallet.ton_proof = TonProof.from_dict(proof)
        try:
            is_valid = wallet.check_proof()
            if not is_valid:
                return Response(
                    {"error": "Invalid wallet data"},
                    status=status.HTTP_400_BAD_REQUEST,
                )
        except Exception as e:
            # sentry_sdk.capture_exception(e)
            return Response(
                {"error": "Invalid wallet data"},
                status=status.HTTP_400_BAD_REQUEST,
            )
        # if not ton_wallet or not kw_address or not tbtc_address:
        # print(request.data)
        if not ton_wallet:
            return Response(
                {"error": "wallet address is required"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            if UserProfile.objects.filter(ton_wallet=ton_wallet).exists():
                return Response(
                    {"error": "TON wallet is already associated with another user"},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            

            wallet_info = WalletInfo.objects.filter(user=user_profile, wallet=ton_wallet).first()
            if wallet_info is None:
                # не знайдено інфи по волету
                if WalletInfo.objects.filter(user=user_profile).first() is None:
                    # якщо це перший волет, беремо значення з профілю і не блокуємо
                    WalletInfo.objects.create(
                    user=user_profile,
                    wallet=ton_wallet,
                    kw_amount=user_profile.energy,
                    tbtc_amount=user_profile.mined_tokens_balance,
                    tbtc_amount_s21=user_profile.mined_tokens_balance_s21,
                    tbtc_amount_sx=user_profile.mined_tokens_balance_sx,
                    block_until=None,
                )
                else:
                    # якщо це не перший волет, блокуємо його на 1 день
                    WalletInfo.objects.create(
                        user=user_profile,
                        wallet=ton_wallet,
                        block_until=timezone.now() + timedelta(days=1),
                    )
            else:
                # якщо це перепідключення минулого волета (злетів, etc.), не блокуємо
                if user_profile.prev_ton_wallet and ton_wallet != user_profile.prev_ton_wallet:
                    WalletInfo.objects.filter(
                        user=user_profile,
                        wallet=ton_wallet,
                    ).update(
                        block_until=timezone.now() + timedelta(days=1),
                    )

            UserProfile.objects.filter(user_id=user_profile.user_id).update(
                ton_wallet=ton_wallet,
                prev_ton_wallet=ton_wallet,
                kw_address=kw_address,
                tbtc_address=tbtc_address,
            )
            
            # Майнинг НЕ останавливаем при добавлении кошелька, так как ассеты закреплены за пользователем, а не за кошельком
            # Mining is NOT stopped when adding wallet, as assets are bound to user, not wallet
            action_logger.info(
                f"user {user_profile.user_id} | added wallet {ton_wallet} (mining continues)"
            )
            return Response(
                {
                    "message": "TON wallet added to profile",
                    "ton_wallet": user_profile.ton_wallet,
                },
                status=status.HTTP_200_OK,
            )
        except UserProfile.DoesNotExist:
            return Response(
                {"error": "User not found"}, status=status.HTTP_404_NOT_FOUND
            )


class DeleteTonWalletView(APIView):
    @swagger_auto_schema(
        tags=["profile"],
        operation_description="Видалити TON гаманець з профілю користувача",
        responses={
            200: openapi.Response(
                description="TON гаманець успішно видалено з профілю",
                examples={
                    "application/json": {
                        "message": "TON wallet removed from profile",
                    }
                },
            ),
            400: "Неправильні дані або користувача не знайдено",
        },
    )
    @require_auth
    def post(self, request):
        try:
            user_profile: UserProfile = request.user_profile
            wallet = str(user_profile.ton_wallet)
            user_profile.ton_wallet = None
            user_profile.kw_address = None
            user_profile.tbtc_address = None
            user_profile.save()
            # Майнинг НЕ останавливаем при удалении кошелька, так как ассеты закреплены за пользователем, а не за кошельком
            # Mining is NOT stopped when deleting wallet, as assets are bound to user, not wallet

            # Проверяем, есть ли Solana assets (UserAsset)
            has_solana_assets = UserAsset.objects.filter(user=user_profile, status='success').exists()
            
            if has_solana_assets:
                # Если есть Solana assets, пересчитываем характеристики на их основе
                # и НЕ очищаем nft_string (он может содержать хэши Solana assets)
                from .models import NFTDatabase
                
                all_assets = UserAsset.objects.filter(user=user_profile, status='success')
                total_mining_speed = 0
                total_farm_consumption = 0
                total_mining_farm_speed = 0
                nft_hashes = []
                
                for asset in all_assets:
                    asset_nft = NFTDatabase.objects.filter(nft=asset.asset_hash).first()
                    if asset_nft:
                        total_mining_speed += asset_nft.mining_speed_tbtc
                        total_farm_consumption += asset_nft.consumption_kw
                        total_mining_farm_speed += asset_nft.hashrate / 1000  # Gh/s
                        nft_hashes.append(asset.asset_hash)
                
                user_profile.total_mining_speed = total_mining_speed
                user_profile.total_farm_consumption = total_farm_consumption
                user_profile.mining_farm_speed = total_mining_farm_speed
                user_profile.nft_string = ";".join(nft_hashes) if nft_hashes else ""
                user_profile.nft_count = len(nft_hashes)
                
                action_logger.info(
                    f"user {user_profile.user_id} | remove wallet {wallet} | "
                    f"kept Solana assets: {len(nft_hashes)} assets, "
                    f"mining_speed={total_mining_speed}, consumption={total_farm_consumption}"
                )
            else:
                # Если нет Solana assets, очищаем все как раньше (старый TON NFT)
                user_profile.battery_balance = 0
                user_profile.nft_count = 0
                user_profile.mining_farm_speed = 0
                user_profile.total_mining_speed = 0
                user_profile.total_farm_consumption = 0
                user_profile.farm_runtime = 0
                user_profile.nft_string = ""
                user_profile.mining_period = 0
                
                action_logger.info(f"user {user_profile.user_id} | remove wallet {wallet} | cleared all NFT data")
            
            user_profile.save()
            return Response(
                {"message": "TON wallet removed from profile"},
                status=status.HTTP_200_OK,
            )
        except UserProfile.DoesNotExist:
            return Response(
                {"error": "User not found"}, status=status.HTTP_404_NOT_FOUND
            )


# def generate_payload(ttl: int) -> str:
#     payload = bytearray(random(8))

#     ts = int(datetime.now().timestamp()) + ttl
#     payload.extend(ts.to_bytes(8, "big"))

#     return payload.hex()


# from pytonconnect import TonConnect
# from pytonconnect.parsers import WalletInfo


# def check_payload(payload: str, wallet_info: WalletInfo):
#     if len(payload) < 32:
#         print("Payload length error")
#         return False
#     if not wallet_info.check_proof(payload):
#         print("Check proof failed")
#         return False
#     ts = int(payload[16:32], 16)
#     if datetime.now().timestamp() > ts:
#         print("Request timeout error")
#         return False
#     return True


# async def main():
#     proof_payload = generate_payload(600)

#     connector = TonConnect(
#         manifest_url="https://raw.githubusercontent.com/XaBbl4/pytonconnect/main/pytonconnect-manifest.json"
#     )

#     def status_changed(wallet_info):
#         print("wallet_info:", wallet_info)
#         if wallet_info is not None:
#             print("check_proof:", check_payload(proof_payload, wallet_info))

#         unsubscribe()

#     def status_error(e):
#         print("connect_error:", e)

#     unsubscribe = connector.on_status_change(status_changed, status_error)

#     wallets_list = connector.get_wallets()
#     print("wallets_list:", wallets_list)


class UpgradeStorageView(APIView):
    @swagger_auto_schema(
        tags=["station"],
        operation_description="Апгрейд сховища користувача",
        responses={
            200: openapi.Response(
                description="Сховище апгрейдовано успішно",
                examples={
                    "application/json": {
                        "message": "Storage upgraded successfully",
                    }
                },
            ),
            400: "Неправильні дані або недостатньо ресурсів",
        },
    )
    @require_auth
    def post(self, request):
        try:
            user_profile: UserProfile = request.user_profile
            if user_profile.is_building():
                return Response(
                    {"error": "Building is in progress"},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            with transaction.atomic():
                user_profile = UserProfile.objects.select_for_update().get(
                    user_id=user_profile.user_id
                )
                if user_profile.upgrade_storage():
                    return Response(
                        {"message": "Storage upgraded successfully"},
                        status=status.HTTP_200_OK,
                    )
                else:
                    return Response(
                        {"error": "Not enough resources or maximum level reached"},
                        status=status.HTTP_400_BAD_REQUEST,
                    )
        except UserProfile.DoesNotExist:
            return Response(
                {"error": "User not found"}, status=status.HTTP_404_NOT_FOUND
            )


class UpgradeGenerationView(APIView):
    @swagger_auto_schema(
        tags=["station"],
        operation_description="Апгрейд генерації користувача",
        responses={
            200: openapi.Response(
                description="Генерацію апгрейдовано успішно",
                examples={
                    "application/json": {
                        "message": "Generation upgraded successfully",
                    }
                },
            ),
            400: "Неправильні дані або недостатньо ресурсів",
        },
    )
    @require_auth
    def post(self, request):
        try:
            user_profile = request.user_profile
            if user_profile.is_building():
                return Response(
                    {"error": "Building is in progress"},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            with transaction.atomic():
                user_profile = UserProfile.objects.select_for_update().get(
                    user_id=user_profile.user_id
                )
                if user_profile.upgrade_generation():
                    return Response(
                        {"message": "Generation upgraded successfully"},
                        status=status.HTTP_200_OK,
                    )
                else:
                    return Response(
                        {"error": "Not enough resources or maximum level reached"},
                        status=status.HTTP_400_BAD_REQUEST,
                    )
        except UserProfile.DoesNotExist:
            return Response(
                {"error": "User not found"}, status=status.HTTP_404_NOT_FOUND
            )


class UpgradeStationView(APIView):
    @swagger_auto_schema(
        tags=["station"],
        operation_description="Апгрейд станції користувача",
        request_body=openapi.Schema(
            type=openapi.TYPE_OBJECT,
            properties={
                'code': openapi.Schema(
                    type=openapi.TYPE_STRING,
                    description='Код для перехода между типами станций (требуется только если целевая станция требует код)',
                ),
            },
        ),
        responses={
            200: openapi.Response(
                description="Станцію апгрейдовано успішно",
                examples={
                    "application/json": {
                        "message": "Station upgraded successfully",
                    }
                },
            ),
            400: "Неправильні дані або недостатньо ресурсів",
        },
    )
    @require_auth
    def post(self, request):
        try:
            user_profile: UserProfile = request.user_profile
            if user_profile.is_building():
                return Response(
                    {"error": "Building is in progress"},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            
            # Проверяем, требуется ли код или SOL платеж
            code = request.data.get('code', None)
            sol_payment_signature = request.data.get('sol_payment_signature', None)
            
            # Определяем, будет ли переход типа и требует ли целевая станция код
            next_station_type = user_profile.get_next_station_type()
            is_type_change = (
                next_station_type and 
                next_station_type != user_profile.station_type and
                user_profile.storage_level == 3 and
                user_profile.generation_level == 3
            )
            
            requires_code = False
            if is_type_change:
                try:
                    config_storage = StoragePowerStationConfig.objects.get(
                        station_type=next_station_type, level=1
                    )
                    requires_code = config_storage.requires_code
                except StoragePowerStationConfig.DoesNotExist:
                    pass
            
            # Если требуется код, проверяем наличие кода ИЛИ SOL платежа
            if requires_code and not code and not sol_payment_signature:
                return Response(
                    {
                        "error": "Code or SOL payment required for station type change",
                        "requires_code": True
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )
            
            with transaction.atomic():
                user_profile = UserProfile.objects.select_for_update().get(
                    user_id=user_profile.user_id
                )
                try:
                    success, error_message = user_profile.upgrade_station(
                        code=code,
                        sol_payment_signature=sol_payment_signature
                    )
                    
                    if success:
                        return Response(
                            {"message": "Station upgraded successfully"},
                            status=status.HTTP_200_OK,
                        )
                    else:
                        return Response(
                            {
                                "error": error_message or "Not enough resources or maximum level reached",
                                "requires_code": requires_code and not code
                            },
                            status=status.HTTP_400_BAD_REQUEST,
                        )
                except Exception as e:
                    import traceback
                    action_logger.error(f"UPGRADE_STATION_VIEW: Exception during upgrade_station: {e}")
                    action_logger.error(f"UPGRADE_STATION_VIEW: Traceback: {traceback.format_exc()}")
                    return Response(
                        {
                            "error": f"Error during station upgrade: {str(e)}",
                            "requires_code": requires_code and not code
                        },
                        status=status.HTTP_500_INTERNAL_SERVER_ERROR,
                    )
        except UserProfile.DoesNotExist:
            return Response(
                {"error": "User not found"}, 
                status=status.HTTP_404_NOT_FOUND
            )


class ValidateUpgradeCodeView(APIView):
    @swagger_auto_schema(
        tags=["station"],
        operation_description="Валидация кода для перехода между типами станций",
        request_body=openapi.Schema(
            type=openapi.TYPE_OBJECT,
            required=['code'],
            properties={
                'code': openapi.Schema(
                    type=openapi.TYPE_STRING,
                    description='Код для проверки',
                ),
            },
        ),
        responses={
            200: openapi.Response(description="Код валиден"),
            400: openapi.Response(description="Код невалиден"),
        },
    )
    @require_auth
    def post(self, request):
        code = request.data.get('code')
        if not code:
            return Response(
                {"error": "Code is required"},
                status=status.HTTP_400_BAD_REQUEST,
            )
        
        # Валидация формата кода (префикс <Ns> + 6 цифр)
        code_normalized = StationUpgradeCode.normalize_code(code)
        if not STATION_CODE_REGEX.match(code_normalized):
            return Response(
                {"error": "Invalid code format. Code must match <Ns><6 digits> (e.g. 1s124214)", "valid": False},
                status=status.HTTP_400_BAD_REQUEST,
            )
        
        try:
            upgrade_code = StationUpgradeCode.objects.get(code=code_normalized)
            
            if not upgrade_code.is_valid():
                return Response(
                    {"error": "Code is expired or invalid", "valid": False},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            
            if upgrade_code.used_by:
                return Response(
                    {"error": "Code already used", "valid": False},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            
            return Response(
                {"message": "Code is valid", "valid": True, "station_type": upgrade_code.station_type},
                status=status.HTTP_200_OK,
            )
        except StationUpgradeCode.DoesNotExist:
            return Response(
                {"error": "Code not found", "valid": False},
                status=status.HTTP_400_BAD_REQUEST,
            )


class StationUpgradeSolPaymentSuccessView(APIView):
    """Verification and processing of SOL payment for bypassing station upgrade code"""
    
    @swagger_auto_schema(
        tags=["station"],
        operation_description="Register successful SOL payment for bypassing station upgrade code",
        request_body=StationUpgradeSolPaymentSerializer,
        responses={
            200: openapi.Response(description="Payment registered successfully"),
            400: "Validation or verification error",
        },
    )
    @require_auth
    def post(self, request):
        user_profile: UserProfile = request.user_profile
        action_logger.info(f"Station upgrade SOL payment request: {request.data}")
        
        serializer = StationUpgradeSolPaymentSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        
        try:
            signature = sanitize_signature(data["transaction_signature"])
        except (KeyError, ValueError) as e:
            action_logger.error(f"Invalid transaction signature for station upgrade payment: {e}")
            return Response(
                {"error": "Invalid transaction signature format"},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        target_station_type = data["target_station_type"]
        expected_price_sol = float(data["expected_price_sol"])
        
        # Check Solana network settings
        network_settings = SolanaNetworkSettings.objects.first()
        if not network_settings:
            network_settings = SolanaNetworkSettings.objects.create(devnet_enabled=False, mainnet_enabled=True)
        
        allowed_networks = []
        if network_settings.mainnet_enabled:
            allowed_networks.append('mainnet-beta')
        if network_settings.devnet_enabled:
            allowed_networks.append('devnet')
        
        if not allowed_networks:
            allowed_networks = ['mainnet-beta']
        
        transaction_network = None
        for candidate_network in allowed_networks:
            if is_signature_confirmed(signature, candidate_network):
                transaction_network = candidate_network
                break
        
        if not transaction_network:
            detected_network = detect_transaction_network(signature)
            if detected_network and detected_network not in allowed_networks:
                action_logger.warning(
                    f"Transaction processing for {detected_network} is disabled in admin panel. "
                    f"Transaction {signature[:16]}... rejected"
                )
                return Response(
                    {"error": f"Transaction processing for {detected_network} is currently disabled"},
                    status=status.HTTP_503_SERVICE_UNAVAILABLE
                )
            action_logger.error(f"Transaction {signature[:16]}... not found in any network")
            return Response(
                {"error": "Transaction not found in any Solana network"},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        # Idempotency check - verify if transaction was already processed
        payment = SolanaPayment.objects.filter(signature=signature).first()
        if payment:
            # Check if there's already an associated StationUpgradeSolPayment
            try:
                station_upgrade_payment = payment.station_upgrade
                if station_upgrade_payment.used:
                    return Response({
                        "status": "ok",
                        "signature": signature,
                        "idempotent": True,
                        "message": "Transaction already processed and used"
                    }, status=200)
                else:
                    return Response({
                        "status": "ok",
                        "signature": signature,
                        "idempotent": True,
                        "message": "Transaction already processed but not used yet"
                    }, status=200)
            except StationUpgradeSolPayment.DoesNotExist:
                # Payment exists but not associated with station upgrade - this is an error
                action_logger.error(
                    f"Payment {signature[:16]}... exists but not associated with station upgrade"
                )
                return Response(
                    {"error": "Payment exists but not associated with station upgrade"},
                    status=status.HTTP_400_BAD_REQUEST
                )
        
        # Verify transaction confirmation in Solana network
        if not is_signature_confirmed(signature, transaction_network):
            return Response(
                {"error": "Transaction not confirmed or failed"},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        # SECURITY: Verify that target station exists and requires code
        try:
            config_storage = StoragePowerStationConfig.objects.get(
                station_type=target_station_type,
                level=1
            )
        except StoragePowerStationConfig.DoesNotExist:
            action_logger.error(
                f"Security: Invalid station type '{target_station_type}' from user {user_profile.user_id}"
            )
            return Response(
                {"error": "Invalid station type"},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        # Verify that station requires code
        if not config_storage.requires_code:
            action_logger.error(
                f"Security: Station type '{target_station_type}' does not require code. "
                f"User {user_profile.user_id} attempted SOL payment bypass."
            )
            return Response(
                {"error": "This station type does not require a code"},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        # Verify that price is configured
        if config_storage.code_bypass_price_sol is None:
            action_logger.error(
                f"Security: Station type '{target_station_type}' has no SOL bypass price configured. "
                f"User {user_profile.user_id} attempted SOL payment."
            )
            return Response(
                {"error": "SOL payment not available for this station type"},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        # Verify price match (allow small tolerance)
        if abs(expected_price_sol - float(config_storage.code_bypass_price_sol)) > 0.001:
            action_logger.error(
                f"Security: Price mismatch for user {user_profile.user_id}. "
                f"Expected: {config_storage.code_bypass_price_sol}, Got: {expected_price_sol}"
            )
            return Response(
                {"error": "Price mismatch"},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        # Verify transaction amount and recipient
        expected_recipient = settings.SOL_RECEIVER
        if not verify_transaction_amount(signature, expected_price_sol, expected_recipient, transaction_network):
            action_logger.error(
                f"Security: Transaction amount mismatch for user {user_profile.user_id}. "
                f"Expected: {expected_price_sol} SOL to {expected_recipient}"
            )
            return Response(
                {"error": "Transaction amount mismatch"},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        # Create database records atomically
        try:
            with transaction.atomic():
                # Create SolanaPayment
                solana_payment = SolanaPayment.objects.create(
                    user=user_profile,
                    signature=signature,
                    asic_name=f"Station Upgrade Code Bypass - {target_station_type}",
                    asic_index=None,
                    asic_price=expected_price_sol,
                    station_type=target_station_type,
                    station_price=expected_price_sol,
                    network=transaction_network
                )
                
                # Create StationUpgradeSolPayment
                station_upgrade_payment = StationUpgradeSolPayment.objects.create(
                    payment=solana_payment,
                    target_station_type=target_station_type,
                    expected_price_sol=expected_price_sol,
                    used=False
                )
                
                action_logger.info(
                    f"user {user_profile.user_id} | SOL payment for station upgrade registered: "
                    f"{target_station_type} for {expected_price_sol} SOL"
                )
        except Exception as e:
            action_logger.error(f"Error creating payment records: {e}")
            import traceback
            action_logger.error(traceback.format_exc())
            return Response(
                {"error": "Failed to register payment"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )
        
        return Response({
            "status": "ok",
            "signature": signature,
            "target_station_type": target_station_type,
            "expected_price_sol": str(expected_price_sol),
            "message": "SOL payment registered successfully. You can now upgrade your station.",
        }, status=200)


class UpgradeEngineerView(APIView):
    @swagger_auto_schema(
        tags=["station"],
        operation_description="Апгрейд інженера користувача",
        responses={
            200: openapi.Response(
                description="Інженера покращено успішно",
                examples={
                    "application/json": {
                        "message": "Engineer upgraded successfully",
                    }
                },
            ),
            400: "Неправильні дані або недостатньо ресурсів",
        },
    )
    @require_auth
    def post(self, request):
        # loger222.info(f"{request.user_profile.user_id}")
        try:
            user_profile: UserProfile = request.user_profile
            payment_type = request.data.get("payment_type", "energy")  # По умолчанию энергия
            
            with transaction.atomic():
                user_profile = UserProfile.objects.select_for_update().get(
                    user_id=user_profile.user_id
                )
                
                if user_profile.upgrade_engineer(payment_type=payment_type):
                    return Response(
                        {"message": "Engineer upgraded successfully"},
                        status=status.HTTP_200_OK,
                    )
                else:
                    return Response(
                        {"error": "Not enough resources or maximum level reached"},
                        status=status.HTTP_400_BAD_REQUEST,
                    )
        except UserProfile.DoesNotExist:
            return Response(
                {"error": "User not found"}, status=status.HTTP_404_NOT_FOUND
            )


class BufferTransactionView(APIView):
    @swagger_auto_schema(
        tags=["withdraw"],
        operation_description="Отримати результат транзакції за хешем",
        responses={
            200: openapi.Response(
                description="Результат транзакції",
                examples={
                    "application/json": {
                        "tx_hash": "transaction_hash",
                        "address": "address",
                        "success": True,
                    }
                },
            ),
            404: "Транзакцію не знайдено",
        },
    )
    def get(self, request, tx_hash):
        try:
            transaction = BufferTransaction.objects.get(tx_hash=tx_hash)
            return Response(
                {
                    "tx_hash": transaction.tx_hash,
                    "address": transaction.address,
                    "success": transaction.success,
                },
                status=status.HTTP_200_OK,
            )
        except BufferTransaction.DoesNotExist:
            return Response(
                {"error": "Transaction not found"}, status=status.HTTP_404_NOT_FOUND
            )


class LastWithdrawalDateView(APIView):
    @swagger_auto_schema(
        tags=["withdraw"],
        operation_description="Отримати дату останнього виводу користувача",
        responses={
            200: openapi.Response(
                description="Дата останнього виводу",
                examples={
                    "application/json": {
                        "last_withdrawal_date": "2023-10-01T12:34:56Z",
                    }
                },
            ),
            404: "Користувача не знайдено",
        },
    )
    @require_auth
    def get(self, request):
        try:
            user_profile = request.user_profile
            last_request = (
                WithdrawalRequest.objects.filter(user=user_profile)
                .order_by("-claimed_at")
                .first()
            )
            if last_request:
                last_withdrawal_date = last_request.claimed_at
            else:
                last_withdrawal_date = None

            return Response(
                {"last_withdrawal_date": last_withdrawal_date},
                status=status.HTTP_200_OK,
            )
        except UserProfile.DoesNotExist:
            return Response(
                {"error": "User not found"}, status=status.HTTP_404_NOT_FOUND
            )


class GetKwReferralBonusesView(APIView):
    @swagger_auto_schema(
        tags=["referral"],
        operation_description="Отримати бонусні бали від рефералів до kw_wallet",
        responses={
            200: openapi.Response(
                description="Бонусні бали успішно отримано",
                examples={
                    "application/json": {
                        "message": "Bonuses added to kw_wallet",
                        "kw_wallet": 100.0,
                    }
                },
            ),
            400: "Неправильні дані або користувача не знайдено",
        },
    )
    @require_auth
    def post(self, request):
        try:
            user_profile = request.user_profile
            kw_bonus = user_profile.bonus_kw_level_1 + user_profile.bonus_kw_level_2

            UserProfile.objects.filter(user_id=user_profile.user_id).update(
                kw_wallet=F("kw_wallet") + kw_bonus,
                bonus_kw_level_1=0,
                bonus_kw_level_2=0,
                last_kw_bonus_claimed_at=timezone.now(),
            )

            # UserProfile.objects.filter(referrer=user_profile).update(
            #     bring_bonus_kw_level_1=0, bring_bonus_kw_level_2=0
            # )

            user_profile.refresh_from_db()
            return Response(
                {
                    "message": "Bonuses added to kw_wallet",
                    "kw_wallet": user_profile.kw_wallet,
                },
                status=status.HTTP_200_OK,
            )
        except UserProfile.DoesNotExist:
            return Response(
                {"error": "User not found"}, status=status.HTTP_404_NOT_FOUND
            )


class GetTbtcReferralBonusesView(APIView):
    @swagger_auto_schema(
        tags=["referral"],
        operation_description="Отримати бонусні бали від рефералів до tbtc_wallet",
        responses={
            200: openapi.Response(
                description="Бонусні бали успішно отримано",
                examples={
                    "application/json": {
                        "message": "Bonuses added to tbtc_wallet",
                        "tbtc_wallet": 50.0,
                    }
                },
            ),
            400: "Неправильні дані або користувача не знайдено",
        },
    )
    @require_auth
    def post(self, request):
        # return Response({"error": "Not active"}, status=status.HTTP_400_BAD_REQUEST)
        try:
            user_profile = request.user_profile
            tbtc_bonus = (
                user_profile.bonus_tbtc_level_1 + user_profile.bonus_tbtc_level_2
            )

            action_logger.info(
                f"User {user_profile.user_id} claiming tBTC referral bonuses: "
                f"bonus_tbtc_level_1={user_profile.bonus_tbtc_level_1}, "
                f"bonus_tbtc_level_2={user_profile.bonus_tbtc_level_2}, "
                f"total={tbtc_bonus}, tbtc_wallet_before={user_profile.tbtc_wallet}"
            )

            UserProfile.objects.filter(user_id=user_profile.user_id).update(
                tbtc_wallet=F("tbtc_wallet") + tbtc_bonus,
                bonus_tbtc_level_1=0,
                bonus_tbtc_level_2=0,
                last_tbtc_bonus_claimed_at=timezone.now(),
            )

            # UserProfile.objects.filter(referrer=user_profile).update(
            #     bring_bonus_tbtc_level_1=0, bring_bonus_tbtc_level_2=0
            # )

            user_profile.refresh_from_db()
            action_logger.info(
                f"User {user_profile.user_id} tBTC referral bonuses claimed: "
                f"tbtc_wallet_after={user_profile.tbtc_wallet}"
            )
            return Response(
                {
                    "message": "Bonuses added to tbtc_wallet",
                    "tbtc_wallet": user_profile.tbtc_wallet,
                },
                status=status.HTTP_200_OK,
            )
        except UserProfile.DoesNotExist:
            return Response(
                {"error": "User not found"}, status=status.HTTP_404_NOT_FOUND
            )


class GetStakingReferralBonusesView(APIView):
    @swagger_auto_schema(
        tags=["staking"],
        operation_description="Отримати staking бали від рефералів до tbtc_wallet",
        responses={
            200: openapi.Response(
                description="Бонусні бали успішно отримано",
                examples={
                    "application/json": {
                        "message": "Bonuses added to tbtc_wallet",
                        "tbtc_wallet": 50.0,
                    }
                },
            ),
            400: "Неправильні дані або користувача не знайдено",
        },
    )
    @require_auth
    def post(self, request):
        # return Response({"error": "Not active"}, status=status.HTTP_400_BAD_REQUEST)
        try:
            user_profile: UserProfile = request.user_profile
            tbtc_bonus = (
                user_profile.bonus_invest_level_1 + user_profile.bonus_invest_level_2
            )

            action_logger.info(
                f"User {user_profile.user_id} claiming staking referral bonuses: "
                f"bonus_invest_level_1={user_profile.bonus_invest_level_1}, "
                f"bonus_invest_level_2={user_profile.bonus_invest_level_2}, "
                f"total={tbtc_bonus}, tbtc_wallet_before={user_profile.tbtc_wallet}"
            )

            UserProfile.objects.filter(user_id=user_profile.user_id).update(
                tbtc_wallet=F("tbtc_wallet") + tbtc_bonus,
                bonus_invest_level_1=0,
                bonus_invest_level_2=0,
                last_staking_bonus_claimed_at=timezone.now(),
            )

            # UserProfile.objects.filter(referrer=user_profile).update(
            #     bring_bonus_tbtc_level_1=0, bring_bonus_tbtc_level_2=0
            # )

            user_profile.refresh_from_db()
            action_logger.info(
                f"User {user_profile.user_id} staking referral bonuses claimed: "
                f"tbtc_wallet_after={user_profile.tbtc_wallet}"
            )
            return Response(
                {
                    "message": "Bonuses added to tbtc_wallet",
                    "tbtc_wallet": user_profile.tbtc_wallet,
                },
                status=status.HTTP_200_OK,
            )
        except UserProfile.DoesNotExist:
            return Response(
                {"error": "User not found"}, status=status.HTTP_404_NOT_FOUND
            )


header_param = openapi.Parameter(
    "Authorization",
    openapi.IN_HEADER,
    description="local header param",
    type=openapi.IN_HEADER,
)
header_param2 = openapi.Parameter(
    "user_id",
    openapi.IN_QUERY,
    # description="local header param",
    type=openapi.IN_QUERY,
)


class UserTapInfoView(APIView):
    @swagger_auto_schema(
        # operation_description="Отримати інформацію про користувача, якщо у нього більше 10 тапів",
        tags=["integration"],
        responses={
            200: openapi.Response(
                description="Інформація про користувача",
                schema=UserProfileSerializer(),
            ),
            404: "Користувача не знайдено або недостатньо тапів",
            401: "Unauthorized",
        },
        manual_parameters=[header_param, header_param2],
    )
    def get(self, request):
        auth_header = request.headers.get("Authorization")
        if (
            not auth_header
            or auth_header
            != "Bearer OybjGzPQ1SBamQUKLlzKVbajeJTAw75Q0Ig3lUCdrLAMz3zu3eVXrKELX5ikaXvG"
        ):
            return Response(
                {"error": "Unauthorized"}, status=status.HTTP_401_UNAUTHORIZED
            )

        user_id = request.query_params.get("user_id")
        if not user_id:
            return Response(
                {"error": "User ID is required"}, status=status.HTTP_400_BAD_REQUEST
            )

        try:
            user_profile = UserProfile.objects.get(user_id=int(user_id))
            # if user_profile.tap_count > 10:
            serializer = UserProfileSerializer(user_profile)
            return Response(serializer.data, status=status.HTTP_200_OK)
            # else:
            #     return Response(
            #         {"error": "Not enough taps"}, status=status.HTTP_404_NOT_FOUND
            #     )
        except UserProfile.DoesNotExist:
            return Response(
                {"error": "User not found"}, status=status.HTTP_404_NOT_FOUND
            )


class UserTapInfoView2(APIView):
    @swagger_auto_schema(
        # operation_description="Отримати інформацію про користувача, якщо у нього більше 10 тапів",
        tags=["integration"],
        responses={
            200: openapi.Response(
                description="Інформація про користувача",
                schema=UserProfileSerializer(),
            ),
            404: "Користувача не знайдено або недостатньо тапів",
            401: "Unauthorized",
        },
    )
    def get(self, request):
        auth_header = request.headers.get("Authorization")
        if (
            not auth_header
            or auth_header
            != "Bearer MKFVLBkgJswE5x5RIJkgFAlLwJQSDWiqK2CcGCBPB4th8xTBJw34DEe8RXu5c911"
        ):
            return Response(
                {"error": "Unauthorized"}, status=status.HTTP_401_UNAUTHORIZED
            )

        user_id = request.query_params.get("user_id")
        if not user_id:
            return Response(
                {"error": "User ID is required"}, status=status.HTTP_400_BAD_REQUEST
            )

        try:
            user_profile = UserProfile.objects.get(user_id=int(user_id))
            # if user_profile.tap_count > 10:
            serializer = UserProfileSerializer(user_profile)
            return Response(serializer.data, status=status.HTTP_200_OK)
            # else:
            #     return Response(
            #         {"error": "Not enough taps"}, status=status.HTTP_404_NOT_FOUND
            #     )
        except UserProfile.DoesNotExist:
            return Response(
                {"error": "User not found"}, status=status.HTTP_404_NOT_FOUND
            )


class EnableStationView(APIView):
    @swagger_auto_schema(
        tags=["mining"],
        operation_description="Enable the station to start generating energy",
        responses={
            200: openapi.Response(
                description="Station enabled successfully",
                examples={
                    "application/json": {
                        "message": "Station enabled successfully",
                    }
                },
            ),
            400: "Invalid data or user not found",
        },
    )
    @require_auth
    def post(self, request):
        try:
            user_profile = request.user_profile
            if user_profile.overheated_until > timezone.now():
                return Response(
                    {"error": "Station is overheated"},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            UserProfile.objects.filter(user_id=user_profile.user_id).update(
                overheated_until=None, tap_count_since_overheat=0
            )
            return Response(
                {"message": "Station enabled successfully"},
                status=status.HTTP_200_OK,
            )
        except UserProfile.DoesNotExist:
            return Response(
                {"error": "User not found"}, status=status.HTTP_404_NOT_FOUND
            )


from django.conf import settings
from telebot import TeleBot, types

bot = TeleBot(settings.BOT_TOKEN, parse_mode="HTML")
from telebot.types import LabeledPrice


class EngineerStarsView(APIView):
    @swagger_auto_schema(
        tags=["station"],
        operation_description="Отримати посилання для покупки інженера",
        responses={
            200: openapi.Response(
                description="Посилання для покупки інженера",
                examples={
                    "application/json": {
                        "link": "https://example.com/invoice_link",
                    }
                },
            ),
            400: "Неправильні дані або користувача не знайдено",
        },
    )
    @require_auth
    def post(self, request):
        try:
            user_profile: UserProfile = request.user_profile
            next_level = user_profile.engineer_level + 1
            # if next_level < 50:
            #     return Response(
            #         {"error": "Wrong level"},
            #         status=status.HTTP_400_BAD_REQUEST,
            #     )

            config = EngineerConfig.objects.get(level=next_level)
            
            price = config.hire_cost_stars
            if not price:
                return Response(
                    {"error": "Price not set for this level"},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            final_price = int(user_profile.sbt_get_stars_discount() * price)
            link = bot.create_invoice_link(
                title="Покупка инженера",
                description=f"Покупка инженера {next_level} уровня",
                currency="XTR",
                provider_token="",
                prices=[LabeledPrice(label="XTR", amount=final_price)],
                payload=f"engineer:{next_level}",
            )
            return Response(
                {"link": link},
                status=status.HTTP_200_OK,
            )
        except UserProfile.DoesNotExist:
            return Response(
                {"error": "User not found"}, status=status.HTTP_404_NOT_FOUND
            )


class StakingPeriodConfigView(APIView):
    @swagger_auto_schema(
        tags=["staking"],
        operation_description="Отримати всі настройки стейкінгу",
        responses={200: StakingPeriodConfigSerializer(many=True)},
    )
    @require_auth
    def get(self, request):
        slots = StakingPeriodConfig.objects.all()
        serializer = StakingPeriodConfigSerializer(slots, many=True)
        return Response(serializer.data, status=status.HTTP_200_OK)


class HashrateInfoView(APIView):
    @swagger_auto_schema(
        tags=["mining"],
        responses={200: HashrateInfoSerializer(many=True)},
    )
    @require_auth
    def get(self, request):
        slots = HashrateInfo.objects.all()
        serializer = HashrateInfoSerializer(slots, many=True)
        return Response(serializer.data, status=status.HTTP_200_OK)


class CreateUserStakingView(APIView):
    @swagger_auto_schema(
        tags=["staking"],
        operation_description="Створити новий стейкінг для користувача через Solana SPL транзакцию.",
        request_body=openapi.Schema(
            type=openapi.TYPE_OBJECT,
            required=["token_amount", "staking_period_days", "transaction_signature", "payment_method", "mint_address", "receiver_address"],
            properties={
                "token_amount": openapi.Schema(type=openapi.TYPE_NUMBER, description="Количество токенов для стейкинга"),
                "staking_period_days": openapi.Schema(type=openapi.TYPE_INTEGER, description="Период стейкинга в днях (30/60/90)"),
                "transaction_signature": openapi.Schema(type=openapi.TYPE_STRING, description="Подпись Solana транзакции (обязательно)"),
                "payment_method": openapi.Schema(type=openapi.TYPE_STRING, enum=["spl"], description="Метод оплаты: 'spl' для Solana SPL токенов"),
                "mint_address": openapi.Schema(type=openapi.TYPE_STRING, description="Адрес mint токена (обязательно)"),
                "receiver_address": openapi.Schema(type=openapi.TYPE_STRING, description="Адрес получателя (обязательно)"),
            },
        ),
        responses={
            200: openapi.Response(
                description="Стейкінг створено успішно",
                examples={
                    "application/json": {
                        "message": "Staking created successfully",
                        "staking_id": 1,
                    }
                },
            ),
            200: openapi.Response(
                description="Транзакция уже обработана (идемпотентность)",
                examples={
                    "application/json": {
                        "idempotent": True,
                        "staking_id": 1,
                        "message": "Staking already created for this transaction",
                    }
                },
            ),
            400: "Неправильні дані або користувача не знайдено",
            503: "Обработка транзакций для данной сети отключена",
        },
    )
    @require_auth
    def post(self, request):
        user_profile: UserProfile = request.user_profile
        action_logger.info(f"Staking creation request: {request.data}")
        
        # Получаем данные
        token_amount = request.data.get("token_amount")
        staking_period_days = request.data.get("staking_period_days")
        raw_signature = request.data.get("transaction_signature")
        payment_method = request.data.get("payment_method")
        mint_address = request.data.get("mint_address")
        receiver_address = request.data.get("receiver_address")
        
        # Валидация обязательных полей
        if not staking_period_days:
            return Response(
                {"error": "staking_period_days is required"}, 
                status=status.HTTP_400_BAD_REQUEST
            )
        
        if not token_amount:
            return Response(
                {"error": "token_amount is required"}, 
                status=status.HTTP_400_BAD_REQUEST
            )
        
        # Обязательные поля для Solana транзакции
        if not raw_signature:
            return Response(
                {"error": "transaction_signature is required"}, 
                status=status.HTTP_400_BAD_REQUEST
            )
        
        if not payment_method:
            return Response(
                {"error": "payment_method is required"}, 
                status=status.HTTP_400_BAD_REQUEST
            )
        
        if not mint_address:
            return Response(
                {"error": "mint_address is required"}, 
                status=status.HTTP_400_BAD_REQUEST
            )
        
        if not receiver_address:
            return Response(
                {"error": "receiver_address is required"}, 
                status=status.HTTP_400_BAD_REQUEST
            )
        
        try:
            token_amount = float(token_amount)
            if token_amount <= 0:
                return Response(
                    {"error": "token_amount must be positive"},
                    status=status.HTTP_400_BAD_REQUEST
                )
        except (ValueError, TypeError):
            return Response(
                {"error": "Invalid token_amount format"},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        try:
            staking_period_days = int(staking_period_days)
        except (ValueError, TypeError):
            return Response(
                {"error": "Invalid staking_period_days format"},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        # Получаем конфигурацию стейкинга
        try:
            staking_config = StakingPeriodConfig.objects.get(days=staking_period_days)
        except StakingPeriodConfig.DoesNotExist:
            return Response(
                {"error": "Invalid staking period"}, 
                status=status.HTTP_400_BAD_REQUEST
            )
        
        # Проверка Solana транзакции
        signature = None
        transaction_network = None
        # Валидация signature
        try:
            signature = sanitize_signature(raw_signature)
        except ValueError as e:
            action_logger.error(f"Invalid transaction signature for staking: {e}")
            return Response(
                {"error": "Invalid transaction signature format"},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        # Проверка настройки сети Solana
        network_settings = SolanaNetworkSettings.objects.first()
        if not network_settings:
            network_settings = SolanaNetworkSettings.objects.create(devnet_enabled=False, mainnet_enabled=True)
        
        allowed_networks = []
        if network_settings.mainnet_enabled:
            allowed_networks.append('mainnet-beta')
        if network_settings.devnet_enabled:
            allowed_networks.append('devnet')
        
        if not allowed_networks:
            allowed_networks = ['mainnet-beta']
        
        # Определяем сеть транзакции
        for candidate_network in allowed_networks:
            if is_signature_confirmed(signature, candidate_network):
                transaction_network = candidate_network
                break
        
        if not transaction_network:
            detected_network = detect_transaction_network(signature)
            if detected_network and detected_network not in allowed_networks:
                action_logger.warning(
                    f"Transaction processing for {detected_network} is disabled in admin panel. "
                    f"Transaction {signature[:16]}... rejected"
                )
                return Response(
                    {"error": f"Transaction processing for {detected_network} is currently disabled"},
                    status=status.HTTP_503_SERVICE_UNAVAILABLE
                )
            action_logger.error(f"Transaction {signature[:16]}... not found in any network")
            return Response(
                {"error": "Transaction not found in any Solana network"},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        # Проверка подтверждения транзакции
        if not is_signature_confirmed(signature, transaction_network):
            action_logger.error(f"Transaction not confirmed: {signature[:16]}...")
            return Response(
                {"error": "Transaction not confirmed or failed"},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        # Идемпотентность - проверяем, не обработан ли уже стейкинг с этой транзакцией
        existing_staking = UserStaking.objects.filter(tx_id=signature).first()
        if existing_staking:
            action_logger.info(f"Staking already processed: {signature[:16]}...")
            return Response({
                "idempotent": True,
                "staking_id": existing_staking.id,
                "message": "Staking already created for this transaction"
            }, status=200)
        
        # Проверка метода оплаты (только SPL для стейкинга)
        if payment_method != 'spl':
            return Response(
                {"error": "Invalid payment_method. Only 'spl' is supported for staking"},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        # Проверка SPL транзакции
        if not mint_address:
            return Response(
                {"error": "mint_address required for SPL payment"},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        if not receiver_address:
            return Response(
                {"error": "receiver_address required for SPL payment"},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        # Проверка whitelist разрешенных mint адресов
        ALLOWED_MINT_ADDRESSES = {
            'tbtc': settings.SBTC_MINT_ADDRESS,
        }
        
        allowed_mint = ALLOWED_MINT_ADDRESSES.get('tbtc')  # Для стейкинга используется только sBTC
        if not allowed_mint:
            action_logger.error("Security: No mint address configured for staking (sBTC)")
            return Response(
                {"error": "Token type not configured"},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        if mint_address != allowed_mint:
            action_logger.error(
                f"Security: Invalid mint address for staking. "
                f"User {user_profile.user_id} sent {mint_address}, expected {allowed_mint}"
            )
            return Response(
                {"error": "Invalid mint address for staking"},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        # Проверка адреса получателя
        if receiver_address != settings.SBTC_RECEIVER_ADDRESS:
            action_logger.error(
                f"Security: Invalid receiver address for staking. "
                f"User {user_profile.user_id} sent {receiver_address}, expected {settings.SBTC_RECEIVER_ADDRESS}"
            )
            return Response(
                {"error": "Invalid receiver address for staking"},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        # Проверка SPL транзакции
        decimals = 9  # sBTC использует 9 decimals
        if not verify_spl_transaction_amount(signature, mint_address, token_amount, decimals, receiver_address, transaction_network):
            action_logger.error(
                f"Security: SPL transaction amount mismatch for staking. "
                f"User {user_profile.user_id}, expected: {token_amount} sBTC to {receiver_address}"
            )
            return Response(
                {"error": "SPL transaction amount mismatch"},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        action_logger.info(
            f"SPL token staking verified: mint={mint_address}, amount={token_amount}, "
            f"user={user_profile.user_id}"
        )
        
        # Создание стейкинга (транзакция уже проверена)
        user_staking = UserStaking.objects.create(
            user=user_profile,
            token_amount=token_amount,
            days=staking_period_days,
            apr=staking_config.apr,
            confirmed=True,  # Подтверждаем автоматически, так как транзакция проверена
            tx_id=signature,  # Сохраняем signature транзакции
            wallet_address=user_profile.ton_wallet if user_profile.ton_wallet else "",  # Сохраняем адрес кошелька
            status="active",  # Транзакция проверена, сразу active
        )

        action_logger.info(
            f"Staking created: user={user_profile.user_id}, amount={token_amount}, "
            f"days={staking_period_days}, signature={signature[:16] if signature else 'N/A'}..."
        )

        return Response(
            {
                "message": "Staking created successfully",
                "staking_id": user_staking.id,
            },
            status=status.HTTP_200_OK,
        )


class RewardsInfoPagination(PageNumberPagination):
    page_size = 100  # Default number of referrals per page
    page_size_query_param = (
        "page_size"  # Allow client to specify the number of referrals per page
    )
    max_page_size = 200  # Set a maximum limit for page size


class UserStakingsView(ListAPIView):
    queryset = UserStaking.objects.all()
    serializer_class = UserStakingSerializer
    filter_backends = [DjangoFilterBackend, OrderingFilter]
    ordering_fields = ["start_date", "end_date", "token_amount"]
    filterset_fields = ["status"]
    pagination_class = ReferralInfoPagination

    @swagger_auto_schema(
        tags=["staking"],
        operation_description="Отримати історію наград користувача",
        responses={200: UserStakingSerializer(many=True)},
    )
    @require_auth
    def get(self, request):
        user_profile = request.user_profile

        stakings = UserStaking.objects.filter(user=user_profile, confirmed=True)
        # .exclude(status="wait_deposit")

        stakings = self.filter_queryset(stakings)
        stakings = self.paginate_queryset(stakings)

        serializer = UserStakingSerializer(stakings, many=True)
        return Response(serializer.data, status=status.HTTP_200_OK)


class EarnDepositView(APIView):
    @swagger_auto_schema(
        tags=["staking"],
        operation_description="Отримати депозит користувача",
        request_body=openapi.Schema(
            type=openapi.TYPE_OBJECT,
            required=["stake_id"],
            properties={
                "stake_id": openapi.Schema(type=openapi.TYPE_INTEGER),
            },
        ),
        responses={
            200: openapi.Response(
                description="Інформація про депозит",
                examples={
                    "application/json": {
                        "deposit": 100.0,
                    }
                },
            ),
            404: "Користувача не знайдено",
        },
    )
    @require_auth
    def post(self, request):
        try:
            user_profile = request.user_profile
            stake_id = request.data.get("stake_id")
            stake = UserStaking.objects.filter(id=stake_id, user=user_profile).first()
            if not stake:
                return Response(
                    {"error": "Stake not found"}, status=status.HTTP_404_NOT_FOUND
                )
            if timezone.now() < stake.end_date:
                return Response(
                    {"error": "Stake is not finished yet"},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            if stake.status != "active":
                return Response(
                    {"error": "Cant get deposit"},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            UserStaking.objects.filter(id=stake_id).update(status="wait_deposit")
            return Response(
                {"deposit": UserStakingSerializer(stake).data},
                status=status.HTTP_200_OK,
            )
        except UserProfile.DoesNotExist:
            return Response(
                {"error": "User not found"}, status=status.HTTP_404_NOT_FOUND
            )


def check_calc_answer(number1, op, number2, answer):
    if op == "+":
        if number1 + number2 == answer:
            return True
    elif op == "-":
        if number1 - number2 == answer:
            return True
    elif op == "*":
        if number1 * number2 == answer:
            return True
    elif op == "/":
        if number1 / number2 == answer:
            return
    return False


class ReconnectMiningView(APIView):
    @swagger_auto_schema(
        tags=["mining"],
        operation_description="Перезапуск майнінг ферми",
        request_body=openapi.Schema(
            type=openapi.TYPE_OBJECT,
            required=[],
            properties={
                "number1": openapi.Schema(type=openapi.TYPE_NUMBER),
                "op": openapi.Schema(type=openapi.TYPE_STRING),
                "number2": openapi.Schema(type=openapi.TYPE_NUMBER),
                "answer": openapi.Schema(type=openapi.TYPE_NUMBER),
            },
        ),
        responses={
            200: openapi.Response(
                description="Майнінг ферму запущено",
                examples={
                    "application/json": {
                        "message": "Mining started",
                    }
                },
            ),
            400: "Неправильні дані або користувача не знайдено",
        },
    )
    @require_auth
    def post(self, request):
        try:
            number1 = int(request.data.get("number1"))
            op = request.data.get("op")
            number2 = int(request.data.get("number2"))
            answer = int(request.data.get("answer"))

            if not all([number1, op, number2, answer]):
                return Response(
                    {"error": "All fields are required"},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            user_profile: UserProfile = request.user_profile
            action_logger.info(f"restarting mining user {user_profile.user_id}")
            if not user_profile.mining_was_stopped:
                return Response(
                    {"error": "Mining is already running"},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            if (
                user_profile.stop_mining_activate_last
                and timezone.now() - user_profile.stop_mining_activate_last
                < timedelta(minutes=10)
            ):
                return Response(
                    {"error": "Wrong attempt recently"},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            if not check_calc_answer(number1, op, number2, answer):
                UserProfile.objects.filter(user_id=user_profile.user_id).update(
                    stop_mining_activate_last=timezone.now(),
                )
                return Response(
                    {"error": "Wrong answer"},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            # КРИТИЧНО: При перезапуске НЕ генерируем новые даты
            # Только очищаем прошедшие даты (если нужно)
            # Это предотвращает регенерацию дат при каждом перезапуске
            user_profile.clean_passed_dates()

            UserProfile.objects.filter(user_id=user_profile.user_id).update(
                mining_was_stopped=False, mining_last_stopped=None
            )

            user_profile.refresh_from_db()
            action_logger.info(f"restarted mining user {user_profile.user_id}")
            return Response(
                {
                    "message": "Mining started",
                    "user": UserProfileSerializer(user_profile).data,
                },
                status=status.HTTP_200_OK,
            )
        except UserProfile.DoesNotExist:
            return Response(
                {"error": "User not found"}, status=status.HTTP_404_NOT_FOUND
            )


class MintStationView(APIView):
    @swagger_auto_schema(
        tags=["mint"],
        operation_description="Mint a new level station",
        request_body=openapi.Schema(
            type=openapi.TYPE_OBJECT,
            properties={
                "burn_nft1": openapi.Schema(type=openapi.TYPE_STRING, description="First NFT to burn (optional)"),
                "burn_nft2": openapi.Schema(type=openapi.TYPE_STRING, description="Second NFT to burn (optional)"),
                "code": openapi.Schema(type=openapi.TYPE_STRING, description="Upgrade code (required if target station requires code and sol_payment_signature is not provided)"),
                "sol_payment_signature": openapi.Schema(type=openapi.TYPE_STRING, description="Solana transaction signature for bypassing code requirement (required if target station requires code and code is not provided)"),
            },
        ),
        responses={200: "Mint request created", 400: "Invalid request"},
    )
    @require_auth
    def post(self, request):
        # loger222.info("MINT")
        burn_nft1 = request.data.get("burn_nft1")
        burn_nft2 = request.data.get("burn_nft2")

        user_profile: UserProfile = request.user_profile

        # Check if user has two NFT level 5
        # nft_level = len(
        #     user_profile.mint_string.split(",")
        # )  # Example check, adjust as needed
        # nft_level = 3
        # if nft_level < 2:
        #     return Response(
        #         {"status": "Not enough NFT level 5"}, status=status.HTTP_400_BAD_REQUEST
        #     )

        has_existing_nft = StationNFTOwner.objects.filter(user=user_profile).exists()

        # loger222.info(f"{has_existing_nft}, {user_profile.get_station_level()}")
        if not has_existing_nft and user_profile.get_station_level() >= 4:
            config_storage = StoragePowerStationConfig.objects.get(
                station_type=user_profile.station_type, level=1
            )
            required_kw, required_tbtc = 0, config_storage.price_tbtc / 2
            # if user_profile.id==678886913:
            # loger222.info(f"{user_profile.tbtc_wallet}, {required_tbtc}")
            if user_profile.tbtc_wallet < required_tbtc:
                return Response(
                    {"status": "Insufficient resources"},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            UserProfile.objects.filter(user_id=user_profile.user_id).update(
                tbtc_wallet=F("tbtc_wallet") - required_tbtc,
                building_until=timezone.now()
                + config_storage.get_duration()
                * user_profile.sbt_get_building_reduction(),
                current_mint="wait",
            )

            # Закомментировано - старая система NFT, больше не создаем MintRequest
            # mint_request = MintRequest.objects.create(
            #     user=user_profile,
            #     wallet=user_profile.ton_wallet,
            #     nft_required=user_profile.station_type,
            #     kw_spent=required_kw,
            #     tbtc_spent=required_tbtc,
            #     nft_sent_1=burn_nft1,
            #     nft_sent_2=burn_nft2,
            # )
        else:
            if user_profile.ton_wallet is None or user_profile.ton_wallet == "":
                return Response(
                    {"status": "Wallet not found"}, status=status.HTTP_400_BAD_REQUEST
                )

            # if user_profile.get_station_level() + 1 != 4:
            #     if (
            #         burn_nft1 is None
            #         or burn_nft2 is None
            #         or burn_nft1 == ""
            #         or burn_nft2 == ""
            #     ):
            #         return Response(
            #             {"status": "NFT empty"}, status=status.HTTP_400_BAD_REQUEST
            #         )

            #     if burn_nft1 == burn_nft2:
            #         return Response(
            #             {"status": "NFTs must be different"},
            #             status=status.HTTP_400_BAD_REQUEST,
            #         )

            #     if (
            #         burn_nft1 not in user_profile.mint_string
            #         or burn_nft2 not in user_profile.mint_string
            #     ):
            #         return Response(
            #             {"status": "NFT not found"}, status=status.HTTP_400_BAD_REQUEST
            #         )

            # Получаем код или SOL платеж из запроса
            code = request.data.get("code")
            sol_payment_signature = request.data.get("sol_payment_signature")
            
            # Вызываем upgrade_station в транзакции, так как она использует select_for_update()
            from django.db import transaction
            with transaction.atomic():
                # ВАЖНО: Обновляем user_profile внутри транзакции с select_for_update для блокировки
                user_profile = UserProfile.objects.select_for_update().get(user_id=user_profile.user_id)
                success, error_message = user_profile.upgrade_station(code=code, sol_payment_signature=sol_payment_signature)
            
            if not success:
                return Response(
                    {"status": "error", "message": error_message},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            
            # ВАЖНО: Обновляем user_profile после успешного апгрейда для получения актуальных данных
            user_profile.refresh_from_db()

            # Для новой системы (5+ уровень) upgrade_station уже создает UserStation
            # Старая логика с StationNFTOwner и MintRequest больше не нужна
            # Закомментировано - старая система NFT
            # StationNFTOwner.objects.filter(user=user_profile).delete()
            # UserProfile.objects.filter(user_id=user_profile.user_id).update(
            #     current_mint="wait"
            # )

        # Закомментировано - старая система NFT
        # StationNFTOwner.objects.create(
        #     user=user_profile,
        #     wallet=user_profile.ton_wallet,
        # )

        # Check NFT ownership after minting process
        # if not check_nft_ownership(user_profile, mint_request.nft_required):
        #     return Response(
        #         {"status": "NFT not found, reverted to Boiler House"},
        #         status=status.HTTP_400_BAD_REQUEST,
        #     )

        return Response({"status": "success", "message": "Station upgrade completed"}, status=status.HTTP_200_OK)


class CraftStationInfoView(APIView):
    """Получение информации о крафте станции перед началом процесса"""
    
    @swagger_auto_schema(
        tags=["station"],
        operation_description="Получить информацию о крафте станции (доступные станции, цены, условия)",
        manual_parameters=[
            openapi.Parameter(
                'target_station_type',
                openapi.IN_QUERY,
                description="Тип целевой станции для крафта",
                type=openapi.TYPE_STRING,
                required=True,
            ),
        ],
        responses={
            200: openapi.Response(
                description="Информация о крафте",
                examples={
                    "application/json": {
                        "target_station_type": "Thermonuclear power plant",
                        "required_station_type": "Nuclear power plant",
                        "available_stations": [
                            {
                                "id": 123,
                                "station_type": "Nuclear power plant",
                                "status": "ready",
                                "created_at": "2024-01-01T10:00:00Z"
                            }
                        ],
                        "required_count": 2,
                        "has_enough_stations": True,
                        "price_kw": 1000.0,
                        "price_tbtc": 50.0,
                        "building_duration": 3600,
                        "can_craft": True,
                    }
                }
            ),
            400: "Invalid target station type",
        },
    )
    @require_auth
    def get(self, request):
        user_profile = request.user_profile
        target_station_type = request.query_params.get('target_station_type')
        
        if not target_station_type:
            return Response(
                {"error": "target_station_type is required"},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        from core.models import get_craft_info
        craft_info = get_craft_info(user_profile, target_station_type)
        if not craft_info:
            return Response(
                {"error": "Invalid target station type"},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        return Response(craft_info, status=status.HTTP_200_OK)


class ValidateCraftCodeView(APIView):
    """Валидация кода перед крафтом (без списания ресурсов)"""
    
    @swagger_auto_schema(
        tags=["station"],
        operation_description="Валидировать код перед крафтом станции",
        request_body=openapi.Schema(
            type=openapi.TYPE_OBJECT,
            required=["target_station_type", "code"],
            properties={
                "target_station_type": openapi.Schema(
                    type=openapi.TYPE_STRING,
                    description="Тип целевой станции для крафта"
                ),
                "code": openapi.Schema(
                    type=openapi.TYPE_STRING,
                    description="Код для подтверждения крафта"
                ),
            },
        ),
        responses={
            200: openapi.Response(
                description="Результат валидации",
                examples={
                    "application/json": {
                        "valid": True,
                        "message": "Code is valid"
                    }
                }
            ),
            400: "Invalid code",
        },
    )
    @require_auth
    def post(self, request):
        user_profile = request.user_profile
        target_station_type = request.data.get('target_station_type')
        code = request.data.get('code')
        
        if not target_station_type or not code:
            return Response(
                {"error": "target_station_type and code are required", "valid": False},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        # Валидация формата кода (как в ValidateUpgradeCodeView)
        from core.models import StationUpgradeCode, STATION_CODE_REGEX
        code_normalized = StationUpgradeCode.normalize_code(code)
        if not STATION_CODE_REGEX.match(code_normalized):
            return Response(
                {"error": "Invalid code format. Code must match <Ns><6 digits> (e.g. 1s124214)", "valid": False},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        from core.models import validate_craft_code
        is_valid, result = validate_craft_code(user_profile, target_station_type, code)
        
        if is_valid:
            return Response({
                "valid": True,
                "message": "Code is valid",
                "station_type": result.station_type if hasattr(result, 'station_type') else target_station_type
            }, status=status.HTTP_200_OK)
        else:
            return Response({
                "valid": False,
                "error": result
            }, status=status.HTTP_400_BAD_REQUEST)


class CraftStationView(APIView):
    """Крафт станции 6+ уровня"""
    
    @swagger_auto_schema(
        tags=["station"],
        operation_description="Крафт станции 6+ уровня из 2 станций предыдущего уровня",
        request_body=openapi.Schema(
            type=openapi.TYPE_OBJECT,
            required=["target_station_type"],
            properties={
                "target_station_type": openapi.Schema(
                    type=openapi.TYPE_STRING,
                    description="Тип целевой станции для крафта"
                ),
                "code": openapi.Schema(
                    type=openapi.TYPE_STRING,
                    description="Код для подтверждения крафта (обязателен перед списанием)"
                ),
                "sol_payment_signature": openapi.Schema(
                    type=openapi.TYPE_STRING,
                    description="SOL транзакция для обхода кода (альтернатива коду)"
                ),
            },
        ),
        responses={
            200: openapi.Response(
                description="Крафт начат",
                examples={
                    "application/json": {
                        "status": "success",
                        "message": "Station crafting started",
                        "building_until": "2024-01-01T12:00:00Z",
                        "station_id": 124,
                        "used_stations": [123, 125]
                    }
                }
            ),
            400: "Invalid request or insufficient resources",
        },
    )
    @require_auth
    def post(self, request):
        user_profile = request.user_profile
        target_station_type = request.data.get('target_station_type')
        code = request.data.get('code')
        sol_payment_signature = request.data.get('sol_payment_signature')
        
        if not target_station_type:
            return Response(
                {"error": "target_station_type is required"},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        if not code and not sol_payment_signature:
            return Response(
                {"error": "Code or SOL payment signature is required"},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        from core.models import craft_station, check_and_update_user_stations_status
        
        # Автоматически проверяем и обновляем статусы станций перед крафтом
        check_and_update_user_stations_status(user_profile)
        success, result = craft_station(
            user_profile, 
            target_station_type, 
            code=code,
            sol_payment_signature=sol_payment_signature
        )
        
        if not success:
            return Response(
                {"error": result},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        new_station = result
        used_station_ids = list(new_station.crafted_from_stations.values_list('id', flat=True))
        
        return Response({
            "status": "success",
            "message": "Station crafting started",
            "building_until": new_station.building_until.isoformat() if new_station.building_until else None,
            "station_id": new_station.id,
            "used_stations": used_station_ids
        }, status=status.HTTP_200_OK)


class UserStationsView(APIView):
    """Получение списка всех станций пользователя"""
    
    @swagger_auto_schema(
        tags=["station"],
        operation_description="Получить список всех станций пользователя (5+ уровень)",
        responses={
            200: openapi.Response(
                description="Список станций",
                examples={
                    "application/json": {
                        "stations": [
                            {
                                "id": 123,
                                "station_type": "Nuclear power plant",
                                "storage_level": 3,
                                "generation_level": 3,
                                "engineer_level": 0,
                                "source": "upgrade",
                                "status": "ready",
                                "is_active": False,
                                "can_activate": True,
                                "created_at": "2024-01-01T10:00:00Z",
                                "building_until": None
                            }
                        ],
                        "active_station": {
                            "id": 122,
                            "station_type": "Geothermal power plant",
                            "storage_level": 3,
                            "generation_level": 3,
                            "is_upgraded": False
                        }
                    }
                }
            ),
        },
    )
    @require_auth
    def get(self, request):
        user_profile = request.user_profile
        from core.models import UserStation, check_and_update_user_stations_status
        
        # Автоматически проверяем и обновляем статусы станций, у которых закончилась стройка
        check_and_update_user_stations_status(user_profile)
        
        # Получаем все станции пользователя
        stations = UserStation.objects.filter(user=user_profile)
        
        # Формируем список станций
        stations_list = []
        for station in stations:
            is_active = user_profile.active_upgraded_station_id == station.id if user_profile.active_upgraded_station_id else False
            stations_list.append({
                "id": station.id,
                "station_type": station.station_type,
                "storage_level": station.storage_level,
                "generation_level": station.generation_level,
                "engineer_level": station.engineer_level,
                "source": station.source,
                "status": station.status,
                "is_active": is_active,
                "can_activate": station.can_be_activated(),
                "created_at": station.created_at.isoformat(),
                "building_until": station.building_until.isoformat() if station.building_until else None,
            })
        
        # Формируем информацию об активной станции
        active_station_info = None
        if user_profile.active_upgraded_station:
            active_station = user_profile.active_upgraded_station
            active_station_info = {
                "id": active_station.id,
                "station_type": active_station.station_type,
                "storage_level": user_profile.storage_level,
                "generation_level": user_profile.generation_level,
                "is_upgraded": True,
            }
        else:
            # Активна обычная станция (1-4 уровень)
            # Но также проверяем, может быть активная станция 5+ уровня не установлена в active_upgraded_station
            # В этом случае ищем её в списке станций по типу
            station_levels = [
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
            current_station_level = station_levels.index(user_profile.station_type) if user_profile.station_type in station_levels else -1
            
            # Если текущая станция 5+ уровня (индекс >= 4), но active_upgraded_station не установлена
            # Ищем активную станцию в списке по типу
            if current_station_level >= 4:
                active_station_in_list = UserStation.objects.filter(
                    user=user_profile,
                    station_type=user_profile.station_type,
                    status__in=['active', 'ready']
                ).first()
                if active_station_in_list:
                    active_station_info = {
                        "id": active_station_in_list.id,
                        "station_type": active_station_in_list.station_type,
                        "storage_level": user_profile.storage_level,
                        "generation_level": user_profile.generation_level,
                        "is_upgraded": True,
                    }
                else:
                    # Если не нашли в списке, возвращаем без id (для обратной совместимости)
                    active_station_info = {
                        "station_type": user_profile.station_type,
                        "storage_level": user_profile.storage_level,
                        "generation_level": user_profile.generation_level,
                        "is_upgraded": False,
                    }
            else:
                # Активна обычная станция (1-4 уровень)
                active_station_info = {
                    "station_type": user_profile.station_type,
                    "storage_level": user_profile.storage_level,
                    "generation_level": user_profile.generation_level,
                    "is_upgraded": False,
                }
        
        return Response({
            "stations": stations_list,
            "active_station": active_station_info
        }, status=status.HTTP_200_OK)


class ActivateUpgradedStationView(APIView):
    """Активация станции из улучшения"""
    
    @swagger_auto_schema(
        tags=["station"],
        operation_description="Активация станции 5+ уровня из улучшения",
        request_body=openapi.Schema(
            type=openapi.TYPE_OBJECT,
            required=["station_id"],
            properties={
                "station_id": openapi.Schema(
                    type=openapi.TYPE_INTEGER,
                    description="ID станции для активации"
                ),
            },
        ),
        responses={
            200: "Станция активирована",
            400: "Ошибка активации",
        },
    )
    @require_auth
    def post(self, request):
        user_profile = request.user_profile
        station_id = request.data.get("station_id")
        
        if not station_id:
            return Response({"error": "station_id is required"}, status=400)
        
        from core.models import UserStation, StoragePowerStationConfig, GenPowerStationConfig, EngineerConfig, check_and_update_user_stations_status
        
        # Автоматически проверяем и обновляем статусы станций перед активацией
        check_and_update_user_stations_status(user_profile)
        
        try:
            user_station = UserStation.objects.get(
                id=station_id,
                user=user_profile
            )
        except UserStation.DoesNotExist:
            return Response({"error": "Station not found"}, status=400)
        
        # Проверяем статус конкретной станции еще раз (на случай если она только что обновилась)
        user_station.check_and_update_status()
        
        # Проверяем, что станция готова к активации
        if not user_station.can_be_activated():
            return Response({"error": "Station is not ready for activation"}, status=400)
        
        # Активируем станцию через функцию из models.py
        from core.models import activate_station_after_building
        success, error = activate_station_after_building(user_profile, user_station)
        
        if not success:
            return Response({"error": error}, status=400)
        
        return Response({"status": "Station activated"}, status=200)


class DeactivateUpgradedStationView(APIView):
    """Деактивация станции 5+ уровня и восстановление предыдущей станции"""
    
    @swagger_auto_schema(
        tags=["station"],
        operation_description="Деактивация активной станции 5+ уровня и восстановление предыдущей станции",
        responses={
            200: "Станция деактивирована",
            400: "Ошибка",
        },
    )
    @require_auth
    def post(self, request):
        user_profile = request.user_profile
        
        if not user_profile.active_upgraded_station:
            return Response({"error": "No active upgraded station"}, status=400)
        
        if not user_profile.prev_station_type:
            return Response({"error": "No previous station to restore"}, status=400)
        
        from core.models import StoragePowerStationConfig, GenPowerStationConfig, EngineerConfig
        
        with transaction.atomic():
            # Восстанавливаем предыдущее состояние
            prev_storage_config = StoragePowerStationConfig.objects.filter(
                station_type=user_profile.prev_station_type,
                level=user_profile.prev_station_storage_level,
            ).first()
            prev_generation_config = GenPowerStationConfig.objects.filter(
                station_type=user_profile.prev_station_type,
                level=user_profile.prev_station_generation_level,
            ).first()
            
            if not prev_storage_config or not prev_generation_config:
                return Response({"error": "Previous station configuration not found"}, status=400)
            
            # Меняем статус активной станции на inactive
            active_station = user_profile.active_upgraded_station
            active_station.status = 'inactive'
            active_station.save(update_fields=['status'])
            
            UserProfile.objects.filter(user_id=user_profile.user_id).update(
                active_upgraded_station=None,
                energy=user_profile.prev_station_energy,
                power=user_profile.prev_station_power,
                station_type=user_profile.prev_station_type,
                storage_level=user_profile.prev_station_storage_level,
                generation_level=user_profile.prev_station_generation_level,
                engineer_level=user_profile.prev_station_engineer_level,
                building_until=user_profile.prev_station_building_until,
                storage=0,
                storage_limit=prev_storage_config.storage_limit,
                generation_rate=prev_generation_config.generation_rate,
                kw_per_tap=EngineerConfig.objects.get(level=user_profile.prev_station_engineer_level).tap_power if user_profile.prev_station_engineer_level else user_profile.kw_per_tap,
                # Очищаем сохраненное состояние
                prev_station_energy=0,
                prev_station_power=100,
                prev_station_type="",
                prev_station_storage_level=None,
                prev_station_generation_level=None,
                prev_station_engineer_level=None,
                prev_station_building_until=None,
            )
            
            user_profile.refresh_from_db()
            user_profile.check_storage_generation()
        
        return Response({"status": "Station deactivated"}, status=200)


class RollbackStationView(APIView):
    @swagger_auto_schema(
        tags=["mint"],
        operation_description="Rollback station to Boiler House",
        responses={200: "Station rolled back successfully", 400: "Invalid request"},
    )
    @require_auth
    def post(self, request):
        user_profile: UserProfile = request.user_profile

        if user_profile.station_type != "Boiler house":
            user_profile.reset_station()

            return Response(
                {"status": "Station rolled back successfully"},
                status=status.HTTP_200_OK,
            )
        else:
            return Response(
                {"status": "Station is already at Boiler House"},
                status=status.HTTP_400_BAD_REQUEST,
            )


class AssignNFTStationView(APIView):
    @swagger_auto_schema(
        operation_description="Assign an NFT station to a user",
        request_body=openapi.Schema(
            type=openapi.TYPE_OBJECT,
            required=["user_id", "station_id"],
            properties={
                "user_id": openapi.Schema(type=openapi.TYPE_INTEGER),
                "station_id": openapi.Schema(type=openapi.TYPE_INTEGER),
            },
        ),
        responses={200: "NFT station assigned successfully", 400: "Invalid request"},
    )
    @require_auth
    def post(self, request):
        user_id = request.data.get("user_id")
        station_id = request.data.get("station_id")

        try:
            user = UserProfile.objects.get(user_id=user_id)
            station = NFTStation.objects.get(id=station_id)
            user.nft_count += 1
            user.save()
            UserActionLog.objects.create(
                user=user,
                action="Assigned NFT station",
                details=f"Assigned {station.station_type} level {station.level} to user {user_id}",
            )
            return Response(
                {"status": "NFT station assigned successfully"},
                status=status.HTTP_200_OK,
            )
        except UserProfile.DoesNotExist:
            return Response(
                {"error": "User not found"}, status=status.HTTP_404_NOT_FOUND
            )
        except NFTStation.DoesNotExist:
            return Response(
                {"error": "NFT station not found"}, status=status.HTTP_404_NOT_FOUND
            )


class UserActionLogView(APIView):
    @swagger_auto_schema(
        operation_description="Get user action logs",
        responses={200: UserActionLogSerializer(many=True)},
    )
    @require_auth
    def get(self, request):
        logs = UserActionLog.objects.all()
        serializer = UserActionLogSerializer(logs, many=True)
        return Response(serializer.data, status=status.HTTP_200_OK)


class StationRollbackLogView(APIView):
    @swagger_auto_schema(
        operation_description="Get station rollback logs",
        responses={200: StationRollbackLogSerializer(many=True)},
    )
    @require_auth
    def get(self, request):
        logs = StationRollbackLog.objects.all()
        serializer = StationRollbackLogSerializer(logs, many=True)
        return Response(serializer.data, status=status.HTTP_200_OK)


class SpeedBuildView(APIView):
    @swagger_auto_schema(
        tags=["mint", "station"],
        operation_description="Отримати посилання для прискорення будівництва",
        responses={
            200: openapi.Response(
                description="Посилання для прискорення будівництва",
                examples={
                    "application/json": {
                        "link": "https://example.com/invoice_link",
                    }
                },
            ),
            400: "Неправильні дані або користувача не знайдено",
        },
    )
    @require_auth
    def post(self, request):
        try:
            user_profile: UserProfile = request.user_profile

            price = user_profile.get_build_price()
            if price is None:
                return Response(
                    {"error": "Building not in progress"},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            # Calculate tBTC price based on gradation config
            config = WithdrawalConfig.objects.first()
            if not config:
                return Response(
                    {"error": "Configuration not found"},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            # Ensure tBTC price is set
            if not hasattr(config, 'gradation_value_tbtc') or config.gradation_value_tbtc is None:
                config.gradation_value_tbtc = 0.05
                config.save()

            # Calculate remaining minutes until building completes
            from django.utils import timezone
            remaining_minutes = math.ceil(
                (user_profile.building_until - timezone.now()).total_seconds() / 60
            ) if user_profile.building_until else 0
            
            # Calculate tBTC price based on remaining gradation periods
            gradation_periods = math.ceil(remaining_minutes / config.gradation_minutes) if remaining_minutes > 0 else 0
            tbtc_price = gradation_periods * config.gradation_value_tbtc

            # Check if user has enough tBTC
            if user_profile.tbtc_wallet < tbtc_price:
                return Response(
                    {"error": "Insufficient tBTC balance"},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            # Process payment with internal tBTC
            user_profile.tbtc_wallet -= tbtc_price
            
            # Speed up building - set building_until to None to complete building immediately
            user_profile.building_until = None
            
            # Если есть активная станция 5+ уровня в статусе building, активируем её
            if user_profile.active_upgraded_station:
                active_station = user_profile.active_upgraded_station
                if active_station.status == 'building':
                    # Обновляем building_until в UserStation
                    active_station.building_until = None
                    active_station.save(update_fields=['building_until'])
                    
                    # Активируем станцию
                    from core.models import activate_station_after_building
                    success, error = activate_station_after_building(user_profile, active_station)
                    if not success:
                        action_logger.warning(f"Failed to activate station after speed build: {error}")
            
            # Обновляем UserProfile
            user_profile.save(update_fields=['tbtc_wallet', 'building_until'])
            
            # Обновляем статусы всех станций пользователя (на случай, если есть другие станции в building)
            from core.models import check_and_update_user_stations_status
            check_and_update_user_stations_status(user_profile)

            return Response(
                {"message": "Building speeded up successfully", "tbtc_price": tbtc_price},
                status=status.HTTP_200_OK,
            )
        except UserProfile.DoesNotExist:
            return Response(
                {"error": "User not found"}, status=status.HTTP_404_NOT_FOUND
            )
        except Exception as e:
            import traceback
            action_logger.error(f"Error in SpeedBuildView: {str(e)}\n{traceback.format_exc()}")
            return Response(
                {"error": str(e)},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )


class NFTRentalView(APIView):
    @swagger_auto_schema(
        tags=["rent"],
        operation_description="Configure and process NFT rental",
        request_body=openapi.Schema(
            type=openapi.TYPE_OBJECT,
            required=["nft", "rental_days", "owner_percentage"],
            properties={
                "nft": openapi.Schema(type=openapi.TYPE_STRING),
                "rental_days": openapi.Schema(type=openapi.TYPE_INTEGER),
                "owner_percentage": openapi.Schema(type=openapi.TYPE_INTEGER),
            },
        ),
        responses={
            200: openapi.Response(description="NFT rental configured successfully"),
            400: "Invalid data or insufficient resources",
        },
    )
    @require_auth
    def post(self, request):
        # return Response(
        #     {"message": "Rent is turned off"},
        #     status=status.HTTP_410_GONE,
        # )
        user_profile: UserProfile = request.user_profile
        nft = request.data.get("nft")
        rental_days = request.data.get("rental_days")
        owner_percentage = request.data.get("owner_percentage")

        if NFTRentalAgreement.objects.filter(nft=nft).exists():
            return Response(
                {"error": "NFT is already in rental list"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if (
            user_profile.rent_blocked_until
            and user_profile.rent_blocked_until > timezone.now()
        ):
            return Response(
                {"error": "You are temporarily blocked from renting NFTs"},
                status=status.HTTP_403_FORBIDDEN,
            )

        # Validate rental configuration
        try:
            rental_config = NFTRentalConfig.objects.first()
            if not rental_config:
                return Response(
                    {"error": "Rental configuration not found"},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            if not (rental_config.min_days <= rental_days <= rental_config.max_days):
                return Response(
                    {"error": "Invalid rental period"},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            if not (
                rental_config.min_percentage
                <= owner_percentage
                <= rental_config.max_percentage
            ):
                return Response(
                    {"error": "Invalid percentage"}, status=status.HTTP_400_BAD_REQUEST
                )
        except Exception:
            return Response(
                {"error": "Invalid configuration"}, status=status.HTTP_400_BAD_REQUEST
            )

        if nft not in user_profile.nft_string.split(";"):
            return Response(
                {"error": "NFT not found in mining"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        # Create rental agreement
        # end_date = timezone.now() + timedelta(days=rental_days)
        nft_db = NFTDatabase.objects.filter(nft=nft).first()
        NFTRentalAgreement.objects.create(
            nft=nft,
            hashrate=getattr(nft_db, "hashrate", None),
            name=getattr(nft_db, "name", None),
            owner=user_profile,
            rentals_days=rental_days,
            owner_percentage=owner_percentage,
            # start_date=timezone.now(),
            # end_date=end_date,
        )

        user_profile.recalc_rent()

        if user_profile.is_mining:
            user_profile.stop_mining("NFT rental")

            # START MINING
            returned = start_mining_common(request)
            if returned is not None:
                return returned
            # ========================

        return Response(
            {"message": "NFT rental configured successfully"}, status=status.HTTP_200_OK
        )


class UserNotificationsView(ListAPIView):
    """
    Retrieve a list of notifications for the authenticated user.
    """

    serializer_class = NotificationSerializer
    filter_backends = [DjangoFilterBackend]
    filterset_fields = ["notif_type"]  # Add filtering by notif_type

    @swagger_auto_schema(
        tags=["notifications"],
        operation_description="Get a list of notifications for the authenticated user",
        responses={200: NotificationSerializer(many=True)},
    )
    @require_auth
    def get(self, request, *args, **kwargs):
        return super().get(request, *args, **kwargs)

    def get_queryset(self):
        user_profile = self.request.user_profile
        return Notification.objects.filter(user=user_profile).order_by("-created_at")


class MarkNotificationAsReadView(APIView):
    """
    Mark a specific notification as read.
    """

    @swagger_auto_schema(
        tags=["notifications"],
        operation_description="Mark a notification as read",
        request_body=openapi.Schema(
            type=openapi.TYPE_OBJECT,
            required=["notification_id"],
            properties={
                "notification_id": openapi.Schema(type=openapi.TYPE_INTEGER),
            },
        ),
        responses={
            200: openapi.Response(description="Notification marked as read"),
            404: "Notification not found",
        },
    )
    @require_auth
    def post(self, request):
        notification_id = request.data.get("notification_id")
        if not notification_id:
            return Response(
                {"error": "Notification ID is required"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            notification = Notification.objects.get(
                id=notification_id, user=request.user_profile
            )
            notification.is_read = True
            notification.save()
            return Response(
                {"message": "Notification marked as read"},
                status=status.HTTP_200_OK,
            )
        except Notification.DoesNotExist:
            return Response(
                {"error": "Notification not found"}, status=status.HTTP_404_NOT_FOUND
            )


class NFTRentalsPagination(PageNumberPagination):
    page_size = 10  # Default number of items per page
    page_size_query_param = "page_size"  # Allow client to specify page size
    max_page_size = 100  # Maximum limit for page size


from django.db.models import ExpressionWrapper, F, IntegerField, Value


class AvailableNFTRentalsView(ListAPIView):
    """
    Retrieve a list of available NFTs for rent with sorting options.
    """

    queryset = NFTRentalAgreement.objects.filter(
        renter__isnull=True
    )  # Filter unrented NFTs
    serializer_class = NFTRentalAgreementSerializer
    filter_backends = [DjangoFilterBackend, OrderingFilter]
    ordering_fields = [
        "hashrate",
        "rentals_days",
        "owner_percentage",
        "adjusted_owner_percentage",
    ]
    pagination_class = NFTRentalsPagination

    def get_queryset(self):
        return NFTRentalAgreement.objects.filter(renter__isnull=True).annotate(
            adjusted_owner_percentage=ExpressionWrapper(
                Value(100) - F("owner_percentage"), output_field=IntegerField()
            )
        )

    @swagger_auto_schema(
        tags=["rent"],
        operation_description="Get a list of available NFTs for rent",
        responses={200: NFTRentalAgreementSerializer(many=True)},
    )
    @require_auth
    def get(self, request, *args, **kwargs):
        return super().get(request, *args, **kwargs)


class UserRentedNFTsView(ListAPIView):
    """
    Retrieve a list of NFTs rented by the authenticated user.
    """

    serializer_class = NFTRentalAgreementSerializer

    def get_queryset(self):
        user_profile = self.request.user_profile
        return NFTRentalAgreement.objects.filter(renter=user_profile)

    @swagger_auto_schema(
        tags=["rent"],
        operation_description="Get a list of NFTs rented by the authenticated user",
        responses={200: NFTRentalAgreementSerializer(many=True)},
    )
    @require_auth
    def get(self, request, *args, **kwargs):
        return super().get(request, *args, **kwargs)


class ReturnNFTRentalView(APIView):
    """
    Allow the owner to reclaim their rented NFT after the rental period has ended.
    """

    @swagger_auto_schema(
        tags=["rent"],
        operation_description="Return a rented NFT to its owner after the rental period has ended",
        request_body=openapi.Schema(
            type=openapi.TYPE_OBJECT,
            required=["rental_id"],
            properties={
                "rental_id": openapi.Schema(type=openapi.TYPE_INTEGER),
            },
        ),
        responses={
            200: openapi.Response(description="NFT rental returned successfully"),
            404: "Rental agreement not found",
            403: "Permission denied or rental period not ended",
        },
    )
    @require_auth
    def post(self, request):
        rental_id = request.data.get("rental_id")
        if not rental_id:
            return Response(
                {"error": "Rental ID is required"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            rental = NFTRentalAgreement.objects.get(id=rental_id)
        except NFTRentalAgreement.DoesNotExist:
            raise NotFound("Rental agreement not found")

        # if rental.renter != request.user_profile:
        #     raise PermissionDenied("You do not have permission to return this NFT")

        if rental.end_date and rental.end_date > timezone.now():
            raise PermissionDenied("Rental period has not ended yet")

        # Delete the rental agreement

        if rental.owner.is_mining:
            rental.owner.stop_mining("NFT rental")

            # START MINING
            returned = start_mining_common(request)

        rental.delete()

        rental.owner.recalc_rent()
        rental.renter.recalc_rent()

        return Response(
            {"message": "NFT rental returned successfully"},
            status=status.HTTP_200_OK,
        )


class CancelNFTRentalView(APIView):
    """
    Cancel the rental of an NFT by the owner.
    """

    @swagger_auto_schema(
        tags=["rent"],
        operation_description="Cancel the rental of an NFT",
        request_body=openapi.Schema(
            type=openapi.TYPE_OBJECT,
            required=["rental_id"],
            properties={
                "rental_id": openapi.Schema(type=openapi.TYPE_INTEGER),
            },
        ),
        responses={
            200: openapi.Response(description="NFT rental canceled successfully"),
            404: "Rental agreement not found",
            403: "Permission denied",
        },
    )
    @require_auth
    def post(self, request):
        rental_id = request.data.get("rental_id")
        if not rental_id:
            return Response(
                {"error": "Rental ID is required"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            rental = NFTRentalAgreement.objects.get(id=rental_id)
        except NFTRentalAgreement.DoesNotExist:
            raise NotFound("Rental agreement not found")

        if rental.owner != request.user_profile:
            raise PermissionDenied("You do not have permission to cancel this rental")

        if rental.renter is not None:
            return Response(
                {"error": "Cannot cancel rental because it is already rented"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        # Delete the rental agreement
        rental.delete()
        rental.owner.recalc_rent()

        return Response(
            {"message": "NFT rental canceled successfully"},
            status=status.HTTP_200_OK,
        )


from django.db.models import F
from django.utils.timezone import now
from rest_framework.exceptions import ValidationError


class AccelerateRentBlockView(APIView):
    @swagger_auto_schema(
        tags=["rent"],
        operation_description="Accelerate rent_blocked_until",
        responses={
            200: openapi.Response(
                description="Rent block accelerated successfully",
                examples={
                    "application/json": {
                        "message": "Rent block accelerated successfully",
                        "new_rent_blocked_until": "2023-10-01T12:34:56Z",
                    }
                },
            ),
            400: "Invalid data or insufficient tBTC",
        },
    )
    @require_auth
    def post(self, request):
        user_profile: UserProfile = request.user_profile

        if (
            not user_profile.rent_blocked_until
            or user_profile.rent_blocked_until <= now()
        ):
            raise ValidationError("Rent block is not active or already expired.")

        config = WithdrawalConfig.objects.first()
        if not config:
            raise ValidationError("Configuration not found.")

        # Ensure tBTC price is set
        if not hasattr(config, 'gradation_value_tbtc') or config.gradation_value_tbtc is None:
            config.gradation_value_tbtc = 0.05
            config.save()

        remaining_minutes = max(
            0, (user_profile.rent_blocked_until - now()).total_seconds() / 60
        )
        
        # Calculate tBTC price based on completed gradation periods
        gradation_periods = remaining_minutes // config.gradation_minutes
        tbtc_price = gradation_periods * config.gradation_value_tbtc

        # Check if user has enough tBTC
        if user_profile.tbtc_wallet < tbtc_price:
            return Response(
                {"error": "Insufficient tBTC balance"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        # Process payment with internal tBTC
        user_profile.tbtc_wallet -= tbtc_price
        user_profile.rent_blocked_until = now()
        user_profile.save()

        return Response(
            {"message": "Rent block accelerated successfully", "tbtc_price": tbtc_price},
            status=status.HTTP_200_OK,
        )


class RentNFTView(APIView):
    """
    Allow a user to rent an available NFT.
    """

    @swagger_auto_schema(
        tags=["rent"],
        operation_description="Rent an available NFT",
        request_body=openapi.Schema(
            type=openapi.TYPE_OBJECT,
            required=["rental_id"],
            properties={
                "rental_id": openapi.Schema(type=openapi.TYPE_INTEGER),
            },
        ),
        responses={
            200: openapi.Response(description="NFT rented successfully"),
            404: "Rental agreement not found",
            403: "Permission denied or NFT already rented",
        },
    )
    @require_auth
    def post(self, request):
        # return Response(
        #     {"message": "Rent is turned off"},
        #     status=status.HTTP_410_GONE,
        # )
        rental_id = request.data.get("rental_id")
        if not rental_id:
            return Response(
                {"error": "Rental ID is required"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            rental = NFTRentalAgreement.objects.get(id=rental_id, renter__isnull=True)
        except NFTRentalAgreement.DoesNotExist:
            raise NotFound("Rental agreement not found or NFT already rented")

        user_profile = request.user_profile

        # Check if the user is blocked from renting
        if (
            user_profile.rent_blocked_until
            and user_profile.rent_blocked_until > timezone.now()
        ):
            return Response(
                {"error": "You are temporarily blocked from renting NFTs"},
                status=status.HTTP_403_FORBIDDEN,
            )

        if (
            user_profile.kw_wallet
            <= NFTDatabase.objects.get(nft=rental.nft).consumption_kw * 24
        ):
            return Response(
                {"error": "Insufficient resources to rent this NFT"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        # Assign the renter and set the start and end dates
        rental.renter = user_profile
        rental.start_date = timezone.now()
        rental.end_date = timezone.now() + timedelta(days=rental.rentals_days)
        rental.mining_speed_tbtc = NFTDatabase.objects.get(
            nft=rental.nft
        ).mining_speed_tbtc
        rental.save()

        rental.owner.recalc_rent()
        rental.renter.recalc_rent()

        return Response(
            {"message": "NFT rented successfully"},
            status=status.HTTP_200_OK,
        )


class UserLentNFTsView(ListAPIView):
    """
    Retrieve a list of NFTs lent by the authenticated user.
    """

    serializer_class = NFTRentalAgreementSerializer

    def get_queryset(self):
        user_profile = self.request.user_profile
        return NFTRentalAgreement.objects.filter(owner=user_profile)

    @swagger_auto_schema(
        tags=["rent"],
        operation_description="Get a list of NFTs lent by the authenticated user",
        responses={200: NFTRentalAgreementSerializer(many=True)},
    )
    @require_auth
    def get(self, request, *args, **kwargs):
        return super().get(request, *args, **kwargs)


from django.db.models import Avg, DateField
from django.db.models.functions import TruncMonth


class AllChartsView(APIView):
    @swagger_auto_schema(
        tags=["dashboard"],
        operation_description="Получить данные для всех графиков",
        manual_parameters=[
            openapi.Parameter(
                "filter_type",
                openapi.IN_QUERY,
                description="Тип фильтра: week, month, all_time",
                type=openapi.TYPE_STRING,
                enum=["week", "month", "all_time"],
            )
        ],
        responses={
            200: openapi.Response(
                description="Данные всех графиков",
                examples={
                    "application/json": {
                        "station_power": [
                            {"date": "2023-05-01", "value": 100.0},
                            {"date": "2023-05-02", "value": 110.0},
                        ],
                        "another_chart": [
                            {"date": "2023-05-01", "value": 50.0},
                            {"date": "2023-05-02", "value": 60.0},
                        ],
                    }
                },
            ),
            400: "Неверный тип фильтра",
        },
    )
    def get(self, request):
        filter_type = request.query_params.get("filter_type", "week")
        if filter_type not in ["week", "month", "all_time"]:
            return Response(
                {"error": "Invalid filter_type. Choose from: week, month, all_time."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        today = timezone.now().date()
        if filter_type == "week":
            start_date = today - timedelta(days=6)
        elif filter_type == "month":
            start_date = today - timedelta(days=30)
        else:
            start_date = None

        chart_types = [
            "station_power",
            "network_hashrate",
            "active_stations",
            "active_asics",
            "kw_price",
            "tbtc_price",
            "kw_mined",
            "tbtc_mined",
            "kw_per_tbtc",
            "energy_burned",
            "tbtc_remaining",
            "tbtc_staked",
        ]  # Add all chart types here
        sum_types = {
            "kw_mined",
            "tbtc_mined",
            "energy_burned",
        }
        all_charts_data = {}

        for chart_type in chart_types:
            queryset = ChartData.objects.filter(
                chart_type=chart_type,
            )
            if filter_type == "week":
                queryset = queryset.filter(
                    date__gte=today - timedelta(days=6)
                ).order_by("date")
            elif filter_type == "month":
                queryset = queryset.filter(
                    date__gte=today - timedelta(days=30)
                ).order_by("date")

            if chart_type in sum_types:
                total = queryset.aggregate(total=Sum("value"))["total"] or 0
                all_charts_data[chart_type] = [{"date": str(today), "value": total}]
            else:
                if filter_type == "all_time" or filter_type == "month":
                    all_entries = queryset.order_by("date")
                    total_points = all_entries.count()
                    if total_points == 0:
                        all_charts_data[chart_type] = []
                        continue
                    if total_points <= 10:
                        chart_data = [
                            {"date": entry.date, "value": entry.value}
                            for entry in all_entries
                        ]
                    else:
                        step = (total_points - 1) / 9
                        idxs = [round(i * step) for i in range(10)]
                        chart_data = [
                            {"date": all_entries[i].date, "value": all_entries[i].value}
                            for i in idxs
                            if i < total_points
                        ]
                    all_charts_data[chart_type] = chart_data
                else:
                    chart_data = [
                        {"date": entry.date, "value": entry.value} for entry in queryset
                    ]
                    all_charts_data[chart_type] = chart_data

        # for chart_type in chart_types:
        #     queryset = ChartData.objects.filter(
        #         chart_type=chart_type,
        #     )
        #     if start_date:
        #         queryset = queryset.filter(date__gte=start_date)

        #     if chart_type in sum_types:
        #         chart_data = [
        #             {"date": today, "value": queryset.aggregate(value=Sum("value"))["value"] or 0}
        #         ]

        #         all_charts_data[chart_type] = chart_data
        #     else:
        #         if filter_type == "all_time":
        #             queryset = (
        #                 queryset.annotate(month=TruncMonth("date"))
        #                 .values("month")
        #                 .annotate(avg_value=Avg("value"))
        #                 .order_by("month")
        #             )
        #             chart_data = [
        #                 {"date": entry["month"], "value": entry["avg_value"]}
        #                 for entry in queryset
        #             ]
        #         else:
        #             chart_data = [
        #                 {"date": entry.date, "value": entry.value} for entry in queryset
        #             ]

        #         all_charts_data[chart_type] = chart_data

        return Response(all_charts_data, status=status.HTTP_200_OK)


import requests
from django.db.models import Q
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView


class GeckoProxyView(APIView):
    def get(self, request, path=None):
        url = f"https://api.geckoterminal.com/api/{path}"

        try:
            headers = {
                "Accept": "application/json",
            }
            response = requests.get(url, headers=headers, params=request.query_params)
            print(response.text)
            return Response(response.json(), status=response.status_code)

        except Exception as e:
            return Response(
                {"error": str(e)}, status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )


def get_total_active_generation():
    """
    Подсчитывает общую активную генерацию энергии всех станций.
    
    МИГРАЦИЯ NFT → SOLANA ASSETS: Учитывает как вечные бусты из БД (BoostAsset),
    так и временные бусты (jarvis_expires).
    """
    from django.db.models import F, Sum
    from django.utils import timezone
    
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
    return total_generation


def get_total_active_asic_hashrate():
    mining_user_ids = UserProfile.objects.filter(is_mining=True).values_list(
        "id", flat=True
    )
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
    return (
        total_hashrate / 1000
        - total_hashrate_minus / 1000
        + (
            UserProfile.objects.filter(is_mining=True).aggregate(
                total=Sum("mining_farm_speed")
            )["total"]
            or 0
        )
    )


def get_total_investor_wallet_balance():
    last = ChartData.objects.filter(chart_type="tbtc_staked").order_by("-date").first()
    return last.value if last else 0


class DashboardInfoView(APIView):
    @swagger_auto_schema(
        tags=["dashboard"],
        operation_description="Отримати основну інформацію для дашборду",
    )
    def get(self, request):
        cache_key = "dashboard_info"
        data = cache.get(cache_key)
        if not data:
            total_active_generation = get_total_active_generation()
            total_active_asic_hashrate = get_total_active_asic_hashrate()
            total_investor_wallet_balance = get_total_investor_wallet_balance()
            data = {
                "total_active_generation": total_active_generation,
                "total_active_asic_hashrate": total_active_asic_hashrate,
                "total_investor_wallet_balance": total_investor_wallet_balance,
            }
            cache.set(cache_key, data, timeout=60)
        return Response(data, status=status.HTTP_200_OK)


# SpecificAsicsView
from core.models import SpecialAsicStaking

from .serializers import SpecialAsicStakingSerializer
from django.core.cache import cache


class SpecificAsicsView(ListAPIView):
    queryset = SpecialAsicStaking.objects.all()
    serializer_class = SpecialAsicStakingSerializer
    filter_backends = [DjangoFilterBackend, OrderingFilter]
    filterset_fields = ["status"]
    ordering_fields = ["start_date", "end_date", "token_amount", "apr"]

    @swagger_auto_schema(
        tags=["staking"],
        operation_description="Get all special ASIC stakings for the authenticated user",
        responses={200: "List of special ASIC stakings"},
    )
    @require_auth
    def get(self, request):
        user_profile = request.user_profile

        stakings = SpecialAsicStaking.objects.filter(user=user_profile)

        stakings = self.filter_queryset(stakings)

        serializer = SpecialAsicStakingSerializer(stakings, many=True)
        return Response(serializer.data, status=status.HTTP_200_OK)


class UserBurnedTBTCView(ListAPIView):
    queryset = UserBurnedTBTC.objects.all()
    serializer_class = UserBurnedTBTCSerializer
    filter_backends = [OrderingFilter]
    ordering_fields = ["amount"]

    @swagger_auto_schema(
        tags=["staking"],
        responses={200: "List of user burned TBTC"},
    )
    @require_auth
    def get(self, request):
        user_profile = request.user_profile

        stakings = UserBurnedTBTC.objects.filter(user=user_profile)

        stakings = self.filter_queryset(stakings)

        serializer = UserBurnedTBTCSerializer(stakings, many=True)
        return Response(serializer.data, status=status.HTTP_200_OK)




class TimedUserNFTView(ListAPIView):
    queryset = TimedUserNFT.objects.all()
    serializer_class = TimedUserNFTSerializer
    # filter_backends = [OrderingFilter]
    # ordering_fields = ["amount"]

    @swagger_auto_schema(
        tags=["control"],
        responses={200: "List of user timed nfts"},
    )
    @require_auth
    def get(self, request):
        user_profile = request.user_profile

        objects = TimedUserNFT.objects.filter(user=user_profile, block_until__gt=timezone.now())

        objects = self.filter_queryset(objects)

        serializer = TimedUserNFTSerializer(objects, many=True)
        return Response(serializer.data, status=status.HTTP_200_OK)


class TimedNFTView(APIView):
    @swagger_auto_schema(
        tags=["control"],
        operation_description="Get invoice link for speeding up TimedUserNFT unlock",
        request_body=openapi.Schema(
            type=openapi.TYPE_OBJECT,
            required=["timed_nft_id"],
            properties={
                "timed_nft_id": openapi.Schema(type=openapi.TYPE_INTEGER),
            },
        ),
        responses={
            200: openapi.Response(
                description="Invoice link for speeding up unlock",
                examples={
                    "application/json": {
                        "link": "https://example.com/invoice_link",
                    }
                },
            ),
            400: "Invalid data or TimedUserNFT not found",
        },
    )
    @require_auth
    def post(self, request):
        timed_nft_id = request.data.get("timed_nft_id")
        if not timed_nft_id:
            return Response(
                {"error": "timed_nft_id is required"},
                status=status.HTTP_400_BAD_REQUEST,
            )
        try:
            user_profile: UserProfile = request.user_profile
            timed_nft = TimedUserNFT.objects.filter(id=timed_nft_id, user=user_profile).first()
            if not timed_nft:
                return Response(
                    {"error": "TimedUserNFT not found"},
                    status=status.HTTP_404_NOT_FOUND,
                )
            if not timed_nft.block_until or timed_nft.block_until <= timezone.now():
                return Response(
                    {"error": "NFT is not blocked or already unlocked"},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            config = GradationConfig.objects.filter(name=timed_nft.name).first()
            if not config:
                config = GradationConfig(name=timed_nft.name, gradation_minutes=1, gradation_value=5, gradation_value_tbtc=0.01)
                config.save()
            
            # Ensure tBTC price is set
            if not hasattr(config, 'gradation_value_tbtc') or config.gradation_value_tbtc is None:
                config.gradation_value_tbtc = 0.01
                config.save()

            remaining_minutes = max(
                0, (timed_nft.block_until - timezone.now()).total_seconds() / 60
            )
            # Calculate price based on completed gradation periods (like Stars)
            gradation_periods = remaining_minutes // config.gradation_minutes
            price = gradation_periods * config.gradation_value
            
            # Convert Stars price to tBTC price
            stars_price = int(price * user_profile.sbt_get_stars_discount())
            # Calculate tBTC price based on completed gradation periods
            gradation_periods = remaining_minutes // config.gradation_minutes
            tbtc_price = gradation_periods * config.gradation_value_tbtc
            
            # Check if user has enough tBTC
            if user_profile.tbtc_wallet < tbtc_price:
                return Response(
                    {"error": "Insufficient tBTC balance"},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            # Process payment with internal tBTC
            user_profile.tbtc_wallet -= tbtc_price
            timed_nft.block_until = timezone.now()
            timed_nft.save()
            user_profile.save()

            return Response(
                {"message": "NFT unlock accelerated successfully", "tbtc_price": tbtc_price},
                status=status.HTTP_200_OK,
            )
        except UserProfile.DoesNotExist:
            return Response(
                {"error": "User not found"}, status=status.HTTP_404_NOT_FOUND
            )



class CurrentWalletInfoView(APIView):
    @swagger_auto_schema(
        tags=["control"],
        operation_description="Get current wallet information for the authenticated user",
        responses={
            200: openapi.Response(
                description="Current wallet information",
            ),
            404: "Wallet not found",
        },
    )
    @require_auth
    def get(self, request):
        user_profile: UserProfile = request.user_profile
        wallet = WalletInfo.objects.filter(user=user_profile, wallet=user_profile.ton_wallet).first()
        if not wallet:
            return Response(
                {"error": "Wallet not found"}, status=status.HTTP_404_NOT_FOUND
            )
        data = WalletInfoSerializer(wallet).data
        return Response(data, status=status.HTTP_200_OK)


class CurrentWalletInfoStarsView(APIView):
    @swagger_auto_schema(
        tags=["control"],
        operation_description="Speed up wallet unlock with tBTC",
        responses={
            200: openapi.Response(
                description="Wallet unlock accelerated successfully",
                examples={
                    "application/json": {
                        "message": "Wallet unlock accelerated successfully",
                        "tbtc_price": 0.05,
                    }
                },
            ),
            400: "Invalid data or insufficient tBTC",
        },
    )
    @require_auth
    def post(self, request):
        try:
            user_profile: UserProfile = request.user_profile
            wallet_info = WalletInfo.objects.filter(user=user_profile, wallet=user_profile.ton_wallet).first()
            if not wallet_info:
                return Response(
                    {"error": "Wallet not found"},
                    status=status.HTTP_404_NOT_FOUND,
                )
            if not wallet_info.block_until or wallet_info.block_until <= timezone.now():
                return Response(
                    {"error": "NFT is not blocked or already unlocked"},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            # Use WithdrawalConfig for wallet (like other acceleration features)
            config = WithdrawalConfig.objects.first()
            if not config:
                return Response(
                    {"error": "Configuration not found"},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            
            # Ensure tBTC price is set
            if not hasattr(config, 'gradation_value_tbtc') or config.gradation_value_tbtc is None:
                config.gradation_value_tbtc = 0.05
                config.save()

            remaining_minutes = max(
                0, (wallet_info.block_until - timezone.now()).total_seconds() / 60
            )
            # Calculate tBTC price based on completed gradation periods
            gradation_periods = remaining_minutes // config.gradation_minutes
            tbtc_price = gradation_periods * config.gradation_value_tbtc
            stars_price = 0  # No Stars anymore
            
            # Check if user has enough tBTC
            if user_profile.tbtc_wallet < tbtc_price:
                return Response(
                    {"error": "Insufficient tBTC balance"},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            # Process payment with internal tBTC
            user_profile.tbtc_wallet -= tbtc_price
            wallet_info.block_until = timezone.now()
            wallet_info.save()
            user_profile.save()

            return Response(
                {"message": "Wallet unlock accelerated successfully", "tbtc_price": tbtc_price},
                status=status.HTTP_200_OK,
            )
        except UserProfile.DoesNotExist:
            return Response(
                {"error": "User not found"}, status=status.HTTP_404_NOT_FOUND
            )


class CurrentWalletInfoPriceView(APIView):
    @swagger_auto_schema(
        tags=["control"],
        operation_description="Get tBTC price for speeding up wallet unlock",
        responses={
            200: openapi.Response(
                description="Price for wallet unlock acceleration",
                examples={
                    "application/json": {
                        "tbtc_price": 0.05,
                    }
                },
            ),
            400: "Invalid data or wallet not found",
        },
    )
    @require_auth
    def get(self, request):
        try:
            user_profile: UserProfile = request.user_profile
            wallet_info = WalletInfo.objects.filter(user=user_profile, wallet=user_profile.ton_wallet).first()
            if not wallet_info:
                return Response(
                    {"error": "Wallet not found"},
                    status=status.HTTP_404_NOT_FOUND,
                )
            if not wallet_info.block_until or wallet_info.block_until <= timezone.now():
                return Response(
                    {"error": "Wallet is not blocked or already unlocked"},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            # Use WithdrawalConfig for wallet (like other acceleration features)
            config = WithdrawalConfig.objects.first()
            if not config:
                return Response(
                    {"error": "Configuration not found"},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            
            # Ensure tBTC price is set
            if not hasattr(config, 'gradation_value_tbtc') or config.gradation_value_tbtc is None:
                config.gradation_value_tbtc = 0.05
                config.save()

            remaining_minutes = max(
                0, (wallet_info.block_until - timezone.now()).total_seconds() / 60
            )
            # Calculate tBTC price based on completed gradation periods
            gradation_periods = remaining_minutes // config.gradation_minutes
            tbtc_price = gradation_periods * config.gradation_value_tbtc
            stars_price = 0  # No Stars anymore
            
            return Response(
                {"stars_price": 0, "tbtc_price": tbtc_price},
                status=status.HTTP_200_OK,
            )
        except UserProfile.DoesNotExist:
            return Response(
                {"error": "User not found"}, status=status.HTTP_404_NOT_FOUND
            )
            
            

class SwitchOrbitalView(APIView):
    @swagger_auto_schema(
        responses={
            200: "OK",
            400: "Bad Request",
        },
    )
    @require_auth
    def post(self, request):
        user_profile: UserProfile = request.user_profile
        
        if not user_profile.has_orbital_station:
            return Response({"error": "User does not have an orbital station"}, status=400)
        if not user_profile.orbital_first_owner:
            return Response({"error": "User is not the first owner of the orbital station"}, status=400)

        if float(request.data.get("token_amount")) == 0:
            resp = Response({"message": "Switched"}, status=200)
        else:
            resp = common_withdrawal(request)
            
        if resp.status_code == 200:
            if user_profile.orbital_is_blue:
                UserProfile.objects.filter(id=user_profile.id).update(
                    orbital_is_blue=False
                )
                user_profile.refresh_from_db()
                user_profile.check_storage_generation()
            else:
                UserProfile.objects.filter(id=user_profile.id).update(
                    orbital_is_blue=True
                )
                user_profile.refresh_from_db()
                user_profile.check_storage_generation()
            return resp
        else:
            return resp

class SwitchOrbitalStationView(APIView):
    @swagger_auto_schema(
        responses={
            200: "OK",
            400: "Bad Request",
        },
    )
    @require_auth
    def post(self, request):
        user_profile: UserProfile = request.user_profile
        
        if not user_profile.has_orbital_station:
            return Response({"error": "User does not have an orbital station"}, status=400)
        if not user_profile.orbital_first_owner:
            return Response({"error": "User is not the first owner of the orbital station"}, status=400)

        is_basic_now = user_profile.orbital_force_basic

        if is_basic_now:
            # відключаєм базову, включаєм НФТ
            with transaction.atomic():
                UserProfile.objects.filter(user_id=user_profile.user_id).update(
                orbital_force_basic=False,
                hydro_prev_energy=F("energy"),
                power=F("hydro_prev_power"),
                hydro_prev_power=F("power"),
                hydro_prev_station_type=F("station_type"),
                hydro_prev_storage_level=F("storage_level"),
                hydro_prev_generation_level=F("generation_level"),
                hydro_prev_engineer_level=F("engineer_level"),
                station_type="Dyson Sphere",
                storage_level=3,
                generation_level=3,
                engineer_level=45,
                energy=0,
                storage=0,
                storage_limit=2320,
            generation_rate=290 if user_profile.orbital_first_owner else 580,
            kw_per_tap=EngineerConfig.objects.get(
                level=45
            ).tap_power
            )
        else:
            # відключаєм НФТ, включаєм базову
            with transaction.atomic():
                UserProfile.objects.filter(user_id=user_profile.user_id).update(
                    orbital_force_basic=True,
                    energy=F("hydro_prev_energy")+(F("energy") if (user_profile.orbital_first_owner and not user_profile.orbital_is_blue) else 0),
                    power=F("hydro_prev_power"),
                    hydro_prev_power=F("power"),
                    station_type=F("hydro_prev_station_type"),
                    storage_level=F("hydro_prev_storage_level"),
                    generation_level=F("hydro_prev_generation_level"),
                    engineer_level=F("hydro_prev_engineer_level"),
                    storage=0,
                    storage_limit=StoragePowerStationConfig.objects.filter(
                        station_type=user_profile.hydro_prev_station_type,
                        level=user_profile.hydro_prev_storage_level,
                    )
                    .first()
                    .storage_limit,
                generation_rate=GenPowerStationConfig.objects.filter(
                    station_type=user_profile.hydro_prev_station_type,
                    level=user_profile.hydro_prev_generation_level,
                )
                .first()
                .generation_rate,
                kw_per_tap=EngineerConfig.objects.get(
                    level=user_profile.hydro_prev_engineer_level
                ).tap_power
                )
        return Response({"success": True}, status=200)

class CraftNFTView(APIView):
    @swagger_auto_schema(
        request_body=openapi.Schema(
            type=openapi.TYPE_OBJECT,
            properties={
                "nft1": openapi.Schema(type=openapi.TYPE_STRING, description="ID of the first NFT"),
                "nft2": openapi.Schema(type=openapi.TYPE_STRING, description="ID of the second NFT"),
            },
            required=["nft1", "nft2"]
        ),
        responses={
            200: openapi.Response(
                description="Successful NFT crafting",
                schema=openapi.Schema(
                    type=openapi.TYPE_OBJECT,
                    properties={
                        "success": openapi.Schema(type=openapi.TYPE_BOOLEAN),
                        "crafted_nft": openapi.Schema(type=openapi.TYPE_STRING)
                    }
                )
            ),
            400: "Bad Request",
        },
    )
    @require_auth
    def post(self, request):
        user_profile: UserProfile = request.user_profile
        nft1_addr = request.data.get("nft1")
        nft2_addr = request.data.get("nft2")

        nft1 = NFTDatabase.objects.get(nft=nft1_addr)
        nft2 = NFTDatabase.objects.get(nft=nft2_addr)
        
        price = 15000
        if user_profile.tbtc_wallet < price:
            return Response({"error": "Insufficient funds"}, status=400)

        UserProfile.objects.filter(id=user_profile.id).update(
            tbtc_wallet=F("tbtc_wallet") - price
        )

        crafted_nft = random.choices([
            "SX Ultra",
            "S21",
            "S19",
            "S17",
        ], weights=[30, 50, 15, 5])

        return Response({"success": True, "crafted_nft": crafted_nft}, status=200)
    
    

from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework import status
from django.core.mail import send_mail
from django.conf import settings
from django.contrib.auth.hashers import make_password
from drf_yasg.utils import swagger_auto_schema
from drf_yasg import openapi
from .serializers import RegisterSerializer
from . import referral_v2
from .models import UserProfile
from .utils import generate_confirmation_code


class RegisterView(APIView):
    @swagger_auto_schema(
        request_body=openapi.Schema(
            type=openapi.TYPE_OBJECT,
            required=["username", "email", "password", "password2"],
            properties={
                "username": openapi.Schema(type=openapi.TYPE_STRING),
                "email": openapi.Schema(type=openapi.TYPE_STRING, format=openapi.FORMAT_EMAIL),
                "password": openapi.Schema(type=openapi.TYPE_STRING),
                "password2": openapi.Schema(type=openapi.TYPE_STRING),
                "referral_code": openapi.Schema(type=openapi.TYPE_STRING),
            },
        ),
        responses={
            201: openapi.Response(
                description="User registered successfully",
                schema=openapi.Schema(
                    type=openapi.TYPE_OBJECT,
                    properties={
                        "message": openapi.Schema(type=openapi.TYPE_STRING)
                    }
                )
            ),
            400: "Bad Request",
        },
    )
    def post(self, request):
        data = request.data
        username = data.get("username")
        email = data.get("email", "").lower()  # Приводим к нижнему регистру
        password = data.get("password")
        password2 = data.get("password2")
        referral_code_input = (data.get("referral_code") or "").strip()
        print(f"🔍 RegisterView called:")
        print(f"  - username: {username}")
        print(f"  - email: {email}")
        print(f"  - referral_code: {referral_code_input}")
        print(f"  - full data: {data}")
        print(f"  - headers: {dict(request.headers)}")
        print(f"  - method: {request.method}")
        print(f"  - path: {request.path}")

        # Basic validation
        errors = {}
        if not username:
            errors["username"] = "This field is required."
        if not email:
            errors["email"] = "This field is required."
        elif UserProfile.objects.filter(email=email).exists():
            errors["email"] = "Email already registered."
        if not password:
            errors["password"] = "This field is required."
        elif len(password) < 6:
            errors["password"] = "Password must be at least 6 characters long."
        elif not any(c.isupper() for c in password):
            errors["password"] = "Password must contain at least one uppercase letter."
        elif not any(c.islower() for c in password):
            errors["password"] = "Password must contain at least one lowercase letter."
        elif not any(c.isdigit() for c in password):
            errors["password"] = "Password must contain at least one number."
        elif not any(c in "!@#$%^&*()_+-=[]{}|;:,.<>?" for c in password):
            errors["password"] = "Password must contain at least one special character."
        if password != password2:
            errors["password2"] = "Passwords must match."

        if referral_code_input:
            try:
                referral_v2.resolve_referrer(referral_code_input)
            except referral_v2.ReferralCodeError as exc:
                errors["referral_code"] = str(exc)

        if errors:
            return Response(errors, status=status.HTTP_400_BAD_REQUEST)

        # Create user with confirmed email (email was already confirmed in previous step)
        user_profile = UserProfile.objects.create(
            username=username,
            email=email,
            password_hash=make_password(password),
            email_confirmed=True,  # Email already confirmed
            email_confirmation_code=None  # No code needed
        )
        UserProfile.objects.filter(id=user_profile.id).update(
            user_id=user_profile.id
        )

        referral_v2.ensure_user_referral_code(user_profile)

        if referral_code_input:
            try:
                referral_v2.assign_referrer(user_profile, referral_code_input)
            except referral_v2.ReferralCodeError as exc:
                user_profile.delete()
                return Response(
                    {"referral_code": str(exc)},
                    status=status.HTTP_400_BAD_REQUEST,
                )

        user_profile.refresh_from_db()

        return Response(
            {
                "message": "Account created successfully! You can now log in.",
                "referralCode": user_profile.referral_code,
            },
            status=status.HTTP_201_CREATED,
        )


class SetPasswordView(APIView):
    @swagger_auto_schema(
        request_body=openapi.Schema(
            type=openapi.TYPE_OBJECT,
            required=["username", "email", "password"],
            properties={
                "username": openapi.Schema(type=openapi.TYPE_STRING),
                "email": openapi.Schema(type=openapi.TYPE_STRING, format=openapi.FORMAT_EMAIL),
                "password": openapi.Schema(type=openapi.TYPE_STRING),
                "referral_code": openapi.Schema(type=openapi.TYPE_STRING),
            },
        ),
        responses={
            200: openapi.Response(
                description="Password set successfully",
                schema=openapi.Schema(
                    type=openapi.TYPE_OBJECT,
                    properties={
                        "message": openapi.Schema(type=openapi.TYPE_STRING)
                    }
                )
            ),
            400: "Bad Request",
            404: "User not found",
        },
    )
    def post(self, request):
        data = request.data
        username = data.get("username")
        email = data.get("email")
        password = data.get("password")
        referral_code_input = (data.get("referral_code") or "").strip()
        print(f"🔍 SetPasswordView called:")
        print(f"  - username: {username}")
        print(f"  - email: {email}")
        print(f"  - referral_code: {referral_code_input}")
        print(f"  - full data: {data}")

        # Basic validation
        if not username or not email or not password:
            return Response(
                {"error": "Username, email and password are required"},
                status=status.HTTP_400_BAD_REQUEST
            )

        # Find user by username and email
        try:
            user_profile = UserProfile.objects.get(username=username, email=email)
        except UserProfile.DoesNotExist:
            return Response(
                {"error": "User not found"},
                status=status.HTTP_404_NOT_FOUND
            )

        # Update password
        user_profile.password_hash = make_password(password)
        user_profile.save()

        referral_v2.ensure_user_referral_code(user_profile)

        if referral_code_input:
            try:
                referral_v2.assign_referrer(user_profile, referral_code_input)
            except referral_v2.ReferralCodeError as exc:
                return Response(
                    {"referral_code": str(exc)},
                    status=status.HTTP_400_BAD_REQUEST,
                )

        user_profile.refresh_from_db()

        return Response(
            {
                "message": "Password set successfully! You can now log in.",
                "referralCode": user_profile.referral_code,
            },
            status=status.HTTP_200_OK,
        )


class ConfirmEmailView(APIView):
    @swagger_auto_schema(
        request_body=openapi.Schema(
            type=openapi.TYPE_OBJECT,
            properties={
                "email": openapi.Schema(type=openapi.TYPE_STRING, format=openapi.FORMAT_EMAIL, description="Email to send code to"),
                "code": openapi.Schema(type=openapi.TYPE_STRING, description="Confirmation code to verify"),
            },
        ),
        responses={
            200: openapi.Response(
                description="Success",
                schema=openapi.Schema(
                    type=openapi.TYPE_OBJECT,
                    properties={
                        "message": openapi.Schema(type=openapi.TYPE_STRING)
                    }
                )
            ),
            400: "Bad Request",
        },
    )
    def post(self, request):
        email = request.data.get("email", "").lower()  # Приводим к нижнему регистру
        code_raw = request.data.get("code")
        code = (code_raw or "").strip().upper()
        print(f"🔍 ConfirmEmailView called:")
        print(f"  - email: {email}")
        print(f"  - code: {code}")
        print(f"  - full data: {request.data}")

        # Если передан только email - отправляем код
        if email and not code_raw:
            # Проверяем, существует ли пользователь с таким email
            try:
                user_profile = UserProfile.objects.get(email=email)
                if user_profile.email_confirmed:
                    return Response({"error": "Email already confirmed"}, status=400)
                # Пользователь существует, но не подтвержден - генерируем новый код
                confirmation_code = generate_confirmation_code()
                user_profile.email_confirmation_code = confirmation_code
                user_profile.save()
            except UserProfile.DoesNotExist:
                # Пользователь не существует - создаем код в Redis
                confirmation_code = generate_confirmation_code()
                from django.core.cache import cache
                cache_key = f"email_code_{email}"
                print(f"🔍 Saving code to Redis: {cache_key} = {confirmation_code}")
                cache.set(cache_key, confirmation_code, 1800)  # 30 минут
                print(f"✅ Code saved to Redis successfully")

            # Отправляем код
            send_mail(
                subject="SolBitcoin Verification Code",
                message=(
                    "Hey there 👋\n\n"
                    "Welcome to SolBitcoin, a next-generation Web3 mining platform built on Solana.\n\n"
                    "Your verification code:\n\n"
                    f"{confirmation_code}\n\n"
                    "Enter this code to confirm your email and access your account."
                ),
                from_email=settings.DEFAULT_FROM_EMAIL,
                recipient_list=[email],
            )
            return Response({"message": "Confirmation code sent to your email"}, status=200)
        
        # Если передан код - подтверждаем email
        elif code_raw and not email:
            # Сначала ищем в базе данных
            try:
                user_profile = UserProfile.objects.get(email_confirmation_code=code)
                user_profile.email_confirmed = True
                user_profile.email_confirmation_code = None
                user_profile.save()
                return Response({"message": "Email confirmed successfully"}, status=200)
            except UserProfile.DoesNotExist:
                # Если не найден в БД, ищем в Redis (для новых пользователей)
                from django.core.cache import cache
                print(f"🔍 Searching in Redis for code: {code}")
                
                # Используем более простой подход - пробуем найти email по коду
                # Сначала попробуем найти все возможные email адреса
                try:
                    # Получаем все ключи из Redis
                    redis_client = cache._cache.get_client()
                    all_keys = redis_client.keys("*")
                    print(f"🔍 All Redis keys: {all_keys}")
                    
                    # Ищем ключи с email_code_
                    email_keys = [k for k in all_keys if b"email_code_" in k]
                    print(f"🔍 Email code keys: {email_keys}")
                    
                    for key in email_keys:
                        key_str = key.decode() if isinstance(key, bytes) else str(key)
                        print(f"🔍 Checking key: {key_str}")
                        
                        # Пробуем получить значение через Django cache
                        try:
                            # Убираем префикс версии для получения значения
                            cache_key = key_str.replace(":1:", "")
                            stored_code = cache.get(cache_key)
                            if stored_code:
                                stored_code = str(stored_code).upper()
                            print(f"🔍 Cache key: {cache_key}, Stored code: {stored_code}")
                            
                            if stored_code == code:
                                # Извлекаем email из ключа
                                if "email_code_" in key_str:
                                    email = key_str.split("email_code_")[-1]
                                    cache.delete(cache_key)
                                    print(f"✅ Found matching code for email: {email}")
                                    return Response({"message": "Email confirmed successfully", "email": email}, status=200)
                        except Exception as e:
                            print(f"❌ Error getting value for key {key_str}: {e}")
                            continue
                    
                    print(f"❌ No matching code found in Redis")
                except Exception as e:
                    print(f"❌ Redis error: {e}")
                    import traceback
                    traceback.print_exc()
                
                return Response({"error": "Invalid confirmation code"}, status=400)
        
        return Response({"error": "Either email or code is required"}, status=400)


from rest_framework_simplejwt.tokens import RefreshToken
from django.contrib.auth.hashers import check_password


class LoginView(APIView):
    class LoginSerializer(serializers.Serializer):
        email = serializers.EmailField()
        password = serializers.CharField()
        
    @swagger_auto_schema(
        request_body=LoginSerializer,
        responses={
            200: openapi.Response(
                description="Login successful",
                schema=openapi.Schema(
                    type=openapi.TYPE_OBJECT,
                    properties={
                        "refresh": openapi.Schema(type=openapi.TYPE_STRING),
                        "access": openapi.Schema(type=openapi.TYPE_STRING),
                        "user_id": openapi.Schema(type=openapi.TYPE_INTEGER),
                    }
                )
            ),
            400: "Invalid credentials or email not confirmed",
        },
    )
    def post(self, request):
        email = request.data.get("email", "").lower()  # Приводим к нижнему регистру
        password = request.data.get("password")

        try:
            user_profile = UserProfile.objects.get(email=email)
        except UserProfile.DoesNotExist:
            return Response({"error": "Invalid credentials"}, status=400)

        if not user_profile.email_confirmed:
            return Response({"error": "Email not confirmed"}, status=400)

        if not check_password(password, user_profile.password_hash):
            return Response({"error": "Invalid credentials"}, status=400)

        refresh = RefreshToken.for_user(user_profile)
        # attach user_id in payload
        refresh["user_id"] = user_profile.user_id

        return Response({
            "refresh": str(refresh),
            "access": str(refresh.access_token),
            "user_id": user_profile.user_id,
        })

class RefreshTokenView(APIView):
    @swagger_auto_schema(
        request_body=openapi.Schema(
            type=openapi.TYPE_OBJECT,
            required=["refresh"],
            properties={
                "refresh": openapi.Schema(type=openapi.TYPE_STRING),
            },
        ),
        responses={
            200: openapi.Response(
                description="Access token refreshed successfully",
                schema=openapi.Schema(
                    type=openapi.TYPE_OBJECT,
                    properties={
                        "access": openapi.Schema(type=openapi.TYPE_STRING),
                    }
                )
            ),
            401: "Invalid or expired refresh token",
        }
    )
    def post(self, request):
        refresh_token = request.data.get("refresh")

        if not refresh_token:
            return Response({"error": "Refresh token is required"}, status=status.HTTP_400_BAD_REQUEST)

        try:
            refresh = RefreshToken(refresh_token)
            new_access = refresh.access_token
            return Response({"access": str(new_access)}, status=status.HTTP_200_OK)
        except Exception:
            return Response({"error": "Invalid or expired refresh token"}, status=status.HTTP_401_UNAUTHORIZED)


# ==== Wallet history: Top Up & Withdraw (read-only) ====
class WalletTopupHistoryView(APIView):
    """Возвращает историю пополнений In‑App кошелька для текущего пользователя."""

    @require_auth
    def get(self, request):
        user = request.user_profile

        # On-chain топапы
        qs_topup = WalletTopup.objects.filter(user=user)
        topup_serialized = WalletTopupHistorySerializer(qs_topup, many=True).data

        # In-app топапы (фарм/энергия -> In-App)
        qs_inapp = WithdrawalRequest.objects.filter(
            user=user,
            note__in=["In-app mint", "In-app claim"],
        )
        inapp_serialized = InappTopupSerializer(qs_inapp, many=True).data

        items = []

        for item in topup_serialized:
            items.append({
                "id": item.get("id"),
                "type": "topup",
                "token_type": item.get("token_type"),
                "amount": item.get("amount"),
                "created_at": item.get("created_at"),
                "source": item.get("payment_method"),
                "tx_signature": item.get("signature"),
            })

        for item in inapp_serialized:
            items.append({
                "id": item.get("id"),
                "type": "topup",
                "token_type": item.get("token_type"),
                "amount": item.get("amount"),
                "created_at": item.get("created_at"),
                "source": "inapp",
                "note": item.get("note"),
                "tx_signature": None,
            })

        # Сортируем по дате создания (desc)
        items = sorted(items, key=lambda x: x.get("created_at") or "", reverse=True)

        return Response({"results": items}, status=200)


class WalletWithdrawalHistoryView(APIView):
    """Возвращает историю выводов на блокчейн (как в админке WithdrawalRequest)."""

    @require_auth
    def get(self, request):
        user = request.user_profile

        qs = WithdrawalRequest.objects.filter(
            user=user,
            wallet_address__gt="",
        ).order_by("-claimed_at")

        data = WithdrawalHistorySerializer(qs, many=True).data
        return Response({"results": data}, status=200)


class WalletWithdrawalCancelView(APIView):
    """Отмена заявки на вывод пользователем (только для ещё не обработанных заявок).

    Поддерживаются:
    - kW mint (blockchain) — возврат в energy + kw_amount;
    - sBTC claim (blockchain, mining) — возврат в mined_tokens_balance + tbtc_amount.
    Для других типов (staking/rent и т.п.) отмена не разрешена этим API.
    """

    @require_auth
    def post(self, request):
        request_id = request.data.get("id")
        if not request_id:
            return Response({"error": "id is required"}, status=status.HTTP_400_BAD_REQUEST)

        user = request.user_profile

        with transaction.atomic():
            try:
                wr = (
                    WithdrawalRequest.objects.select_for_update()
                    .get(id=request_id, user=user, wallet_address__gt="")
                )
            except WithdrawalRequest.DoesNotExist:
                return Response({"error": "Withdrawal request not found"}, status=status.HTTP_404_NOT_FOUND)

            # Уже обработана админом или помечена как отменённая
            if wr.processed or "canceled" in (wr.note or "").lower():
                return Response(
                    {"error": "Withdrawal already processed or canceled"},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            # kW mint на блокчейн
            kw_mint = (
                wr.token_contract_address == "4fFS8haXMKTWfcSWjve5dxN1TX5bM1qTaxbKREhhxLa3"
                and (wr.note or "").startswith("mint")
            )
            # sBTC claim (майнинг) на блокчейн
            sbtc_claim = (
                wr.token_contract_address == "Bed7NA23HErs4AaQuiVbSAuxigb4aDjMGFXDZhWviCL4"
                and (wr.note or "").startswith("claim")
            )

            if not (kw_mint or sbtc_claim):
                return Response(
                    {"error": "Cancel is not supported for this withdrawal type yet"},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            # Возвращаем средства
            if kw_mint:
                # kW: возвращаем в energy и kw_amount
                UserProfile.objects.filter(user_id=user.user_id).update(
                    energy=F("energy") + wr.token_amount
                )
                WalletInfo.objects.filter(user=user, wallet=user.ton_wallet).update(
                    kw_amount=F("kw_amount") + wr.token_amount
                )
            elif sbtc_claim:
                # sBTC claim: безопасно возвращаем всё в mined_tokens_balance и tbtc_amount
                UserProfile.objects.filter(user_id=user.user_id).update(
                    mined_tokens_balance=F("mined_tokens_balance") + wr.token_amount
                )
                WalletInfo.objects.filter(user=user, wallet=user.ton_wallet).update(
                    tbtc_amount=F("tbtc_amount") + wr.token_amount
                )

            # Помечаем заявку как отменённую через note (без изменения схемы)
            wr.note = f"{wr.note}_canceled"
            wr.save(update_fields=["note"])

        return Response({"status": "canceled"}, status=status.HTTP_200_OK)


# Разрешённые домены для email подписок
ALLOWED_EMAIL_DOMAINS = {
    "gmail.com", "yahoo.com", "yahoo.co.uk", "outlook.com",
    "hotmail.com", "live.com", "msn.com", "icloud.com",
    "me.com", "gmx.com", "proton.me", "protonmail.com",
    "yandex.ru", "ya.ru", "mail.ru", "bk.ru", "inbox.ru",
    "list.ru", "rambler.ru",
}


def _levenshtein_distance(a: str, b: str) -> int:
    """Вычисляет расстояние Левенштейна между двумя строками"""
    if a == b:
        return 0
    if not a:
        return len(b)
    if not b:
        return len(a)
    prev_row = list(range(len(b) + 1))
    for i, ca in enumerate(a, start=1):
        curr_row = [i]
        for j, cb in enumerate(b, start=1):
            insert_cost = curr_row[j - 1] + 1
            delete_cost = prev_row[j] + 1
            replace_cost = prev_row[j - 1] + (0 if ca == cb else 1)
            curr_row.append(min(insert_cost, delete_cost, replace_cost))
        prev_row = curr_row
    return prev_row[-1]


class SubscribeEmailView(APIView):
    """View для подписки на email рассылку"""
    
    class SubscribeSerializer(serializers.Serializer):
        email = serializers.EmailField()
    
    @swagger_auto_schema(
        request_body=SubscribeSerializer,
        responses={
            200: openapi.Response(
                description="Email saved successfully",
                schema=openapi.Schema(
                    type=openapi.TYPE_OBJECT,
                    properties={
                        "message": openapi.Schema(type=openapi.TYPE_STRING),
                    }
                )
            ),
            400: "Invalid email or validation error",
            409: "Email already subscribed",
        },
        tags=["subscriptions"],
    )
    def post(self, request):
        data = request.data
        if not data or "email" not in data:
            return Response({"error": "No data provided"}, status=status.HTTP_400_BAD_REQUEST)
        
        email = data.get("email", "").strip().lower()
        if not email or '@' not in email:
            return Response({"error": "Invalid email"}, status=status.HTTP_400_BAD_REQUEST)
        
        # Запрет кириллицы
        try:
            email.encode('ascii')
        except UnicodeEncodeError:
            return Response({"error": "Invalid email: Cyrillic characters are not allowed"}, 
                          status=status.HTTP_400_BAD_REQUEST)
        
        # Парсинг email
        try:
            local_part, domain_part = email.rsplit('@', 1)
        except ValueError:
            return Response({"error": "Invalid email"}, status=status.HTTP_400_BAD_REQUEST)
        
        domain_part_lower = domain_part.lower()
        
        # Проверка домена
        if '.' not in domain_part_lower or domain_part_lower.startswith('.') or domain_part_lower.endswith('.'):
            return Response({"error": "Invalid email domain"}, status=status.HTTP_400_BAD_REQUEST)
        if '..' in domain_part_lower:
            return Response({"error": "Invalid email domain"}, status=status.HTTP_400_BAD_REQUEST)
        
        # Проверка разрешенных доменов
        if domain_part_lower not in ALLOWED_EMAIL_DOMAINS:
            closest_domain = min(ALLOWED_EMAIL_DOMAINS, key=lambda d: _levenshtein_distance(domain_part_lower, d))
            dist = _levenshtein_distance(domain_part_lower, closest_domain)
            if dist <= 2:
                suggested_email = f"{local_part}@{closest_domain}"
                return Response({
                    "error": "Invalid email domain. Possible typo detected",
                    "suggestion": suggested_email
                }, status=status.HTTP_400_BAD_REQUEST)
            return Response({"error": "Unsupported email domain"}, status=status.HTTP_400_BAD_REQUEST)
        
        # Сохранение в БД
        try:
            subscription, created = EmailSubscription.objects.get_or_create(email=email)
            if not created:
                return Response({"error": "Email already subscribed"}, status=status.HTTP_409_CONFLICT)
            
            return Response({"message": "Email saved successfully"}, status=status.HTTP_200_OK)
        except Exception as e:
            return Response({"error": str(e)}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)