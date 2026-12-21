from decimal import Decimal
from types import SimpleNamespace as Obj
from unittest.mock import AsyncMock, Mock

import pytest
from fastapi import HTTPException

from src.core.enums import AuthType, Currency, PaymentGatewayType, PurchaseType, SubscriptionStatus
from src.web.endpoints.public import referral, subscription
from src.web.schemas.subscription import DevicePurchaseRequest


@pytest.fixture
def shop():
    gateway = Obj(
        type=PaymentGatewayType.YOOKASSA,
        currency=Currency.RUB,
        settings=Obj(is_configured=True),
        is_active=True,
    )
    purchase = Obj(enabled=True, get_price=lambda _: 50)
    settings = Obj(extra=Obj(device_purchase=purchase), referral=Obj(enable=True))
    plan = Obj(
        current_status=SubscriptionStatus.ACTIVE,
        is_trial=False,
        device_limit=2,
        plan_snapshot=object(),
    )
    return {
        "user": Obj(id=42, auth_type=AuthType.TELEGRAM, is_email_verified=False),
        "settings_dao": Obj(get=AsyncMock(return_value=settings)),
        "subscription_dao": Obj(get_current=AsyncMock(return_value=plan)),
        "payment_gateway_dao": Obj(
            get_active=AsyncMock(return_value=[gateway]),
            get_by_type=AsyncMock(return_value=gateway),
        ),
        "pricing_service": Obj(
            calculate=Mock(
                side_effect=lambda _, amount, currency: Obj(
                    final_amount=amount, original_amount=amount, discount_percent=0, is_free=False
                )
            )
        ),
    }


async def test_pack_checkout(shop):
    packs = await subscription.device_packs.__dishka_orig_func__(**shop)
    assert [p.count for p in packs] == [1, 2, 3, 5, 10]
    price = packs[2].prices[0]
    assert Decimal(price.final_amount) == 150
    create = AsyncMock(return_value=Obj(id="abc", url="https://example.com"))
    data = DevicePurchaseRequest(
        count=3,
        gateway_type=price.gateway_type,
        expected_amount=price.final_amount,
        currency=price.currency,
    )
    result = await subscription.purchase_devices.__dishka_orig_func__(
        data, **shop, create_payment=create, process_payment=AsyncMock()
    )
    assert result.payment_id == "abc"
    payment = create.await_args.args[1]
    assert payment.purchase_type == PurchaseType.DEVICES
    assert payment.devices_count == 3


@pytest.mark.parametrize("count,amount", [(4, "200"), (3, "100")])
async def test_pack_rejects_bad_count_or_stale_quote(shop, count, amount):
    create = AsyncMock()
    body = DevicePurchaseRequest(
        count=count,
        gateway_type=PaymentGatewayType.YOOKASSA,
        expected_amount=amount,
        currency="RUB",
    )
    with pytest.raises(HTTPException) as exc:
        await subscription.purchase_devices.__dishka_orig_func__(
            body, **shop, create_payment=create, process_payment=AsyncMock()
        )
    assert exc.value.status_code == 409
    create.assert_not_awaited()


async def test_ineligible_pack(shop):
    shop["subscription_dao"].get_current.return_value.is_trial = True
    assert not await subscription.device_packs.__dishka_orig_func__(**shop)


async def test_referrals_check_identity_and_subscription(shop):
    user = shop["user"]
    args = (user, shop["settings_dao"], shop["subscription_dao"])
    await referral._check_access(*args)
    user.auth_type = AuthType.EMAIL
    with pytest.raises(HTTPException):
        await referral._check_access(*args)
    user.auth_type = AuthType.TELEGRAM
    shop["subscription_dao"].get_current.return_value.current_status = SubscriptionStatus.EXPIRED
    with pytest.raises(HTTPException):
        await referral._check_access(*args)
