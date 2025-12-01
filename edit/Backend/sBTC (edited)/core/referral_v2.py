"""Referral system utilities for code-based onboarding."""

from __future__ import annotations

import secrets
import string
from dataclasses import dataclass
from typing import Optional

from django.db import transaction

from .models import UserProfile


CODE_LENGTH = 8
ALPHABET = string.ascii_lowercase + string.digits
MAX_GENERATION_ATTEMPTS = 50


class ReferralCodeError(Exception):
    """Raised when a referral code cannot be applied."""


@dataclass
class ReferralAssignmentResult:
    referrer: Optional[UserProfile]
    referrer_level_2: Optional[UserProfile]


def _normalize(code: str) -> str:
    return code.strip().lower()


def _generate_code(length: int = CODE_LENGTH) -> str:
    return "".join(secrets.choice(ALPHABET) for _ in range(length))


def generate_unique_code() -> str:
    """Return a referral code that is not used by any user."""

    for _ in range(MAX_GENERATION_ATTEMPTS):
        code = _generate_code()
        if not UserProfile.objects.filter(referral_code=code).exists():
            return code
    raise ReferralCodeError("Не удалось сгенерировать уникальный реферальный код")


def ensure_user_referral_code(user: UserProfile, *, force: bool = False) -> str:
    """Guarantee that the user has an assigned referral code."""

    if user.referral_code and not force:
        return user.referral_code

    code = _normalize(generate_unique_code())
    UserProfile.objects.filter(pk=user.pk).update(referral_code=code)
    user.referral_code = code
    return code


def resolve_referrer(code: str) -> UserProfile:
    normalized = _normalize(code)
    if not normalized:
        raise ReferralCodeError("Referral code cannot be empty")

    try:
        return UserProfile.objects.get(referral_code__iexact=normalized)
    except UserProfile.DoesNotExist as exc:
        raise ReferralCodeError("Referral code not found") from exc


def assign_referrer(
    user: UserProfile,
    raw_code: str,
    *,
    allow_override: bool = False,
) -> ReferralAssignmentResult:
    """Assign referrers for a user using a referral code."""

    if not raw_code:
        raise ReferralCodeError("Referral code is not specified")

    referrer = resolve_referrer(raw_code)

    if referrer.pk == user.pk:
        raise ReferralCodeError("Cannot use your own referral code")

    existing_referrer = getattr(user, "referrer", None)
    if existing_referrer:
        existing_code = (existing_referrer.referral_code or "").lower()
        if existing_code == _normalize(raw_code):
            return ReferralAssignmentResult(
                referrer=existing_referrer,
                referrer_level_2=getattr(user, "referrer_level_2", None),
            )
        if not allow_override:
            raise ReferralCodeError("Referrer is already assigned for this user")

    if referrer.referrer_id == user.pk:
        raise ReferralCodeError("Circular reference in referral chain is not allowed")

    second_level = referrer.referrer
    if second_level and second_level.pk == user.pk:
        second_level = None

    with transaction.atomic():
        UserProfile.objects.filter(pk=user.pk).update(
            referrer=referrer,
            referrer_level_2=second_level,
        )
        user.referrer = referrer
        user.referrer_level_2 = second_level

    return ReferralAssignmentResult(referrer=referrer, referrer_level_2=second_level)


def build_referral_payload(user: UserProfile) -> dict:
    """Return referral dashboard data for the current user."""

    ensure_user_referral_code(user)

    referrals = user.referrals.all()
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
        for referral in referrals
    ]

    first_level_count = referrals.count()
    second_level_count = UserProfile.objects.filter(referrer_level_2=user).count()

    return {
        "referral_code": user.referral_code,
        "referrals": referral_data,
        "total_bonus_kw": round(user.bonus_kw_level_1 + user.bonus_kw_level_2, 2),
        "total_bonus_tbtc": round(
            user.bonus_tbtc_level_1 + user.bonus_tbtc_level_2,
            2,
        ),
        "total_staking_bonus": round(
            user.bonus_invest_level_1 + user.bonus_invest_level_2,
            2,
        ),
        "first_level_count": first_level_count,
        "second_level_count": second_level_count,
    }


