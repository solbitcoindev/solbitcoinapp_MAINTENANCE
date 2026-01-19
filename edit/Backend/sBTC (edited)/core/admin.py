from datetime import datetime
import csv

import django
import pytoniq_core
from django import forms
from django.contrib import admin
from django.contrib.admin import SimpleListFilter
from django.db.models import F
from django.http import HttpResponse
from django.shortcuts import redirect, render
from django.urls import path, reverse
from django.utils import timezone

from core import models
from tasks.models import UserRewardReport

from .models import NFTDatabase, NFTRentalAgreement, OrbitalOwner, StationUpgradeEvent  # Import the NFTRentalAgreement model
from .models import Notification  # Import the Notification model
from .models import (
    AsicsCoefs,
    AutoWithdrawalRequest,
    Booster,
    BoosterRefund,
    EmailSubscription,
    EngineerConfig,
    GenPowerStationConfig,
    GlobalSpendStats,
    GlobalStats,
    HashrateInfo,
    KwCommissions,
    MiningCommissions,
    MintRequest,
    NFTRentalConfig,
    NFTStation,
    OverheatConfig,
    RentalCommissions,
    RepairPowerStationConfig,
    RoadmapItem,
    SolanaPayment,
    StakingPeriodConfig,
    StationNFTOwner,
    StationRollbackLog,
    StationUpgradeCode,  # Коды для перехода между типами станций
    StationUpgradeSolPayment,  # SOL платежи для пропуска кода улучшения станции
    STATION_PREFIX_MAP,
    StoragePowerStationConfig,
    TbtcCommissions,
    UserActionLog,
    UserAsset,
    UserProfile,
    UserProfileWheelProxy,
    UserStation,
    UserStaking,
    WalletTopup,
    WalletTopupExchangeRate,
    SolanaNetworkSettings,
    WheelStats,
    WithdrawalRequest,
)


class AdjustPointsForm(forms.Form):
    points = forms.IntegerField(label="Кількість поінтів", required=True)


# Register your models here.
@admin.register(RoadmapItem)
class RoadmapItemAdmin(admin.ModelAdmin):
    list_display = ("title", "status", "order")
    list_editable = ("status", "order")
    ordering = ("order",)
    search_fields = ("title",)


@admin.register(GenPowerStationConfig)
class GenPowerStationConfigAdmin(admin.ModelAdmin):
    list_display = (
        "station_type",
        "level",
        "price_kw",
        "price_tbtc",
        "generation_rate",
    )
    list_filter = ("station_type", "level")
    search_fields = ("station_type",)


@admin.register(StoragePowerStationConfig)
class StoragePowerStationConfigAdmin(admin.ModelAdmin):
    list_display = (
        "station_type",
        "level",
        "price_kw",
        "price_tbtc",
        "storage_limit",
        "requires_code",
        "code_bypass_price_sol",
    )
    list_filter = ("station_type", "level", "requires_code")
    search_fields = ("station_type",)
    list_editable = ("requires_code",)
    
    fieldsets = (
        ('Basic Information', {
            'fields': ('station_type', 'level', 'order_number')
        }),
        ('Prices and Characteristics', {
            'fields': ('price_kw', 'price_tbtc', 'storage_limit', 'duration', 'min_ton_price', 'max_ton_price')
        }),
        ('Code Settings', {
            'fields': ('requires_code', 'code_bypass_price_sol'),
            'description': 'Whether a code is required to upgrade to this station type. Applies only to level=1. If SOL price is set, users can pay to bypass the code requirement.',
        }),
    )
    
    def formfield_for_dbfield(self, db_field, request, **kwargs):
        # Use Yes/No dropdown for requires_code field
        if db_field.name == 'requires_code':
            from django import forms
            kwargs['widget'] = forms.Select(choices=[(True, 'Yes'), (False, 'No')])
        return super().formfield_for_dbfield(db_field, request, **kwargs)


@admin.register(RepairPowerStationConfig)
class RepairPowerStationConfigAdmin(admin.ModelAdmin):
    list_display = (
        "station_type",
        "price_kw",
        "price_tbtc",
    )
    list_filter = ("station_type",)
    search_fields = ("station_type",)


# from advanced_filters.admin import AdminAdvancedFiltersMixin
import csv

from django.http import HttpResponse
from rangefilter.filters import DateRangeFilter, DateTimeRangeFilter, NumericRangeFilter

MAX_LENGTH = 20


class BlockedStatusFilter(SimpleListFilter):
    """
    Кастомный фильтр для статуса блокировки пользователей
    Отображает опции: Active (не заблокированные) и Blocked (заблокированные)
    """
    title = 'Blocked Status'  # Название фильтра в интерфейсе
    parameter_name = 'blocked_status'  # Параметр в URL

    def lookups(self, request, model_admin):
        """
        Возвращает список опций для фильтра
        """
        return (
            ('active', 'Active'),  # (значение, отображаемое название)
            ('blocked', 'Blocked'),
        )

    def queryset(self, request, queryset):
        """
        Фильтрует queryset в зависимости от выбранной опции
        """
        if self.value() == 'active':
            # Показываем только не заблокированных пользователей
            return queryset.filter(blocked=False)
        elif self.value() == 'blocked':
            # Показываем только заблокированных пользователей
            return queryset.filter(blocked=True)
        # Если ничего не выбрано (All), возвращаем все записи без фильтрации
        return queryset


@admin.register(UserProfile)
class UserProfileAdmin(admin.ModelAdmin):
    list_display = (
        "user_id",
        "short_first_name",
        "username",
        "formatted_energy",
        "kw_wallet",
        "tbtc_wallet",
        "mined_tokens_balance",
        "station_type",
        "formatted_storage",
        "formatted_storage_limit",
        "formatted_generation_rate",
        "formatted_power",
        "register_date",
    )
    readonly_fields = (
        "last_kw_bonus_claimed_at",
        "last_tbtc_bonus_claimed_at",
        "last_staking_bonus_claimed_at",
        "register_date",
    )
    exclude = (
        "current_station_nft",
        "hydro_prev_energy",
        "hydro_prev_power",
        "hydro_prev_station_type",
        "hydro_prev_storage_level",
        "hydro_prev_generation_level",
        "hydro_prev_engineer_level",
    )

    def formatted_energy(self, obj):
        return f"{obj.energy:.3f}"

    formatted_energy.short_description = "energy"
    formatted_energy.admin_order_field = "energy"

    def formatted_storage(self, obj):
        return f"{obj.storage:.3f}"

    formatted_storage.short_description = "storage"
    formatted_storage.admin_order_field = "storage"

    def formatted_storage_limit(self, obj):
        return f"{obj.storage_limit:.3f}"

    formatted_storage_limit.short_description = "Storage limit"
    formatted_storage_limit.admin_order_field = "storage_limit"

    def formatted_generation_rate(self, obj):
        return f"{obj.generation_rate:.3f}"

    formatted_generation_rate.short_description = "Generation rate"
    formatted_generation_rate.admin_order_field = "generation_rate"

    def formatted_power(self, obj):
        return f"{obj.power:.3f}"

    formatted_power.short_description = "power"
    formatted_power.admin_order_field = "power"
    
    def short_first_name(self, obj):
        name = obj.first_name or ""
        return (name[:MAX_LENGTH] + "...") if len(name) > MAX_LENGTH else name
    short_first_name.short_description = "First name"
    short_first_name.admin_order_field = "first_name"


    list_filter = [
        BlockedStatusFilter,  # Фильтр по статусу блокировки
        "station_type",
        ("energy", NumericRangeFilter),
        ("kw_wallet", NumericRangeFilter),
        ("tbtc_wallet", NumericRangeFilter),
        ("user_id", NumericRangeFilter),
        ("storage_level", NumericRangeFilter),
        ("generation_level", NumericRangeFilter),
        ("register_date", DateTimeRangeFilter),
        ("referrer__user_id", NumericRangeFilter),
    ]

    actions = [
        "export_as_csv",
        "mark_as_blocked",
        "mark_as_unblocked",
        "restart_mining_after_error",
        "force_start_mining",
    ]

    def export_as_csv(self, request, queryset):
        meta = self.model._meta
        field_names = [field.name for field in meta.fields]

        response = HttpResponse(content_type="text/csv")
        response["Content-Disposition"] = "attachment; filename={}.csv".format(meta)
        writer = csv.writer(response)

        writer.writerow(field_names + ["staking_amount"])
        for obj in queryset:
            stakings = UserStaking.objects.filter(
                user=obj,
                last_collected__lt=F("end_date"),
                confirmed=True,
            )
            now = timezone.now()
            token_amount = 0
            for s in stakings:
                curr = now
                if s.end_date < now:
                    curr = s.end_date
                days_passed = (curr - s.last_collected).total_seconds() / 24 / 60 / 60
                daily_profit = float(s.token_amount) * float(s.apr) / 100 / 365
                collected = daily_profit * days_passed
                token_amount += collected
            row = writer.writerow(
                [getattr(obj, field) for field in field_names] + [token_amount]
            )

        return response

    export_as_csv.short_description = "Export Selected"

    def mark_as_blocked(self, request, queryset):
        queryset.update(blocked=True)

    mark_as_blocked.short_description = "Block selected users"

    def mark_as_unblocked(self, request, queryset):
        queryset.update(blocked=False)

    mark_as_unblocked.short_description = "Unblock selected users"

    @admin.action(description="Restart mining (only users stopped after error)")
    def restart_mining_after_error(self, request, queryset):
        now = timezone.now()
        updated = (
            queryset.filter(is_mining=False, mining_was_stopped=True)
            .update(
                is_mining=True,
                mining_was_stopped=False,
                started_mining_at=now,
            )
        )
        self.message_user(
            request,
            f"Restarted mining for {updated} user(s) that were stopped after error.",
        )

    @admin.action(description="Force start mining (selected users)")
    def force_start_mining(self, request, queryset):
        now = timezone.now()
        updated = queryset.update(
            is_mining=True,
            mining_was_stopped=False,
            started_mining_at=now,
        )
        self.message_user(
            request,
            f"Force started mining for {updated} user(s).",
        )

    search_fields = ("user_id", "station_type", "ton_wallet", "username", "first_name", "email")

    autocomplete_fields = ["referrer", "referrer_level_2"]

    # change_list_template = "admin/adjust_points.html"

    # def get_urls(self):
    #     urls = super().get_urls()
    #     custom_urls = [
    #         path(
    #             "adjust-points/<int:user_id>/",
    #             self.admin_site.admin_view(self.adjust_points),
    #             name="adjust_points",
    #         ),
    #     ]
    #     return custom_urls + urls

    # def adjust_points(self, request, user_id):
    #     if request.method == "POST":
    #         form = AdjustPointsForm(request.POST)
    #         if form.is_valid():
    #             points = form.cleaned_data["points"]
    #             UserProfile.objects.filter(user_id=user_id).update(
    #                 energy=F("energy") + points
    #             )
    #             self.message_user(request, f"Поінти успішно оновлено на {points}")
    #             return redirect("..")
    #     else:
    #         form = AdjustPointsForm()

    #     context = {
    #         "form": form,
    #         "title": "Регулювання поінтів",
    #         "user_id": user_id,
    #     }
    #     return render(request, "admin/adjust_points.html", context)


@admin.register(WithdrawalRequest)
class WithdrawalRequestAdmin(admin.ModelAdmin):
    autocomplete_fields = ["user"]

    list_display = (
        "user",
        "wallet_address",
        "token_amount",
        "token_contract_address",
        "claimed_at",
        "processed",
        "energy",
        "tbtc_left",
        "tbtc_claimed_period",
        "station_type",
        "generation_level",
        "storage_level",
        "generation_rate",
        "is_auto",
        "note",
        "commision_percent",
    )
    list_filter = (
        "processed",
        "claimed_at",
        "token_contract_address",
        "is_auto",
        "note",
    )
    search_fields = ("user__user_id", "wallet_address", "token_contract_address")
    actions = ["mark_as_processed", "mark_as_unprocessed", "export_to_csv"]

    @admin.action(description="Mark selected withdrawal requests as processed")
    def mark_as_processed(self, request, queryset):
        updated = queryset.update(processed=True)
        self.message_user(
            request,
            f"{updated} withdrawal request(s) were marked as processed.",
        )

    @admin.action(description="Unmark selected withdrawal requests as processed")
    def mark_as_unprocessed(self, request, queryset):
        updated = queryset.update(processed=False)
        self.message_user(
            request,
            f"{updated} withdrawal request(s) were marked as not processed.",
        )

    @admin.action(description="Export withdrawal requests to CSV")
    def export_to_csv(self, request, queryset):
        # Константы адресов токенов
        SBTC_ADDRESS = "Bed7NA23HErs4AaQuiVbSAuxigb4aDjMGFXDZhWviCL4"
        KW_ADDRESS = "4fFS8haXMKTWfcSWjve5dxN1TX5bM1qTaxbKREhhxLa3"
        
        # Используем выбранные записи (queryset) вместо фильтрации всех записей
        withdrawals = queryset.select_related('user').order_by('claimed_at')
        
        # Формируем имя файла с датой создания
        date_str = datetime.now().strftime('%Y-%m-%d_%H-%M-%S')
        filename = f'withdrawal_requests_{date_str}.csv'
        
        # Создаем HTTP ответ с CSV
        response = HttpResponse(content_type='text/csv; charset=utf-8')
        response['Content-Disposition'] = f'attachment; filename="{filename}"'
        
        # Добавляем BOM для корректного отображения в Excel
        response.write('\ufeff')
        
        writer = csv.writer(response)
        
        # Получаем базовый URL для админки
        # Используем request.build_absolute_uri для получения полного URL
        admin_base_url = request.build_absolute_uri('/admpan12453/')
        # Убираем лишний слэш в конце если есть
        if admin_base_url.endswith('/'):
            admin_base_url = admin_base_url[:-1]
        
        # Заголовки CSV
        headers = [
            'User ID',
            'Username',
            'Wallet Address',
            'Token Amount Full',
            'Token Amount After Commission',
            'Token Contract Address',
            'Claimed At',
            'Mining Speed / Generation Rate',
            'Hours Since Last Claim',
            'Could Mine/Generate Amount',
            'Had Energy For Mining',
            'Suspicion Status',
            'Admin Link'
        ]
        writer.writerow(headers)
        
        for withdrawal in withdrawals:
            user = withdrawal.user
            
            # Получаем последний обработанный клейм для этого пользователя и токена
            last_claim = WithdrawalRequest.objects.filter(
                user=user,
                token_contract_address=withdrawal.token_contract_address,
                processed=True
            ).order_by('-claimed_at').first()
            
            # Вычисляем время с последнего клейма
            if last_claim:
                hours_since_last_claim = (withdrawal.claimed_at - last_claim.claimed_at).total_seconds() / 3600
            else:
                # Если нет предыдущего клейма, используем дату регистрации пользователя
                hours_since_last_claim = (withdrawal.claimed_at - user.register_date).total_seconds() / 3600
            
            # Вычисляем сумму после комиссии
            # Для kW используем 20% комиссии вместо сохраненного значения
            commission_percent = withdrawal.commision_percent
            if withdrawal.token_contract_address == KW_ADDRESS:
                commission_percent = 0.20  # 20% для kW
            
            if commission_percent > 0:
                if withdrawal.token_contract_address == SBTC_ADDRESS and float(withdrawal.token_amount) < 100:
                    # Правило "минус 1" для малых сумм sBTC
                    token_amount_after_commission = float(withdrawal.token_amount) - 1
                else:
                    token_amount_after_commission = float(withdrawal.token_amount) * (1 - commission_percent)
            else:
                token_amount_after_commission = float(withdrawal.token_amount)
            
            # Аналитика в зависимости от типа токена
            if withdrawal.token_contract_address == SBTC_ADDRESS:
                # Для sBTC: используем сохраненное Total Mining Speed или текущее значение
                if withdrawal.total_mining_speed is not None and withdrawal.total_mining_speed > 0:
                    total_mining_speed = withdrawal.total_mining_speed
                else:
                    # Fallback на текущее значение если не сохранено
                    total_mining_speed = (
                        user.total_mining_speed - user.rent_total_mining_speed_minus
                    )
                
                # Вычисляем сколько мог добыть за период
                could_mine_amount = total_mining_speed * hours_since_last_claim
                
                # Проверяем была ли энергия для майнинга на момент запроса
                # Используем сохраненное значение energy (kw_wallet на момент запроса)
                # Получаем потребление фермы (используем текущее значение как приближение)
                farm_consumption = (
                    user.total_farm_consumption 
                    - user.rent_farm_consumption_minus 
                    + user.rent_farm_consumption_plus
                )
                
                # Учитываем Powerbank если был активен
                if user.is_powerbank_active and hasattr(user, 'powerbank_max_consume'):
                    farm_consumption -= user.powerbank_max_consume
                
                # Учитываем Magnit буст
                booster = Booster.objects.filter(slug="magnit").first()
                magnit_percent = float(getattr(booster, "n1", 20)) if booster else 20
                
                if user.premium_sub_expires and user.premium_sub_expires > timezone.now():
                    magnit_percent = 24
                
                # Проверяем активные бусты через get_active_boosts()
                if hasattr(user, 'get_active_boosts'):
                    active_boosts = user.get_active_boosts()
                    if 'magnit' in active_boosts:
                        farm_consumption = farm_consumption * (1 - magnit_percent / 100)
                
                if farm_consumption <= 0:
                    farm_consumption = 1
                
                # Проверяем наличие энергии (минимум на 24 часа)
                had_energy = withdrawal.energy >= farm_consumption * 24 if farm_consumption > 0 else False
                
                # Определяем подозрительность
                suspicion_status = "No suspicions"
                if could_mine_amount < float(withdrawal.token_amount):
                    suspicion_status = "Suspicious: insufficient time for mining"
                elif not had_energy:
                    suspicion_status = "Suspicious: insufficient energy for mining"
                
                mining_speed_or_rate = f"{total_mining_speed:.2f} sBTC/h"
                could_amount = could_mine_amount
                
            elif withdrawal.token_contract_address == KW_ADDRESS:
                # Для kW: используем сохраненное Generation Rate
                generation_rate = float(withdrawal.generation_rate)
                
                # Вычисляем сколько мог сгенерировать за период
                could_generate_amount = generation_rate * hours_since_last_claim
                
                # Для kW не требуется проверка энергии для генерации (энергия генерируется)
                had_energy = "N/A"
                
                # Определяем подозрительность
                suspicion_status = "No suspicions"
                if could_generate_amount < float(withdrawal.token_amount):
                    suspicion_status = "Suspicious: insufficient time for generation"
                
                mining_speed_or_rate = f"{generation_rate:.2f} kW/h"
                could_amount = could_generate_amount
                
            else:
                mining_speed_or_rate = "N/A"
                could_amount = 0
                had_energy = "N/A"
                suspicion_status = "Unknown token"
            
            # Формируем ссылку на админку для UserAsset
            # Формат: https://api.sbtc.mn/admpan12453/core/userasset/?q={user_id}
            admin_link = f"{admin_base_url}/core/userasset/?q={user.user_id}"
            
            # Записываем строку в CSV
            writer.writerow([
                user.user_id,
                user.username,
                withdrawal.wallet_address,
                float(withdrawal.token_amount),
                f"{token_amount_after_commission:.8f}",
                withdrawal.token_contract_address,
                withdrawal.claimed_at.strftime('%Y-%m-%d %H:%M:%S'),
                mining_speed_or_rate,
                f"{hours_since_last_claim:.2f}",
                f"{could_amount:.8f}",
                "Yes" if had_energy is True else "No" if had_energy is False else had_energy,
                suspicion_status,
                admin_link
            ])
        
        return response


@admin.register(EngineerConfig)
class EngineerConfigAdmin(admin.ModelAdmin):
    list_display = ("level", "tap_power", "hire_cost", "hire_cost_fbtc")
    ordering = ("level",)
    search_fields = ("level",)


@admin.register(AsicsCoefs)
class AsicsCoefsAdmin(admin.ModelAdmin):
    list_display = ("address", "coef")
    search_fields = ("address",)


@admin.register(OverheatConfig)
class OverheatConfigAdmin(admin.ModelAdmin):
    list_display = [field.name for field in OverheatConfig._meta.get_fields()]
    # list_editable = (
    #     "min_duration",
    #     "max_duration",
    #     "activation_count",
    #     "activation_period_minutes",
    #     "taps_before_health_reduction",
    #     "health_reduction_percentage",
    # )


from .models import WithdrawalConfig


@admin.register(WithdrawalConfig)
class WithdrawalConfigAdmin(admin.ModelAdmin):
    list_display = [field.name for field in WithdrawalConfig._meta.get_fields()]
    exclude = ('gradation_value',)


@admin.register(AutoWithdrawalRequest)
class AutoWithdrawalRequestAdmin(admin.ModelAdmin):
    list_display = [
        field.name
        for field in AutoWithdrawalRequest._meta.get_fields()
        if field.name != "id"
    ]
    list_filter = ["status", "token_type", "token_type", "claimed_at"]
    search_fields = ["username", "user__user_id", "tx_id"]
    autocomplete_fields = ["user"]


@admin.register(KwCommissions)
class KwCommissionsAdmin(admin.ModelAdmin):
    list_display = [field.name for field in KwCommissions._meta.get_fields()]

    list_filter = [
        ("date", DateRangeFilter),
    ]


@admin.register(TbtcCommissions)
class TbtcCommissionsAdmin(admin.ModelAdmin):
    list_display = [field.name for field in TbtcCommissions._meta.get_fields()]

    list_filter = [
        ("date", DateRangeFilter),
    ]


@admin.register(MiningCommissions)
class MiningCommissionsAdmin(admin.ModelAdmin):
    list_display = [field.name for field in MiningCommissions._meta.get_fields()]

    list_filter = [
        ("date", DateRangeFilter),
    ]


@admin.register(RentalCommissions)
class RentalCommissionsAdmin(admin.ModelAdmin):
    list_display = [field.name for field in RentalCommissions._meta.get_fields()]

    list_filter = [
        ("date", DateRangeFilter),
    ]


from django.db.models import Count, Sum, Q


@admin.register(UserProfileWheelProxy)
class UserProfileStatsAdmin(admin.ModelAdmin):
    list_display = (
        "user_id",
        "username",
        "wallet",
        "station_type",
        "total_spins",
        "total_kw_get",
        "kw_spins",
        "total_tbtc_get",
        "tbtc_spins",
        "total_nft_get",
        "register_date",
    )

    search_fields = ("user_id", "station_type", "ton_wallet", "username")
    autocomplete_fields = ["referrer", "referrer_level_2"]

    def get_queryset(self, request):
        qs = super().get_queryset(request)
        return qs.annotate(
            total_spins_db=Count("userreward"),
            total_kw_get_db=Sum("userreward__asset_quantity", filter=Q(userreward__asset_type="kW")),
            kw_spins_db=Count("userreward", filter=Q(userreward__paid_with="kW")),
            total_tbtc_get_db=Sum("userreward__asset_quantity", filter=Q(userreward__asset_type="tBTC")),
            tbtc_spins_db=Count("userreward", filter=Q(userreward__paid_with="tBTC")),
            total_nft_get_db=Count("userreward", filter=Q(userreward__asset_type="ASIC")),
        )

    def wallet(self, obj):
        if not obj.ton_wallet:
            return ""
        return pytoniq_core.Address(obj.ton_wallet).to_str(is_user_friendly=True)

    def total_spins(self, obj):
        return obj.total_spins_db
    total_spins.admin_order_field = "total_spins_db"

    def total_kw_get(self, obj):
        return obj.total_kw_get_db
    total_kw_get.admin_order_field = "total_kw_get_db"

    def kw_spins(self, obj):
        return obj.kw_spins_db
    kw_spins.admin_order_field = "kw_spins_db"

    def total_tbtc_get(self, obj):
        return obj.total_tbtc_get_db
    total_tbtc_get.admin_order_field = "total_tbtc_get_db"

    def tbtc_spins(self, obj):
        return obj.tbtc_spins_db
    tbtc_spins.admin_order_field = "tbtc_spins_db"


    def total_nft_get(self, obj):
        return obj.total_nft_get_db
    total_nft_get.admin_order_field = "total_nft_get_db"


@admin.register(WheelStats)
class WheelStatsAdmin(admin.ModelAdmin):
    list_display = [field.name for field in WheelStats._meta.get_fields()]

    list_filter = [
        ("date", DateRangeFilter),
    ]


@admin.register(StakingPeriodConfig)
class StakingPeriodConfigAdmin(admin.ModelAdmin):
    list_display = ("days", "apr")
    search_fields = ("days",)


@admin.register(UserStaking)
class UserStakingAdmin(admin.ModelAdmin):
    list_display = (
        "user__user_id",
        "user__username",
        "tx_id",
        "wallet_address",
        "token_amount",
        "apr",
        "days",
        "reward",
        "collected",
        "start_date",
        "end_date",
        "status",
    )
    list_filter = ("apr", "days", "status")
    search_fields = ("user__user_id", "user__username", "tx_id")
    autocomplete_fields = ["user"]


@admin.register(HashrateInfo)
class HashrateInfoAdmin(admin.ModelAdmin):
    list_display = ("hashrate",)


@admin.register(BoosterRefund)
class BoosterRefundAdmin(admin.ModelAdmin):
    list_display = (
        "user__user_id",
        "user__username",
        "booster__slug",
        "days_left",
        "total_amount",
        "old_price",
        "new_price",
        "created_at",
        "processed",
    )
    list_filter = ("booster__slug", "processed")
    search_fields = ("user__user_id", "user__username", "booster__slug")


# Закомментировано - старая система NFT
# @admin.register(StationNFTOwner)
# class MintRequestAdmin(admin.ModelAdmin):
#     list_display = (
#         "user",
#         "wallet",
#         "nft",
#     )
#     search_fields = ("user__user_id", "user__username", "wallet", "nft")
#     autocomplete_fields = ["user"]


# Закомментировано - старая система NFT
# @admin.register(MintRequest)
# class MintRequestAdmin(admin.ModelAdmin):
#     list_display = (
#         "user",
#         "wallet2",
#         "nft_required",
#         "nft_sent_1",
#         "nft_sent_2",
#         "kw_spent",
#         "tbtc_spent",
#         "status",
#         "created_at",
#     )
#     autocomplete_fields = ["user"]
#     list_filter = ("status", "created_at")
#     search_fields = ("user__user_id", "wallet")
#
#     def wallet2(self, obj):
#         if not obj.wallet:
#             return ""
#         return pytoniq_core.Address(obj.wallet).to_str(
#             is_user_friendly=True, is_bounceable=False
#         )


class NFTStationAdmin(admin.ModelAdmin):
    list_display = (
        "station_type",
        "level",
        "construction_time",
        "active_image",
        "construction_image",
    )
    search_fields = ("station_type", "level")
    list_filter = ("station_type", "level")
    readonly_fields = ("construction_time",)

    # def assign_nft_station(self, request, queryset):
    #     for station in queryset:
    #         user_id = request.POST.get("user_id")
    #         user = UserProfile.objects.get(user_id=user_id)
    #         user.nft_count += 1
    #         user.save()
    #         UserActionLog.objects.create(
    #             user=user,
    #             action="Assigned NFT station",
    #             details=f"Assigned {station.station_type} level {station.level} to user {user_id}",
    #         )
    #     self.message_user(request, "NFT station assigned successfully")

    # actions = [assign_nft_station]


admin.site.register(NFTStation, NFTStationAdmin)


class UserActionLogAdmin(admin.ModelAdmin):
    autocomplete_fields = ["user"]
    # list_display = (
    #     "user_id",
    #     "username",
    #     "wallet",
    #     "action",
    #     "details",
    #     "status",
    #     "date",
    # )
    # search_fields = ("user__user_id", "user__username", "user__ton_wallet")
    # list_filter = ("action", "status", "date")


admin.site.register(UserActionLog, UserActionLogAdmin)


# Закомментировано - старая система NFT
# class StationRollbackLogAdmin(admin.ModelAdmin):
#     autocomplete_fields = ["user"]
#     # list_display = ("user_id", "username", "wallet", "from_station", "date")
#     # search_fields = ("user__user_id", "user__username", "user__ton_wallet")
#     # list_filter = ("from_station", "date")
#
#
# admin.site.register(StationRollbackLog, StationRollbackLogAdmin)


@admin.register(NFTRentalAgreement)
class NFTRentalAgreementAdmin(admin.ModelAdmin):
    list_display = (
        "nft",
        "name",
        "owner",
        "renter",
        "rentals_days",
        "start_date",
        "end_date",
        "owner_percentage",
    )
    search_fields = ("nft", "owner__user_id", "renter__user_id")
    list_filter = ("owner_percentage", "rentals_days")
    autocomplete_fields = ["owner", "renter"]


@admin.register(Notification)
class NotificationAdmin(admin.ModelAdmin):
    list_display = ("user", "notif_type", "is_read", "created_at")
    list_filter = ("notif_type", "is_read")
    search_fields = ("user__user_id", "notif_type")
    autocomplete_fields = ["user"]


@admin.register(NFTRentalConfig)
class NFTRentalConfigAdmin(admin.ModelAdmin):
    pass
    # list_display = ("nft", "rental_price", "rental_period")
    # search_fields = ("nft",)
    # list_filter = ("rental_period",)


from django.contrib import admin

from .models import ChartData


@admin.register(ChartData)
class ChartDataAdmin(admin.ModelAdmin):
    list_display = ("chart_type", "date", "value")
    list_filter = ("chart_type",)
    search_fields = ("chart_type", "date")


from django.template.response import TemplateResponse
from django.contrib import messages
from django.http import HttpResponseRedirect
from django.urls import reverse
import hashlib
import base58
import time
from decimal import Decimal
from django.db import transaction

@admin.register(GlobalStats)
class GlobalStatsAdmin(admin.ModelAdmin):
    change_list_template = "admin/globalstats_vertical.html"

    def changelist_view(self, request, extra_context=None):
        # In your case, probably only one row of stats exists
        stats = GlobalStats.objects.first()

        context = {
            **self.admin_site.each_context(request),
            "stats": stats,
        }
        return TemplateResponse(request, self.change_list_template, context)


# Формы для управления ассетами
class AddAssetForm(forms.ModelForm):
    """Форма для добавления ассета"""
    class Meta:
        model = models.UserAsset
        fields = ['user']  # Только user для autocomplete
    
    asset_type = forms.ChoiceField(
        label="Asset Type",
        choices=[
            ('asic', 'ASIC'),
            ('station', 'Premium Station'),
            ('boost', 'Boost'),
        ],
        required=True
    )
    asset_name = forms.CharField(
        label="Asset Name",
        max_length=255,
        required=True,
        help_text="Введите название ассета (например: ASIC S11 XP, Hydroelectric Power Plant)"
    )
    boost_type = forms.ChoiceField(
        label="Boost Type",
        choices=[
            ('jarvis', 'Jarvis Bot'),
            ('asic_manager', 'ASIC Manager'),
            ('magnit', 'Magnetic ring'),
            ('cryo', 'Cryochamber'),
            ('electrics', 'Electrics'),
        ],
        required=False,
        help_text="Выберите тип буста (только для Asset Type = Boost)"
    )
    boost_class = forms.IntegerField(
        label="Boost Class",
        required=False,
        min_value=1,
        max_value=4,
        help_text="Введите класс буста (только для Asset Type = Boost)"
    )
    
    def save(self, commit=True):
        """Переопределяем save, чтобы форма не сохраняла объект"""
        # Не сохраняем, так как логика сохранения в add_view
        return None
    
    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        # Настраиваем отображение в выпадающем списке
        self.fields['user'].label_from_instance = lambda obj: f"User ID: {obj.user_id} ({obj.username})"


class DeleteAssetForm(forms.ModelForm):
    """Форма для удаления ассета"""
    class Meta:
        model = models.UserAsset
        fields = ['user']  # Только user для autocomplete
    
    def save(self, commit=True):
        """Переопределяем save, чтобы форма не сохраняла объект"""
        # Не сохраняем, так как логика сохранения в delete_view
        return None
    
    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        # Настраиваем отображение в выпадающем списке
        self.fields['user'].label_from_instance = lambda obj: f"User ID: {obj.user_id} ({obj.username})"


@admin.register(StationUpgradeEvent)
class StationUpgradeEventAdmin(admin.ModelAdmin):
    change_list_template = "admin/station_upgrade_event_vertical.html"

    list_filter = (
        ("upgrade_date", DateTimeRangeFilter),
    )

    def changelist_view(self, request, extra_context=None):
        # 1. Отримуємо стандартний ChangeList
        cl = self.get_changelist_instance(request)

        # 2. Беремо queryset вже з урахуванням усіх фільтрів (у тому числі rangefilter)
        qs = cl.get_queryset(request)

        # 3. Рахуємо статистику
        stats = (
            qs.values("level")
            .annotate(count=Count("id"))
            .order_by("level")
        )

        # 4. Збираємо media
        media = self.media
        for spec in getattr(cl, "filter_specs", []):
            try:
                media = media + spec.field.widget.media
            except AttributeError:
                pass

        # 5. Віддаємо у шаблон
        context = {
            **self.admin_site.each_context(request),
            "stats": stats,
            "title": "Статистика апгрейдів станцій",
            "opts": self.model._meta,
            "cl": cl,
            "media": media,
        }
        return TemplateResponse(request, self.change_list_template, context)

from django.db.models import Sum, F, Value, Count
from django.db.models import Sum, Case, When, FloatField, Count, F, Value
from django.db.models.functions import Concat

@admin.register(UserRewardReport)
class UserRewardReportAdmin(admin.ModelAdmin):
    change_list_template = "admin/userreward_report.html"
    list_filter = (("created_at", DateTimeRangeFilter),)

    def changelist_view(self, request, extra_context=None):
        cl = self.get_changelist_instance(request)
        qs = cl.get_queryset(request)

        # формуємо Parameter name
        SPIN_PRICE = {
    "kW": 499,
    "tBTC": 49,
}
        
        report_qs = (
    qs.annotate(
        parameter_name=Concat(
            F("asset_type"),
            Value(" "),
            F("asset_quantity"),
            Value(" шт."),
            output_field=django.db.models.CharField()
        )
    )
    .values("parameter_name")
    .annotate(
        spins_count=Count("id"),
        # Spent = кількість спінів * ціна спіна
        spent_kW=Count(
            Case(
                When(paid_with="kW", then=1),
            )
        ) * SPIN_PRICE["kW"],
        spent_tBTC=Count(
            Case(
                When(paid_with="tBTC", then=1),
            )
        ) * SPIN_PRICE["tBTC"],
        # Won = кількість призів (спінів) цього asset_type
        won_kW=Count(
            Case(
                When(paid_with="kW", then=1),
            )
        ),
        won_tBTC=Count(
            Case(
                When(paid_with="tBTC", then=1),
            )
        ),
    )
    .order_by("parameter_name")
)



        # 4. Збираємо media
        media = self.media
        for spec in getattr(cl, "filter_specs", []):
            try:
                media = media + spec.field.widget.media
            except AttributeError:
                pass

        context = {
            **self.admin_site.each_context(request),
            "cl": cl,
            "report": report_qs,
            "title": "Звіт Колеса Фортуни",
            "opts": self.model._meta,
            "media": media,
        }
        return TemplateResponse(request, self.change_list_template, context)



@admin.register(GlobalSpendStats)
class GlobalSpendStatsAdmin(admin.ModelAdmin):
    list_display = (
        "total_energy_accumulated",
        "energy_spent_build",
        "energy_spent_upgrade",
        "energy_spent_engineer",
        "energy_spent_repair",
        "tbtc_spent_build",
        "tbtc_spent_upgrade",
    )


@admin.register(models.DailyStat)
class DailyStatAdmin(admin.ModelAdmin):
    list_display = ("date", "stat_type", "value")
    list_filter = [
        ("date", DateRangeFilter),
    ]
    ordering = ("-date", "stat_type")


@admin.register(models.MiningStats)
class MiningStatsAdmin(admin.ModelAdmin):
    list_display = (
        "total_tbtc_mined",
        "total_tbtc_claimed",
        "energy_spent_mining",
        "energy_saved_powerbank",
        "energy_saved_magnet",
    )


@admin.register(models.JarvisEnergyStat)
class JarvisEnergyStatAdmin(admin.ModelAdmin):
    list_display = (
        "date",
        "total_jarvis_energy",
        "jarvis_level_1",
        "jarvis_level_2",
        "jarvis_level_3",
        "jarvis_level_4",
        "jarvis_level_5",
    )
    list_filter = [
        ("date", DateRangeFilter),
    ]


@admin.register(models.StationLevelStat)
class StationLevelStatAdmin(admin.ModelAdmin):
    list_display = (
        "count_10_3",
        "count_10_2",
        "count_10_1",
        "count_9_3",
        "count_9_2",
        "count_9_1",
        "count_8_3",
        "count_8_2",
        "count_8_1",
        "count_7_3",
        "count_7_2",
        "count_7_1",
        "count_6_3",
        "count_6_2",
        "count_6_1",
        "count_5_3",
        "count_5_2",
        "count_5_1",
        "count_4_3",
        "count_4_2",
        "count_4_1",
        "count_3_3",
        "count_3_2",
        "count_3_1",
        "count_2_3",
        "count_2_2",
        "count_2_1",
        "count_1_3",
        "count_1_2",
        "count_1_1",
    )


@admin.register(models.SpecialAsicStaking)
class SpecialAsicStakingAdmin(admin.ModelAdmin):
    list_display = (
        "user",
        "user__ton_wallet",
        "token_amount",
        "start_date",
        "end_date",
        "days",
        "apr",
        "status",
    )
    list_filter = ("status", "days")
    search_fields = (
        "user__user_id",
        "user__username",
    )
    autocomplete_fields = ["user"]


from import_export.admin import ImportExportModelAdmin
from import_export import resources
from .models import BurnedTBTCBase

class BurnedTBTCBaseResource(resources.ModelResource):
    class Meta:
        model = BurnedTBTCBase

@admin.register(models.BurnedTBTCBase)
class BurnedTBTCBaseAdmin(ImportExportModelAdmin):
    resource_class = BurnedTBTCBaseResource
    list_display = ("wallet", "amount", "upload_date")
    list_filter = [
        ("upload_date", DateTimeRangeFilter),
        ("amount", NumericRangeFilter),
    ]
    search_fields = ("wallet",)
    ordering = ("-upload_date",)


@admin.register(models.UserBurnedTBTC)
class UserBurnedTBTCAdmin(admin.ModelAdmin):
    list_display = ("user", "user__username", "wallet_readable", "amount", "apr", "unlock_date_1", 'unlock_date_2', "unlock_date_3", "unlock_date_4", "unlock_date_5", "unlock_date_6")
    list_filter = [
        ("amount", NumericRangeFilter),
    ]
    search_fields = ("user__user_id", "user__username", "wallet")
    autocomplete_fields = ["user"]

    def wallet_readable(self, obj):
        if not obj.wallet:
            return ""
        return pytoniq_core.Address(obj.wallet).to_str(is_user_friendly=True)
        
@admin.register(models.LinkedUserNFT)
class LinkedUserNFTAdmin(admin.ModelAdmin):
    list_display = ("user", "wallet", "nft_address")
    search_fields = ("user__user_id", "user__username", "wallet", "nft_address")
    autocomplete_fields = ["user"]
    
    def nft_name(self, obj):
        nft = models.NFTDatabase.objects.filter(nft=obj.nft_address).first()
        return nft.name if nft else "-"


@admin.register(models.NFTDatabase)
class NFTDatabaseAdmin(admin.ModelAdmin):
    list_display = ("nft", "hashrate", "name", "mining_speed_tbtc", "consumption_kw")
    search_fields = ("nft", "name")
    list_filter = ("hashrate",)
    
    def has_add_permission(self, request):
        return False
    
@admin.register(models.BufferTransaction)
class BufferTransactionAdmin(admin.ModelAdmin):
    list_display = ("tx_hash", "address", "success")
    search_fields = ("tx_hash", "address")
    list_filter = ("success",)

    
@admin.register(models.GradationConfig)
class GradationConfigAdmin(admin.ModelAdmin):
    list_display = ("name", "gradation_minutes", "gradation_value_tbtc")
    search_fields = ("name",)
    list_filter = ("name",)
    fields = ("name", "gradation_minutes", "gradation_value_tbtc")
    
@admin.register(models.TimedUserNFT)
class TimedUserNFTAdmin(admin.ModelAdmin):
    list_display = ("user", "wallet", "name", "collection", "nft_address", "block_until")
    search_fields = ("user__user_id", "user__username", "wallet", "name", "collection", "nft_address")
    list_filter = ("collection", "name")
    autocomplete_fields = ["user"]
    

@admin.register(models.WalletInfo)
class WalletInfoAdmin(admin.ModelAdmin):
    list_display = ("user", "wallet", "kw_amount", "tbtc_amount", "tbtc_amount_s21", "tbtc_amount_sx", "block_until")
    search_fields = ("user__user_id", "user__username", "wallet")
    autocomplete_fields = ["user"]


# Закомментировано - старая система NFT
# @admin.register(OrbitalOwner)
# class OrbitalOwnerAdmin(admin.ModelAdmin):
#     list_display = ("user", "nft_address")
#     search_fields = ("user__user_id", "user__username", "nft_address")
#     autocomplete_fields = ["user"]


# МИГРАЦИЯ NFT → SOLANA ASSETS
# Админка для Solana платежей и пользовательских ассетов
@admin.register(SolanaPayment)
class SolanaPaymentAdmin(admin.ModelAdmin):
    list_display = (
        "user",
        "asset_name",
        "asic_price",
        "network",
        "signature_short",
        "created_at",
    )
    list_filter = ("network", "created_at", "asic_name")
    search_fields = ("user__user_id", "user__username", "signature", "asic_name")
    readonly_fields = ("signature", "created_at")
    autocomplete_fields = ["user"]
    
    def asset_name(self, obj):
        return obj.asic_name if obj.asic_name else "-"
    asset_name.short_description = "Asset Name"
    asset_name.admin_order_field = "asic_name"
    
    def signature_short(self, obj):
        return f"{obj.signature[:16]}..." if obj.signature else "-"
    signature_short.short_description = "Signature"


@admin.register(WalletTopupExchangeRate)
class WalletTopupExchangeRateAdmin(admin.ModelAdmin):
    list_display = ("token_type", "rate", "min_amount", "max_amount", "is_active", "updated_at")
    list_filter = ("token_type", "is_active")
    search_fields = ("token_type",)
    readonly_fields = ("created_at", "updated_at")


@admin.register(WalletTopup)
class WalletTopupAdmin(admin.ModelAdmin):
    list_display = (
        "user",
        "token_type",
        "amount",
        "payment_method",
        "signature_short",
        "network",
        "created_at",
    )
    list_filter = ("token_type", "payment_method", "network", "created_at")
    search_fields = ("user__user_id", "user__username", "signature", "mint_address")
    readonly_fields = ("signature", "created_at")
    autocomplete_fields = ["user"]
    
    def signature_short(self, obj):
        return f"{obj.signature[:16]}..." if obj.signature else "-"
    signature_short.short_description = "Signature"


@admin.register(SolanaNetworkSettings)
class SolanaNetworkSettingsAdmin(admin.ModelAdmin):
    """Админ-панель для настройки сети Solana"""
    list_display = ("devnet_status", "mainnet_status", "updated_at", "created_at")
    readonly_fields = ("created_at", "updated_at")
    
    fieldsets = (
        ("Network Configuration", {
            "fields": ("devnet_enabled", "mainnet_enabled"),
            "description": "Enable/disable transaction processing for each Solana network. You can enable both networks simultaneously."
        }),
        ("Timestamps", {
            "fields": ("created_at", "updated_at"),
            "classes": ("collapse",)
        }),
    )
    
    def devnet_status(self, obj):
        return "✓ Enabled" if obj.devnet_enabled else "✗ Disabled"
    devnet_status.short_description = "Devnet"
    
    def mainnet_status(self, obj):
        return "✓ Enabled" if obj.mainnet_enabled else "✗ Disabled"
    mainnet_status.short_description = "Mainnet"
    
    def has_add_permission(self, request):
        # Разрешаем создание только если записи еще нет
        return not SolanaNetworkSettings.objects.exists()
    
    def has_delete_permission(self, request, obj=None):
        # Не разрешаем удаление, так как это singleton
        return False


@admin.register(UserAsset)
class UserAssetAdmin(admin.ModelAdmin):
    list_display = (
        "user",
        "asset_name",
        "asset_hash_short",
        "purchase_time",
        "status",
        "payment_link",
        "premium_station_params",
    )
    list_filter = ("status", "asset_name", "purchase_time")
    search_fields = ("user__user_id", "user__username", "asset_hash", "asset_name")
    readonly_fields = ("asset_hash", "purchase_time")
    autocomplete_fields = ["user", "payment"]
    actions = ['recalculate_user_stats']
    
    # Поля для редактирования параметров премиум станций
    premium_station_names = [
        'Hydroelectric Power Plant',
        'Orbital Power Plant',
        'Singularity Reactor',
        'Proton Star',
        'Dark Matter'
    ]
    
    def get_fieldsets(self, request, obj=None):
        fieldsets = [
            ('Основная информация', {
                'fields': ('user', 'asset_name', 'asset_hash', 'status', 'purchase_time', 'payment')
            }),
        ]
        
        # Если это премиальная станция, добавляем секцию с кастомными полями
        # Поля storage_param и generation_param определены в форме через get_form()
        if obj and obj.asset_name in self.premium_station_names:
            fieldsets.insert(1, ('Параметры премиальной станции', {
                'fields': ('storage_param', 'generation_param'),
                'description': 'Измените параметры storage и generation для этой премиальной станции. Если станция активна, параметры обновятся автоматически.'
            }))
            fieldsets.append(('Метаданные (только для просмотра)', {
                'fields': ('metadata',),
                'classes': ('collapse',)
            }))
        else:
            fieldsets.append(('Метаданные', {
                'fields': ('metadata',),
                'classes': ('collapse',)
            }))
        
        return fieldsets
    
    def get_form(self, request, obj=None, **kwargs):
        # Если это премиум станция, используем кастомную форму
        if obj and obj.asset_name in self.premium_station_names:
            from .models import premium_stations_data
            from django.forms import ModelForm
            
            metadata = obj.metadata or {}
            station_config = premium_stations_data.get(obj.asset_name, {})
            
            # Используем значения из metadata, если есть, иначе дефолтные из конфига
            default_storage = metadata.get('storage') if metadata.get('storage') is not None else station_config.get('storage', 0)
            default_generation = metadata.get('generation') if metadata.get('generation') is not None else station_config.get('generation', 0)
            
            # Создаем кастомный класс формы
            # Не включаем readonly поля (asset_hash, purchase_time) в fields
            class PremiumStationForm(ModelForm):
                storage_param = forms.DecimalField(
                    label='Storage',
                    initial=default_storage,
                    max_digits=20,
                    decimal_places=2,
                    required=False,
                    help_text='Максимальный объем хранилища (kW). Если пусто, используется дефолтное значение.'
                )
                
                generation_param = forms.DecimalField(
                    label='Generation',
                    initial=default_generation,
                    max_digits=20,
                    decimal_places=2,
                    required=False,
                    help_text='Скорость генерации (kW/h). Если пусто, используется дефолтное значение.'
                )
                
                class Meta:
                    model = self.model
                    # Включаем только редактируемые поля (исключаем readonly: asset_hash, purchase_time)
                    fields = ['user', 'asset_name', 'status', 'payment', 'metadata']
                    widgets = {}
            
            # Возвращаем кастомную форму
            return PremiumStationForm
        
        # Для обычных ассетов используем стандартную форму
        return super().get_form(request, obj, **kwargs)
    
    def get_readonly_fields(self, request, obj=None):
        """Делаем metadata readonly для премиум станций, чтобы не редактировать напрямую"""
        readonly = list(super().get_readonly_fields(request, obj))
        if obj and obj.asset_name in self.premium_station_names:
            readonly.append('metadata')
        return readonly
    
    def save_model(self, request, obj, form, change):
        # Сохраняем изменения в metadata для премиум станций
        if obj.asset_name in self.premium_station_names:
            from .models import premium_stations_data
            
            metadata = obj.metadata or {}
            station_config = premium_stations_data.get(obj.asset_name, {})
            
            # Получаем значения из кастомных полей, если указаны
            # Если не указаны, используем дефолтные из конфига
            if 'storage_param' in form.cleaned_data:
                storage_value = form.cleaned_data['storage_param']
                if storage_value is not None:
                    metadata['storage'] = float(storage_value)
                elif 'storage' not in metadata:
                    # Если поле пустое и в metadata нет значения, используем дефолт
                    metadata['storage'] = station_config.get('storage', 0)
            
            if 'generation_param' in form.cleaned_data:
                generation_value = form.cleaned_data['generation_param']
                if generation_value is not None:
                    metadata['generation'] = float(generation_value)
                elif 'generation' not in metadata:
                    # Если поле пустое и в metadata нет значения, используем дефолт
                    metadata['generation'] = station_config.get('generation', 0)
            
            # Убеждаемся, что остальные поля metadata заполнены
            if 'station_type' not in metadata:
                metadata['station_type'] = obj.asset_name
            if 'engineers' not in metadata:
                metadata['engineers'] = station_config.get('engineers', 0)
            if 'station_type_mapping' not in metadata:
                metadata['station_type_mapping'] = station_config.get('station_type_mapping', '')
            
            obj.metadata = metadata
            
            # Если станция активна, обновляем параметры в UserProfile
            if obj.user.premium_station_type == obj.asset_name:
                from django.db import transaction
                with transaction.atomic():
                    from .models import UserProfile
                    # Используем значения из metadata или дефолтные
                    storage_limit = metadata.get('storage') or station_config.get('storage', obj.user.storage_limit)
                    generation_rate = metadata.get('generation') or station_config.get('generation', obj.user.generation_rate)
                    
                    UserProfile.objects.filter(id=obj.user.id).update(
                        storage_limit=storage_limit,
                        generation_rate=generation_rate,
                    )
        
        super().save_model(request, obj, form, change)
    
    def premium_station_params(self, obj):
        """Отображает параметры премиум станции в списке"""
        if obj.asset_name in self.premium_station_names:
            metadata = obj.metadata or {}
            storage = metadata.get('storage', '-')
            generation = metadata.get('generation', '-')
            return f"Storage: {storage}, Generation: {generation}"
        return "-"
    premium_station_params.short_description = "Premium Station Params"
    
    def asset_hash_short(self, obj):
        return f"{obj.asset_hash[:16]}..." if obj.asset_hash else "-"
    asset_hash_short.short_description = "Asset Hash"
    
    def payment_link(self, obj):
        if obj.payment:
            return f"Payment #{obj.payment.id}"
        return "-"
    payment_link.short_description = "Related Payment"
    
    def recalculate_user_stats(self, request, queryset):
        """Пересчитать характеристики пользователей для выбранных ассетов"""
        from core.models import NFTDatabase, UserAsset
        users_updated = set()
        
        for asset in queryset:
            user = asset.user
            if user.user_id in users_updated:
                continue
            
            # Пересчитываем от всех активных ассетов
            all_assets = UserAsset.objects.filter(user=user, status='success')
            total_mining_speed = 0
            total_farm_consumption = 0
            total_mining_farm_speed = 0
            
            for a in all_assets:
                asset_nft = NFTDatabase.objects.filter(nft=a.asset_hash).first()
                if asset_nft:
                    total_mining_speed += asset_nft.mining_speed_tbtc
                    total_farm_consumption += asset_nft.consumption_kw
                    total_mining_farm_speed += asset_nft.hashrate / 1000
            
            # Также пересчитываем nft_string
            nft_hashes = [a.asset_hash for a in all_assets]
            user.nft_string = ";".join(nft_hashes) if nft_hashes else ""
            
            user.total_mining_speed = total_mining_speed
            user.total_farm_consumption = total_farm_consumption
            user.mining_farm_speed = total_mining_farm_speed
            user.save(update_fields=['nft_string', 'total_mining_speed', 'total_farm_consumption', 'mining_farm_speed'])
            users_updated.add(user.user_id)
        
        self.message_user(request, f"Пересчитаны характеристики для {len(users_updated)} пользователей")
    recalculate_user_stats.short_description = "Пересчитать характеристики пользователей"


@admin.register(EmailSubscription)
class EmailSubscriptionAdmin(admin.ModelAdmin):
    list_display = ("email", "created_at")
    list_filter = ("created_at",)
    search_fields = ("email",)
    readonly_fields = ("created_at",)
    ordering = ("-created_at",)
    date_hierarchy = "created_at"
    
    def has_add_permission(self, request):
        # Разрешаем добавление через API
        return True
    
    def has_delete_permission(self, request, obj=None):
        return True


# Старые функции assets_add_view, assets_delete_view и _render_add_form удалены
# Логика перенесена в ModelAdmin классы (AssetsAddProxyAdmin и AssetsDeleteProxyAdmin)

# Кастомные URL больше не нужны, так как логика перенесена в ModelAdmin
# Доступ к страницам теперь через стандартные URL Django Admin:
# /admin/core/assetsaddproxy/ - для добавления
# /admin/core/assetsdeleteproxy/ - для удаления


# Создаем фиктивные модели для отображения в меню админки
from django.contrib.admin import ModelAdmin
from django.db import models

class AssetsAddProxy(models.Model):
    """Фиктивная модель для отображения страницы добавления ассетов в меню"""
    class Meta:
        verbose_name = "Assets Add"
        verbose_name_plural = "Assets Add"
        app_label = 'core'
        managed = False  # Не создавать таблицу в БД

class AssetsDeleteProxy(models.Model):
    """Фиктивная модель для отображения страницы удаления ассетов в меню"""
    class Meta:
        verbose_name = "Assets Delete"
        verbose_name_plural = "Assets Delete"
        app_label = 'core'
        managed = False  # Не создавать таблицу в БД

@admin.register(UserStation)
class UserStationAdmin(admin.ModelAdmin):
    list_display = (
        'id',
        'user',
        'station_type',
        'source',
        'status',
        'created_at',
        'building_until',
        'is_active_display',
    )
    list_filter = (
        'station_type',
        'source',
        'status',
        'created_at',
    )
    search_fields = (
        'user__user_id',
        'user__username',
        'station_type',
        'station_hash',
    )
    readonly_fields = (
        'station_hash',
        'created_at',
        'crafted_from_stations',
    )
    autocomplete_fields = ['user', 'purchased_from_user']
    
    def save_model(self, request, obj, form, change):
        """Переопределяем save для генерации хеша при создании"""
        from core.models import generate_station_hash
        
        # Если это новое создание и хеш не установлен - генерируем его
        if not change and not obj.station_hash:
            obj.station_hash = generate_station_hash(
                obj.user.user_id if obj.user else 0,
                obj.station_type,
                obj.source or 'admin'
            )
        
        # Если создается через админку и нет building_until - устанавливаем статус 'ready'
        if not change and not obj.building_until and obj.status == 'building':
            obj.status = 'ready'
        
        super().save_model(request, obj, form, change)
    
    fieldsets = (
        ('Основная информация', {
            'fields': ('user', 'station_type', 'station_hash', 'status')
        }),
        ('Уровни станции', {
            'fields': ('storage_level', 'generation_level', 'engineer_level')
        }),
        ('Источник и история', {
            'fields': (
                'source',
                'upgraded_from_station_type',
                'crafted_from_stations',
                'purchased_from_user',
                'purchase_price_sol',
            )
        }),
        ('Стройка', {
            'fields': ('building_until',)
        }),
        ('Метаданные', {
            'fields': ('metadata',),
            'classes': ('collapse',)
        }),
        ('Системная информация', {
            'fields': ('created_at',),
            'classes': ('collapse',)
        }),
    )
    
    def is_active_display(self, obj):
        """Показывает, активна ли станция"""
        return obj.status == 'active'
    is_active_display.boolean = True
    is_active_display.short_description = 'Active'
    
    actions = ['mark_as_ready', 'mark_as_inactive']
    
    def mark_as_ready(self, request, queryset):
        """Помечает станции как готовые к активации"""
        from django.utils import timezone
        updated = queryset.update(status='ready', building_until=None)
        self.message_user(request, f'{updated} станций помечено как готовые.')
    mark_as_ready.short_description = 'Пометить как готовые'
    
    def mark_as_inactive(self, request, queryset):
        """Помечает станции как неактивные"""
        updated = queryset.update(status='inactive')
        self.message_user(request, f'{updated} станций помечено как неактивные.')
    mark_as_inactive.short_description = 'Пометить как неактивные'


@admin.register(AssetsAddProxy)
class AssetsAddProxyAdmin(ModelAdmin):
    """Админка для страницы добавления ассетов"""
    form = AddAssetForm
    change_form_template = 'admin/assets_add.html'
    
    def get_fieldsets(self, request, obj=None):
        """Определяем fieldsets для стандартного шаблона Django"""
        # Возвращаем fieldsets на основе полей формы, а не модели
        # Django будет проверять поля формы, а не модели
        return (
            ('User', {
                'fields': ('user',)
            }),
            ('Asset Information', {
                'fields': ('asset_type', 'asset_name')
            }),
            ('Boost Information (only for Boost type)', {
                'fields': ('boost_type', 'boost_class'),
                'classes': ('collapse',),
            }),
        )
    
    def get_form(self, request, obj=None, **kwargs):
        """Переопределяем get_form для правильной работы с формой на основе другой модели"""
        # Получаем форму напрямую из класса
        form_class = self.form
        
        # Сохраняем admin_site и request для использования в форме
        admin_site = self.admin_site
        
        # Создаем форму с правильной настройкой autocomplete
        class DynamicAddAssetForm(form_class):
            def __init__(self, *args, **kwargs):
                super().__init__(*args, **kwargs)
                # Настраиваем autocomplete для поля user через UserAssetAdmin
                if 'user' in self.fields:
                    from core.models import UserAsset
                    user_asset_admin = UserAssetAdmin(UserAsset, admin_site)
                    user_field = UserAsset._meta.get_field('user')
                    self.fields['user'] = user_asset_admin.formfield_for_foreignkey(
                        user_field, request, using=None
                    )
                    # Настраиваем отображение
                    self.fields['user'].label_from_instance = lambda obj: f"User ID: {obj.user_id} ({obj.username})"
        
        return DynamicAddAssetForm
    
    def _get_form_for_get_fields(self, request, obj):
        """Переопределяем чтобы Django использовал форму для проверки полей"""
        # Возвращаем форму, чтобы Django проверял поля формы, а не модели
        return self.get_form(request, obj)
    
    def has_add_permission(self, request):
        return True  # Разрешаем добавление через форму
    
    def has_change_permission(self, request, obj=None):
        return False
    
    def has_delete_permission(self, request, obj=None):
        return False
    
    def has_view_permission(self, request, obj=None):
        return False
    
    def changelist_view(self, request, extra_context=None):
        """Используем стандартный add_view Django"""
        return self.add_view(request)
    
    def add_view(self, request, form_url='', extra_context=None):
        """Кастомный add_view с обработкой формы, используя стандартный рендеринг Django"""
        from core.models import UserProfile, SolanaPayment, UserAsset, NFTDatabase, BoostAsset, asics_data, premium_stations_data, boosts_data
        from core.models import UserActionLog
        from django.utils import timezone
        from django.contrib import messages
        from django.http import HttpResponseRedirect
        from django.urls import reverse
        import hashlib
        import base58
        import time
        from decimal import Decimal
        from django.db import transaction
        
        # Для POST запроса обрабатываем данные
        if request.method == 'POST':
            form_class = self.get_form(request)
            form = form_class(request.POST, request.FILES if hasattr(request, 'FILES') else None)
            if form.is_valid() and not form.errors:
                # Переопределяем save() чтобы стандартный метод Django не пытался сохранять
                original_save = form.save
                def custom_save(commit=True):
                    # Не сохраняем, так как логика сохранения в этом методе
                    return None
                form.save = custom_save
                # Используем form.cleaned_data, но НЕ form.save()
                user_profile = form.cleaned_data['user']
                asset_type = form.cleaned_data['asset_type']
                asset_name = form.cleaned_data['asset_name']
                boost_type = form.cleaned_data.get('boost_type')
                boost_class = form.cleaned_data.get('boost_class')
                
                try:
                    # Генерируем фейковый signature для админки
                    signature = f"admin_add_{user_profile.user_id}_{int(time.time())}_{hashlib.md5(f'{user_profile.user_id}_{asset_name}'.encode()).hexdigest()[:8]}"
                    
                    with transaction.atomic():
                        if asset_type == 'asic':
                            # Проверяем существование ASIC
                            asic_info = None
                            for name, info in asics_data.items():
                                if name.lower() == asset_name.lower():
                                    asic_info = info
                                    break
                            
                            if not asic_info:
                                messages.error(request, f"ASIC '{asset_name}' не найден в базе данных!")
                                # Используем стандартный рендеринг Django при ошибке
                                return super().add_view(request, form_url, extra_context)
                            
                            # Создаем SolanaPayment
                            payment = SolanaPayment.objects.create(
                                user=user_profile,
                                signature=signature,
                                asic_name=asset_name,
                                asic_index=None,
                                asic_price=Decimal('0.0'),  # Для админки цена 0
                                asic_data={
                                    "hash_rate": asic_info.get("hash_rate", 0),
                                    "consumption": asic_info.get("consumption_kw", 0),
                                    "speed": asic_info.get("mining_speed_tbtc", 0),
                                    "rarity": asic_info.get("rarity", "Common")
                                },
                                network='admin',
                            )
                            
                            # Генерируем asset_hash
                            asset_hash = base58.b58encode(
                                hashlib.sha256(f"{user_profile.user_id}_{signature}_{time.time()}".encode()).digest()
                            ).decode()
                            
                            # Создаем UserAsset
                            mining_speed_value = asic_info.get("mining_speed_tbtc", 0)
                            consumption = asic_info.get("consumption_kw", 0)
                            hashrate_value = asic_info.get("hash_rate", 0)
                            
                            safe_metadata = {
                                "mining_speed_tbtc": mining_speed_value,
                                "consumption_kw": consumption,
                                "hash_rate": hashrate_value,
                                "rarity": asic_info.get("rarity", "Common"),
                            }
                            
                            user_asset = UserAsset.objects.create(
                                user=user_profile,
                                asset_hash=asset_hash,
                                asset_name=asset_name,
                                status='success',
                                payment=payment,
                                metadata=safe_metadata,
                            )
                            
                            # Создаем NFTDatabase
                            NFTDatabase.objects.get_or_create(
                                nft=asset_hash,
                                defaults={
                                    'wallet': user_profile.ton_wallet if hasattr(user_profile, 'ton_wallet') and user_profile.ton_wallet else "",
                                    'hashrate': hashrate_value,
                                    'collection': 'solana_asic',
                                    'name': asset_name,
                                    'mining_speed_tbtc': mining_speed_value,
                                    'consumption_kw': consumption,
                                }
                            )
                            
                            # Обновляем nft_string
                            if user_profile.nft_string:
                                user_profile.nft_string += ";" + asset_hash
                            else:
                                user_profile.nft_string = asset_hash
                            
                            # Обновляем характеристики пользователя
                            mining_farm_speed_value = hashrate_value / 1000
                            user_profile.total_mining_speed += mining_speed_value
                            user_profile.total_farm_consumption += consumption
                            user_profile.mining_farm_speed += mining_farm_speed_value
                            user_profile.save(update_fields=['nft_string', 'total_mining_speed', 'total_farm_consumption', 'mining_farm_speed'])
                            
                            # Логируем действие
                            UserActionLog.objects.create(
                                user=user_profile,
                                action="Admin added ASIC",
                                details=f"Admin added ASIC {asset_name} to user {user_profile.user_id}",
                            )
                            
                            messages.success(request, f"ASIC '{asset_name}' успешно добавлен пользователю {user_profile.user_id}!")
                            
                        elif asset_type == 'station':
                            # Проверяем существование станции
                            station_config = premium_stations_data.get(asset_name)
                            if not station_config:
                                messages.error(request, f"Станция '{asset_name}' не найдена в базе данных!")
                                # Используем стандартный рендеринг Django при ошибке
                                return super().add_view(request, form_url, extra_context)
                            
                            # Создаем SolanaPayment
                            payment = SolanaPayment.objects.create(
                                user=user_profile,
                                signature=signature,
                                asic_name=asset_name,
                                asic_index=None,
                                asic_price=station_config['price_sol'],
                                asic_data={"station_type": asset_name, "station_price": str(station_config['price_sol'])},
                                station_type=asset_name,
                                station_price=station_config['price_sol'],
                                network='admin',
                            )
                            
                            # Генерируем asset_hash
                            asset_hash = base58.b58encode(
                                hashlib.sha256(f"{user_profile.user_id}_{signature}_{time.time()}".encode()).digest()
                            ).decode()
                            
                            # Создаем UserAsset
                            user_asset = UserAsset.objects.create(
                                user=user_profile,
                                asset_hash=asset_hash,
                                asset_name=asset_name,
                                status='success',
                                payment=payment,
                                metadata={
                                    "station_type": asset_name,
                                    "storage": station_config["storage"],
                                    "generation": station_config["generation"],
                                    "engineers": station_config["engineers"],
                                    "station_type_mapping": station_config["station_type_mapping"],
                                },
                            )
                            
                            # Устанавливаем флаги владения (но НЕ активируем станцию)
                            station_flags = {
                                'Hydroelectric Power Plant': {'has_hydroelectric_power_plant_station': True},
                                'Orbital Power Plant': {'has_orbital_power_plant_station': True},
                                'Singularity Reactor': {'has_singularity_reactor_station': True},
                                'Proton Star': {'has_proton_star_station': True},
                                'Dark Matter': {'has_dark_matter_station': True},
                            }
                            
                            update_data = station_flags.get(asset_name, {})
                            if update_data:
                                UserProfile.objects.filter(id=user_profile.id).update(**update_data)
                            
                            # Логируем действие
                            UserActionLog.objects.create(
                                user=user_profile,
                                action="Admin added Premium Station",
                                details=f"Admin added Premium Station {asset_name} to user {user_profile.user_id}",
                            )
                            
                            messages.success(request, f"Премиальная станция '{asset_name}' успешно добавлена пользователю {user_profile.user_id}!")
                            
                        elif asset_type == 'boost':
                            # Проверяем параметры буста
                            if not boost_type or not boost_class:
                                messages.error(request, "Для буста необходимо указать Boost Type и Boost Class!")
                                # Используем стандартный рендеринг Django при ошибке
                                return super().add_view(request, form_url, extra_context)
                            
                            # Проверяем существование буста
                            boost_key = (boost_type, boost_class)
                            if boost_key not in boosts_data:
                                messages.error(request, f"Буст '{boost_type}' класса {boost_class} не найден в базе данных!")
                                # Используем стандартный рендеринг Django при ошибке
                                return super().add_view(request, form_url, extra_context)
                            
                            boost_price = boosts_data[boost_key]
                            
                            # Создаем SolanaPayment
                            payment = SolanaPayment.objects.create(
                                user=user_profile,
                                signature=signature,
                                asic_name=f"{boost_type}_class_{boost_class}",
                                asic_index=None,
                                asic_price=boost_price,
                                asic_data={"boost_type": boost_type, "boost_class": boost_class},
                                network='admin',
                            )
                            
                            # Генерируем asset_hash
                            asset_hash = base58.b58encode(
                                hashlib.sha256(f"{user_profile.user_id}_{signature}_{boost_type}_{boost_class}_{time.time()}".encode()).digest()
                            ).decode()
                            
                            # Создаем BoostAsset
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
                            
                            # Устанавливаем expires в 2100 год для вечных бустов
                            from datetime import datetime, timezone as dt_timezone
                            infinite_date = datetime(2100, 1, 1, 0, 0, 0, tzinfo=dt_timezone.utc)
                            update_fields = []
                            
                            if boost_type == 'jarvis':
                                user_profile.jarvis_expires = infinite_date
                                update_fields.append('jarvis_expires')
                            elif boost_type == 'asic_manager':
                                user_profile.manager_expires = infinite_date
                                update_fields.append('manager_expires')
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
                            
                            # Создаем UserAsset для совместимости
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
                            
                            # Логируем действие
                            UserActionLog.objects.create(
                                user=user_profile,
                                action="Admin added Boost",
                                details=f"Admin added Boost {boost_type} class {boost_class} to user {user_profile.user_id}",
                            )
                            
                            messages.success(request, f"Буст '{boost_type}' класса {boost_class} успешно добавлен пользователю {user_profile.user_id}!")
                    
                    # Перенаправляем на страницу добавления с успешным сообщением
                    return HttpResponseRedirect(reverse('admin:core_assetsaddproxy_changelist'))
                    
                except Exception as e:
                    messages.error(request, f"Ошибка при добавлении ассета: {str(e)}")
        
        # Для GET запроса и при ошибках используем стандартный метод Django для правильного отображения autocomplete
        # Стандартный метод автоматически использует правильный шаблон из пакета Django
        return super().add_view(request, form_url, extra_context)

@admin.register(AssetsDeleteProxy)
class AssetsDeleteProxyAdmin(ModelAdmin):
    """Админка для страницы удаления ассетов"""
    form = DeleteAssetForm
    
    def get_form(self, request, obj=None, **kwargs):
        """Переопределяем get_form для правильной работы с формой на основе другой модели"""
        # Получаем форму напрямую из класса
        form_class = self.form
        
        # Сохраняем admin_site и request для использования в форме
        admin_site = self.admin_site
        
        # Создаем форму с правильной настройкой autocomplete
        class DynamicDeleteAssetForm(form_class):
            def __init__(self, *args, **kwargs):
                super().__init__(*args, **kwargs)
                # Настраиваем autocomplete для поля user через UserAssetAdmin
                if 'user' in self.fields:
                    from core.models import UserAsset
                    user_asset_admin = UserAssetAdmin(UserAsset, admin_site)
                    user_field = UserAsset._meta.get_field('user')
                    self.fields['user'] = user_asset_admin.formfield_for_foreignkey(
                        user_field, request, using=None
                    )
                    # Настраиваем отображение
                    self.fields['user'].label_from_instance = lambda obj: f"User ID: {obj.user_id} ({obj.username})"
        
        return DynamicDeleteAssetForm
    
    def _get_form_for_get_fields(self, request, obj):
        """Переопределяем чтобы Django использовал форму для проверки полей"""
        # Возвращаем форму, чтобы Django проверял поля формы, а не модели
        return self.get_form(request, obj)
    
    def has_add_permission(self, request):
        return False
    
    def has_change_permission(self, request, obj=None):
        return False
    
    def has_delete_permission(self, request, obj=None):
        return False
    
    def changelist_view(self, request, extra_context=None):
        """Обрабатываем поиск и удаление ассетов"""
        from core.models import UserProfile, UserAsset, BoostAsset, NFTDatabase, SolanaPayment, UserActionLog
        from django.contrib import messages
        from django.template.response import TemplateResponse
        
        user_assets = []
        boost_assets = []
        selected_user = None
        
        # Обработка поиска (GET запрос)
        form_class = self.get_form(request)
        if request.method == 'GET' and 'user' in request.GET:
            form = form_class(request.GET)
            if form.is_valid():
                # form.cleaned_data['user'] возвращает объект UserProfile
                selected_user = form.cleaned_data['user']
                if selected_user:
                    user_assets = UserAsset.objects.filter(user=selected_user, status='success').order_by('-purchase_time')
                    boost_assets = BoostAsset.objects.filter(user=selected_user, status='success').order_by('-purchase_time')
        else:
            form = form_class()
        
        # Обработка удаления
        if request.method == 'POST' and 'delete_asset' in request.POST:
            asset_hash = request.POST.get('delete_asset')
            asset_type = request.POST.get('asset_type')
            
            try:
                if asset_type == 'user_asset':
                    asset = UserAsset.objects.get(asset_hash=asset_hash)
                    user = asset.user
                    asset_name = asset.asset_name
                    payment_id = asset.payment.id if asset.payment else None
                    
                    # Проверяем, является ли это премиальной станцией и активна ли она
                    is_premium_station = asset.asset_name in ['Hydroelectric Power Plant', 'Orbital Power Plant', 
                                                               'Singularity Reactor', 'Proton Star', 'Dark Matter']
                    is_active_station = user.premium_station_type == asset.asset_name
                    
                    # Удаляем ассет (метод delete() автоматически пересчитает характеристики)
                    asset.delete()
                    
                    # Если это была активная премиальная станция, сбрасываем флаги
                    if is_premium_station and is_active_station:
                        UserProfile.objects.filter(id=user.id).update(
                            premium_station_type="",
                            premium_station_asset=None,
                        )
                    
                    # Удаляем связанный платеж (если есть)
                    if payment_id:
                        SolanaPayment.objects.filter(id=payment_id).delete()
                    
                    # Удаляем NFTDatabase
                    NFTDatabase.objects.filter(nft=asset_hash).delete()
                    
                    # Логируем действие
                    UserActionLog.objects.create(
                        user=user,
                        action="Admin deleted UserAsset",
                        details=f"Admin deleted UserAsset {asset_name} ({asset_hash[:16]}...) from user {user.user_id}",
                    )
                    
                    messages.success(request, f"Ассет '{asset_name}' успешно удален!")
                    
                elif asset_type == 'boost_asset':
                    asset = BoostAsset.objects.get(asset_hash=asset_hash)
                    user = asset.user
                    boost_type = asset.boost_type
                    payment_id = asset.payment.id if asset.payment else None
                    
                    # Удаляем ассет
                    asset.delete()
                    
                    # Удаляем связанный UserAsset (если есть)
                    UserAsset.objects.filter(asset_hash=asset_hash).delete()
                    
                    # Удаляем связанный платеж (если есть)
                    if payment_id:
                        SolanaPayment.objects.filter(id=payment_id).delete()
                    
                    # Сбрасываем expires поле для буста
                    update_fields = []
                    if boost_type == 'jarvis':
                        user.jarvis_expires = None
                        update_fields.append('jarvis_expires')
                    elif boost_type == 'asic_manager':
                        user.manager_expires = None
                        update_fields.append('manager_expires')
                    elif boost_type == 'magnit':
                        user.magnit_expires = None
                        update_fields.append('magnit_expires')
                    elif boost_type == 'cryo':
                        user.cryo_expires = None
                        update_fields.append('cryo_expires')
                    elif boost_type == 'electrics':
                        user.electrics_expires = None
                        update_fields.append('electrics_expires')
                    
                    if update_fields:
                        user.save(update_fields=update_fields)
                    
                    # Логируем действие
                    UserActionLog.objects.create(
                        user=user,
                        action="Admin deleted BoostAsset",
                        details=f"Admin deleted BoostAsset {boost_type} class {asset.boost_class} ({asset_hash[:16]}...) from user {user.user_id}",
                    )
                    
                    messages.success(request, f"Буст '{boost_type}' класса {asset.boost_class} успешно удален!")
                
                # Перезагружаем данные пользователя после удаления
                user_id = request.POST.get('user_id')
                if user_id:
                    try:
                        selected_user = UserProfile.objects.get(user_id=user_id)
                        user_assets = UserAsset.objects.filter(user=selected_user, status='success').order_by('-purchase_time')
                        boost_assets = BoostAsset.objects.filter(user=selected_user, status='success').order_by('-purchase_time')
                    except UserProfile.DoesNotExist:
                        pass
                    
            except Exception as e:
                messages.error(request, f"Ошибка при удалении ассета: {str(e)}")
        
        # Собираем media для формы (нужно для autocomplete)
        media = self.media + form.media
        
        context = {
            **self.admin_site.each_context(request),
            'form': form,
            'user_assets': user_assets,
            'boost_assets': boost_assets,
            'selected_user': selected_user,
            'title': 'Delete Asset',
            'opts': self.model._meta,
            'has_view_permission': False,
            'has_change_permission': False,
            'has_delete_permission': False,
            'media': media,
        }
        return TemplateResponse(request, 'admin/assets_delete.html', context)


@admin.register(StationUpgradeCode)
class StationUpgradeCodeAdmin(admin.ModelAdmin):
    list_display = ('code', 'station_type', 'status', 'created_at', 'expires_at', 'used_by', 'used_at')
    list_filter = ('station_type', 'status', 'created_at', 'expires_at')
    search_fields = ('code', 'station_type', 'used_by__username', 'used_by__user_id')
    readonly_fields = ('created_at', 'used_at')
    date_hierarchy = 'created_at'
    autocomplete_fields = ['used_by']
    change_list_template = 'admin/core/stationupgradecode/change_list.html'
    
    fieldsets = (
        ('Basic Information', {
            'fields': ('code', 'station_type', 'status', 'created_at', 'expires_at')
        }),
        ('Usage', {
            'fields': ('used_by', 'used_at')
        }),
    )
    
    actions = ['mark_as_active', 'mark_as_expired', 'export_to_csv']
    
    def mark_as_active(self, request, queryset):
        queryset.update(status='active')
    mark_as_active.short_description = "Mark as active"
    
    def mark_as_expired(self, request, queryset):
        queryset.update(status='expired')
    mark_as_expired.short_description = "Mark as expired"
    
    def export_to_csv(self, request, queryset):
        """Export selected codes to CSV"""
        import csv
        from django.http import HttpResponse
        from django.utils import timezone
        
        response = HttpResponse(content_type='text/csv; charset=utf-8')
        response['Content-Disposition'] = 'attachment; filename="station_upgrade_codes_{}.csv"'.format(
            timezone.now().strftime('%Y%m%d_%H%M%S')
        )
        
        # Добавляем BOM для корректного отображения кириллицы в Excel
        response.write('\ufeff')
        
        writer = csv.writer(response)
        
        # Headers
        writer.writerow([
            'Code',
            'Station Type',
            'Status',
            'Created At',
            'Expires At',
            'Used By (User ID)',
            'Used By (Username)',
            'Used At'
        ])
        
        # Data
        for code in queryset:
            writer.writerow([
                code.code,
                code.station_type,
                code.get_status_display(),
                code.created_at.strftime('%Y-%m-%d %H:%M:%S') if code.created_at else '',
                code.expires_at.strftime('%Y-%m-%d %H:%M:%S') if code.expires_at else '',
                code.used_by.user_id if code.used_by else '',
                code.used_by.username if code.used_by else '',
                code.used_at.strftime('%Y-%m-%d %H:%M:%S') if code.used_at else '',
            ])
        
        return response
    export_to_csv.short_description = "Export selected codes to CSV"
    
    def get_urls(self):
        from django.urls import path
        urls = super().get_urls()
        custom_urls = [
            path(
                'generate-codes/',
                self.admin_site.admin_view(self.generate_codes_view),
                name='core_stationupgradecode_generate_codes',
            ),
        ]
        return custom_urls + urls
    
    def generate_codes_view(self, request):
        from django import forms
        from django.shortcuts import redirect, render
        from django.contrib import messages
        from datetime import timedelta
        import secrets
        
        class GenerateUpgradeCodesForm(forms.Form):
            count = forms.IntegerField(
                label="Number of codes",
                min_value=1,
                max_value=1000,
                initial=10
            )
            validity_days = forms.IntegerField(
                label="Validity period (days)",
                min_value=1,
                max_value=3650,  # Максимум 10 лет
                initial=14,
                help_text="Codes will be valid for the specified number of days from the current date"
            )
            station_type = forms.ChoiceField(
                label="Station type",
                choices=StationUpgradeCode.StationType.choices,
                required=True,
            )
        
        if request.method == 'POST':
            form = GenerateUpgradeCodesForm(request.POST)
            if form.is_valid():
                count = form.cleaned_data['count']
                validity_days = form.cleaned_data['validity_days']
                station_type = form.cleaned_data['station_type']
                
                # Вычисляем дату окончания действия
                expires_at = timezone.now() + timedelta(days=validity_days)
                
                prefix = None
                for k, v in STATION_PREFIX_MAP.items():
                    if v == station_type:
                        prefix = k
                        break
                if not prefix:
                    self.message_user(request, 'Invalid station type selected', messages.ERROR)
                    return redirect('admin:core_stationupgradecode_generate_codes')

                codes = []
                for _ in range(count):
                    # Генерация случайного кода (8-10 символов: <prefix> + 6 цифр)
                    # Примеры: 1s124214 (8 символов), 10s124214 (10 символов для Galactic core)
                    code = f"{prefix}{''.join(secrets.choice('0123456789') for _ in range(6))}"
                    # Проверка уникальности
                    while StationUpgradeCode.objects.filter(code=code).exists():
                        code = f"{prefix}{''.join(secrets.choice('0123456789') for _ in range(6))}"
                    
                    codes.append(StationUpgradeCode(
                        code=code,
                        station_type=station_type,
                        expires_at=expires_at,
                        status='active'
                    ))
                
                StationUpgradeCode.objects.bulk_create(codes)
                self.message_user(
                    request,
                    f'Successfully created {count} codes. Valid for {validity_days} days (until {expires_at.strftime("%Y-%m-%d %H:%M")})',
                    messages.SUCCESS
                )
                return redirect('admin:core_stationupgradecode_changelist')
        else:
            form = GenerateUpgradeCodesForm()
        
        context = {
            'form': form,
            'opts': self.model._meta,
            'has_view_permission': self.has_view_permission(request),
        }
        from django.template.response import TemplateResponse
        return TemplateResponse(request, 'admin/core/stationupgradecode/generate_codes.html', context)


@admin.register(StationUpgradeSolPayment)
class StationUpgradeSolPaymentAdmin(admin.ModelAdmin):
    list_display = (
        'payment',
        'target_station_type',
        'expected_price_sol',
        'used',
        'used_at',
        'created_at',
    )
    list_filter = ('target_station_type', 'used', 'created_at')
    search_fields = (
        'payment__signature',
        'target_station_type',
        'payment__user__username',
        'payment__user__user_id',
    )
    readonly_fields = ('created_at', 'used_at')
    date_hierarchy = 'created_at'
    autocomplete_fields = ['payment']
    
    fieldsets = (
        ('Basic Information', {
            'fields': ('payment', 'target_station_type', 'expected_price_sol', 'created_at')
        }),
        ('Usage', {
            'fields': ('used', 'used_at')
        }),
    )
    
    def get_queryset(self, request):
        return super().get_queryset(request).select_related('payment', 'payment__user')