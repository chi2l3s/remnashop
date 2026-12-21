from dishka import FromDishka
from dishka.integrations.fastapi import inject
from fastapi import APIRouter, HTTPException, status

from src.application.common import BotService
from src.application.common.dao import ReferralDao, SettingsDao, SubscriptionDao
from src.application.use_cases.user.commands.profile_edit import ResetOwnReferralCode
from src.core.enums import AuthType, SubscriptionStatus
from src.core.exceptions import CooldownError
from src.web.schemas import ReferralProgramResponse, ReferralRewardLevelResponse

from ._common import CurrentUser

router = APIRouter(prefix="/referral", tags=["Public - Referral"])


@router.get("/program", response_model=ReferralProgramResponse)
@inject
async def get_referral_program(
    user: CurrentUser,
    settings_dao: FromDishka[SettingsDao],
    bot_service: FromDishka[BotService],
    referral_dao: FromDishka[ReferralDao],
    subscription_dao: FromDishka[SubscriptionDao],
) -> ReferralProgramResponse:
    await _check_access(user, settings_dao, subscription_dao)
    settings = await settings_dao.get()

    invited_count = await referral_dao.get_referrals_count(user.id)
    invited_with_payment_count = await referral_dao.get_referrals_with_payment_count(user.id)

    reward_levels = [
        ReferralRewardLevelResponse(level=level.value, value=value)
        for level, value in sorted(
            settings.referral.reward.config.items(),
            key=lambda item: item[0].value,
        )
        if level.value <= settings.referral.level.value
    ]

    return ReferralProgramResponse(
        enabled=settings.referral.enable,
        referral_code=user.referral_code,
        referral_url=await bot_service.get_referral_url(user.referral_code),
        can_reset=settings.extra.referral_reset.enabled,
        points=user.points,
        invited_count=invited_count,
        invited_with_payment_count=invited_with_payment_count,
        reward_type=settings.referral.reward.type.value,
        reward_strategy=settings.referral.reward.strategy.value,
        accrual_strategy=settings.referral.accrual_strategy.value,
        max_level=settings.referral.level.value,
        reward_levels=reward_levels,
    )


async def _check_access(
    user: CurrentUser, settings_dao: SettingsDao, subscription_dao: SubscriptionDao
) -> None:
    if user.auth_type != AuthType.TELEGRAM and not user.is_email_verified:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Referral program is available only for users with verified email",
        )

    current_subscription = await subscription_dao.get_current(user.id)
    if not current_subscription or current_subscription.current_status != SubscriptionStatus.ACTIVE:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Referral program is available only for users with active subscription",
        )

    settings = await settings_dao.get()

    if not settings.referral.enable:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Referral program is disabled",
        )


@router.post("/reset")
@inject
async def reset_link(
    user: CurrentUser,
    settings_dao: FromDishka[SettingsDao],
    subscription_dao: FromDishka[SubscriptionDao],
    reset: FromDishka[ResetOwnReferralCode],
    bot_service: FromDishka[BotService],
) -> dict[str, str]:
    await _check_access(user, settings_dao, subscription_dao)
    try:
        await reset(user)
    except CooldownError as exc:
        raise HTTPException(429, "Ссылку пока нельзя заменить") from exc
    except ValueError as exc:
        raise HTTPException(409, "Замена ссылки отключена") from exc
    return {"referral_url": await bot_service.get_referral_url(user.referral_code)}
