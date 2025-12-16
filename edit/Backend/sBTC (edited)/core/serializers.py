import random
from rest_framework import serializers

from .models import (
    ChartData,
    EngineerConfig,
    HashrateInfo,
    NFTRentalConfig,
    NFTStation,
    RoadmapItem,
    SpecialAsicStaking,
    StakingPeriodConfig,
    StationRollbackLog,
    TimedUserNFT,
    WalletInfo,
    UserActionLog,
    UserBurnedTBTC,
    UserStaking,
    WithdrawalConfig,
    GradationConfig
)


class RoadmapItemSerializer(serializers.ModelSerializer):
    class Meta:
        model = RoadmapItem
        fields = ["id", "title", "status", "order", "item_date", "title_en", "title_ru"]


from .models import UserProfile
from . import referral_v2


class UserProfileSerializer(serializers.ModelSerializer):
    last_withdrawal_date = serializers.SerializerMethodField()
    last_withdrawal_date_tbtc = serializers.SerializerMethodField()
    farm_consumption = serializers.SerializerMethodField()  # Рассчитанное потребление с учетом бустов
    magnit_percent = serializers.SerializerMethodField()  # Процент снижения потребления для Magnit
    premium_station_asset = serializers.SerializerMethodField()  # Сериализуем premium_station_asset как объект с id

    class Meta:
        model = UserProfile
        exclude = [
            "stop_mining_at1",
            "stop_mining_at2",
            "stop_mining_at3",
            "stop_mining_next",
            "wheel_slot2",
        ]

    def get_last_withdrawal_date(self, obj):
        last_request_kw = (
            WithdrawalRequest.objects.filter(
                user=obj,
                token_contract_address="4fFS8haXMKTWfcSWjve5dxN1TX5bM1qTaxbKREhhxLa3",
            )
            .order_by("-claimed_at")
            .first()
        )
        return last_request_kw.claimed_at if last_request_kw else None

    def get_last_withdrawal_date_tbtc(self, obj):
        last_request_tbtc = (
            WithdrawalRequest.objects.filter(
                user=obj,
                token_contract_address="EQBDdyCZeFFRoOmvEPZw3q_xuwGAb4qXgE2_q4WdmiBTnZLu",
            )
            .order_by("-claimed_at")
            .first()
        )
        return last_request_tbtc.claimed_at if last_request_tbtc else None

    def get_farm_consumption(self, obj):
        """Рассчитывает потребление с учетом всех бустов (Magnit, Powerbank и т.д.)"""
        from django.utils import timezone
        from core.models import Booster
        
        # Базовое потребление
        farm_consumption = (
            obj.total_farm_consumption
            - obj.rent_farm_consumption_minus
            + obj.rent_farm_consumption_plus
        )
        
        # Если базовое потребление 0, возвращаем 0 (пользователь не майнит)
        if farm_consumption <= 0:
            return 0
        
        # Powerbank
        if obj.is_powerbank_active:
            farm_consumption -= obj.powerbank_max_consume
        
        # Magnit boost
        booster = Booster.objects.filter(slug="magnit").first()
        magnit_percent = float(getattr(booster, "n1", 20))
        
        if obj.premium_sub_expires and obj.premium_sub_expires > timezone.now():
            magnit_percent = 24
        
        # Проверяем активные бусты
        active_boosts = obj.get_active_boosts()
        if 'magnit' in active_boosts:
            farm_consumption = farm_consumption * (1 - magnit_percent / 100)
        
        # Минимальное потребление только если пользователь майнит
        if farm_consumption <= 0 and obj.total_farm_consumption > 0:
            farm_consumption = 1
        
        return round(farm_consumption, 2) if farm_consumption > 0 else 0

    def get_magnit_percent(self, obj):
        """Возвращает процент снижения потребления для Magnit"""
        from django.utils import timezone
        from core.models import Booster
        
        booster = Booster.objects.filter(slug="magnit").first()
        magnit_percent = float(getattr(booster, "n1", 20))
        
        if obj.premium_sub_expires and obj.premium_sub_expires > timezone.now():
            magnit_percent = 24
        
        # Проверяем активные бусты
        active_boosts = obj.get_active_boosts()
        if 'magnit' in active_boosts:
            return magnit_percent
        
        return 0

    def get_premium_station_asset(self, obj):
        """Возвращает premium_station_asset как объект с id"""
        if obj.premium_station_asset:
            return {'id': obj.premium_station_asset.id}
        return None


from .models import (
    GenPowerStationConfig,
    RepairPowerStationConfig,
    StoragePowerStationConfig,
)


class GenPowerStationConfigSerializer(serializers.ModelSerializer):
    class Meta:
        model = GenPowerStationConfig
        fields = "__all__"


class StoragePowerStationConfigSerializer(serializers.ModelSerializer):
    class Meta:
        model = StoragePowerStationConfig
        fields = "__all__"


class RepairPowerStationConfigSerializer(serializers.ModelSerializer):
    class Meta:
        model = RepairPowerStationConfig
        fields = "__all__"


from .models import WithdrawalRequest, WalletTopup


class WithdrawalRequestSerializer(serializers.ModelSerializer):
    class Meta:
        model = WithdrawalRequest
        fields = "__all__"


# ==== Wallet history (Top Up / Withdraw) ====
from django.conf import settings


class WalletTopupHistorySerializer(serializers.ModelSerializer):
    class Meta:
        model = WalletTopup
        fields = [
            "id",
            "token_type",
            "amount",
            "payment_method",
            "mint_address",
            "sol_amount",
            "exchange_rate",
            "network",
            "created_at",
            "signature",
        ]


class InappTopupSerializer(serializers.ModelSerializer):
    token_type = serializers.SerializerMethodField()
    amount = serializers.SerializerMethodField()
    created_at = serializers.DateTimeField(source="claimed_at")

    class Meta:
        model = WithdrawalRequest
        fields = ["id", "token_type", "amount", "created_at", "note"]

    def get_token_type(self, obj):
        addr = (obj.token_contract_address or "").lower()
        if addr == settings.KW_MINT_ADDRESS.lower():
            return "kw"
        if addr == settings.SBTC_MINT_ADDRESS.lower():
            return "tbtc"
        return None

    def get_amount(self, obj):
        return obj.token_amount


class WithdrawalHistorySerializer(serializers.ModelSerializer):
    token_type = serializers.SerializerMethodField()

    class Meta:
        model = WithdrawalRequest
        fields = [
            "id",
            "token_type",
            "token_amount",
            "commision_percent",
            "is_auto",
            "note",
            "wallet_address",
            "processed",
            "claimed_at",
        ]

    def get_token_type(self, obj):
        addr = (obj.token_contract_address or "").lower()
        if addr == settings.KW_MINT_ADDRESS.lower():
            return "kw"
        if addr == settings.SBTC_MINT_ADDRESS.lower():
            return "tbtc"
        return None


class EngineerConfigSerializer(serializers.ModelSerializer):
    class Meta:
        model = EngineerConfig
        fields = "__all__"


class WithdrawConfigSerializer(serializers.ModelSerializer):
    class Meta:
        model = WithdrawalConfig
        fields = "__all__"


class NFTRentalConfigSerializer(serializers.ModelSerializer):
    class Meta:
        model = NFTRentalConfig
        fields = "__all__"


class StakingPeriodConfigSerializer(serializers.ModelSerializer):
    class Meta:
        model = StakingPeriodConfig
        fields = "__all__"


class HashrateInfoSerializer(serializers.ModelSerializer):
    class Meta:
        model = HashrateInfo
        fields = "__all__"


class UserActionLogSerializer(serializers.ModelSerializer):
    class Meta:
        model = UserActionLog
        fields = "__all__"


class StationRollbackLogSerializer(serializers.ModelSerializer):
    class Meta:
        model = StationRollbackLog
        fields = "__all__"


class NFTStationSerializer(serializers.ModelSerializer):
    class Meta:
        model = NFTStation
        fields = "__all__"


from .models import Notification  # Import the Notification model


class NotificationSerializer(serializers.ModelSerializer):
    class Meta:
        model = Notification
        fields = ["id", "notif_type", "is_read", "user"]


from .models import NFTRentalAgreement


class NFTRentalAgreementSerializer(serializers.ModelSerializer):
    class Meta:
        model = NFTRentalAgreement
        fields = [
            "id",
            "nft",
            "hashrate",
            "rentals_days",
            "start_date",
            "end_date",
            "owner_percentage",
            "platform_fee",
            "mining_speed_tbtc",
        ]


class ChartDataSerializer(serializers.ModelSerializer):
    class Meta:
        model = ChartData
        fields = ["chart_type", "filter_type", "date", "value"]


class SpecialAsicStakingSerializer(serializers.ModelSerializer):
    class Meta:
        model = SpecialAsicStaking
        fields = "__all__"

class UserBurnedTBTCSerializer(serializers.ModelSerializer):
    class Meta:
        model = UserBurnedTBTC
        fields = "__all__"
        
class TimedUserNFTSerializer(serializers.ModelSerializer):
    class Meta:
        model = TimedUserNFT
        fields = "__all__"
        
class WalletInfoSerializer(serializers.ModelSerializer):
    class Meta:
        fields = "__all__"
        model = WalletInfo

class GradationConfigSerializer(serializers.ModelSerializer):
    class Meta:
        model = GradationConfig
        fields = "__all__"
        
        
from rest_framework import serializers
from .models import UserProfile
from .utils import generate_confirmation_code
from django.contrib.auth.hashers import make_password
class RegisterSerializer(serializers.ModelSerializer):
    password = serializers.CharField(write_only=True)
    password2 = serializers.CharField(write_only=True)

    class Meta:
        model = UserProfile
        fields = ("username", "email", "password", "password2")

    def validate(self, attrs):
        if attrs["password"] != attrs["password2"]:
            raise serializers.ValidationError({"password": "Passwords must match"})
        if UserProfile.objects.filter(email=attrs["email"]).exists():
            raise serializers.ValidationError({"email": "Email already registered"})
        return attrs

    def create(self, validated_data):
        validated_data.pop("password2")
        password = validated_data.pop("password")

        # Create the user profile
        user_profile = UserProfile.objects.create(
            email_confirmation_code=generate_confirmation_code(),
            password_hash=make_password(password),
            **validated_data
        )

        # Use the database-generated ID as user_id
        user_profile.user_id = user_profile.id
        user_profile.save(update_fields=["user_id"])
        referral_v2.ensure_user_referral_code(user_profile)

        return user_profile
    
from rest_framework import serializers

class VerifyRequestSerializer(serializers.Serializer):
    publicKey = serializers.CharField()
    signatureBase58 = serializers.CharField()
    challenge = serializers.CharField()
    nonce = serializers.CharField()


# МИГРАЦИЯ NFT → SOLANA ASSETS
# Сериализаторы для покупки ASIC через Solana
class AsicPurchaseSerializer(serializers.Serializer):
    asic_name = serializers.CharField()
    asic_price = serializers.DecimalField(max_digits=20, decimal_places=9)
    transaction_signature = serializers.CharField()
    asic_index = serializers.IntegerField(required=False)
    asic_data = serializers.JSONField(required=False)


class BoostPurchaseSerializer(serializers.Serializer):
    """Сериализатор для покупки буста через Solana"""
    boost_type = serializers.ChoiceField(choices=[
        ('jarvis', 'Jarvis Bot'),
        ('asic_manager', 'ASIC Manager'),
        ('magnit', 'Magnetic ring'),
        ('cryo', 'Cryochamber'),
        ('electrics', 'Electrics'),
    ])
    boost_class = serializers.IntegerField(min_value=1, max_value=4)
    boost_price = serializers.DecimalField(max_digits=20, decimal_places=9)
    transaction_signature = serializers.CharField()


class PremiumStationPurchaseSerializer(serializers.Serializer):
    """Сериализатор для покупки премиальной станции через Solana"""
    station_type = serializers.ChoiceField(choices=[
        ('Hydroelectric Power Plant', 'Hydroelectric Power Plant'),
        ('Orbital Power Plant', 'Orbital Power Plant'),
        ('Singularity Reactor', 'Singularity Reactor'),
        ('Proton Star', 'Proton Star'),
        ('Dark Matter', 'Dark Matter'),
    ])
    station_price = serializers.DecimalField(max_digits=20, decimal_places=9)
    transaction_signature = serializers.CharField()


class StationUpgradeSolPaymentSerializer(serializers.Serializer):
    """Сериализатор для оплаты пропуска кода улучшения станции через Solana"""
    target_station_type = serializers.CharField()
    expected_price_sol = serializers.DecimalField(max_digits=20, decimal_places=9)
    transaction_signature = serializers.CharField()


class UserAssetSerializer(serializers.ModelSerializer):
    class Meta:
        from .models import UserAsset
        model = UserAsset
        fields = ['id', 'asset_hash', 'asset_name', 'purchase_time', 'status', 'metadata']


class SolanaPaymentSerializer(serializers.ModelSerializer):
    class Meta:
        from .models import SolanaPayment
        model = SolanaPayment
        fields = ['id', 'signature', 'asic_name', 'asic_price', 'network', 'created_at']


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


class SolBlockhashRequestSerializer(serializers.Serializer):
    """Сериализатор для запроса latest blockhash"""
    cluster = serializers.CharField(
        required=False,
        default='mainnet-beta',
        help_text="Сеть Solana: 'mainnet-beta' или 'devnet'"
    )


class SPLBalanceRequestSerializer(serializers.Serializer):
    """Сериализатор для запроса баланса SPL токена"""
    public_key = serializers.CharField(
        required=True,
        help_text="Публичный ключ Solana кошелька (base58 строка)"
    )
    mint_address = serializers.CharField(
        required=True,
        help_text="Адрес mint токена (base58 строка)"
    )
    cluster = serializers.CharField(
        required=False,
        default='mainnet-beta',
        help_text="Сеть Solana: 'mainnet-beta' или 'devnet'"
    )