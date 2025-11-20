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
                token_contract_address="EQDSYiFUtMVS9rhBDhbTfP-zbj_uqa69bHv6e5IberQH5n1N",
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


from .models import WithdrawalRequest


class WithdrawalRequestSerializer(serializers.ModelSerializer):
    class Meta:
        model = WithdrawalRequest
        fields = "__all__"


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