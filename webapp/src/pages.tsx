import { useState } from "react";
import { openExternalLink } from "./telegram";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { RadioGroup } from "@/components/ui/radio-group";
import { useGlassSurface } from "@/lib/use-glass-surface";
import { ChoiceCard } from "./ChoiceCard";
import {
  BrandMark,
  copyKey,
  dateLabel,
  daysLeft,
  dayWord,
  durationLabel,
  Glyph,
  money,
  PaymentLogo,
  trafficLabel,
  type IconName,
} from "./ui";
import type { DashboardData, PlanOffer, SubscriptionInfo } from "./types";

export type Panel = "guide" | "details" | "help" | null;
export const statuses: Record<string, string> = {
  ACTIVE: "Активна",
  EXPIRED: "Истекла",
  LIMITED: "Лимит исчерпан",
  DISABLED: "Приостановлена",
  DELETED: "Неактивна",
};
function PageHeading({
  kicker,
  title,
  description,
}: {
  kicker?: string;
  title: string;
  description?: string;
}) {
  return (
    <div className="page-heading">
      {kicker ? <p className="kicker">{kicker}</p> : null}
      <h1>{title}</h1>
      {description ? <p className="page-description">{description}</p> : null}
    </div>
  );
}
export function Row({
  icon,
  title,
  subtitle,
  onClick,
  trailing,
}: {
  icon: IconName;
  title: string;
  subtitle?: string;
  onClick: () => void;
  trailing?: string;
}) {
  return (
    <button className="menu-row" onClick={onClick}>
      <span className="row-icon">
        <Glyph name={icon} />
      </span>
      <span className="row-copy">
        <strong>{title}</strong>
        {subtitle ? <small>{subtitle}</small> : null}
      </span>
      {trailing ? <span className="row-trailing">{trailing}</span> : null}
      <Glyph name="chevron" />
    </button>
  );
}
function MembershipCard({
  subscription,
  onDetails,
}: {
  subscription: SubscriptionInfo;
  onDetails: () => void;
}) {
  const days = daysLeft(subscription.expire_at);
  const unlimited = subscription.plan_duration_days === 0;
  const glassSurface = useGlassSurface<HTMLButtonElement>(undefined, 1.15);
  return (
    <button
      className="membership-card"
      ref={glassSurface}
      data-meniscus-optical=""
      onClick={onDetails}
      aria-label="Подробности подписки"
    >
      <div className="membership-top">
        <span className="card-label">Текущий тариф</span>
        <span
          className={`status ${subscription.status === "ACTIVE" ? "active" : ""}`}
        >
          <i />
          {statuses[subscription.status] ?? "Неактивна"}
        </span>
      </div>
      <div className="membership-main">
        <div>
          <h2>{subscription.plan_name}</h2>
        </div>
        <div className="card-monogram" aria-hidden="true">
          <BrandMark />
        </div>
      </div>
      <div className="membership-bottom">
        <div>
          <strong>
            {unlimited ? "∞" : days}{" "}
            <span>{unlimited ? "без срока" : dayWord(days)}</span>
          </strong>
          <small>
            {unlimited
              ? "Бессрочная подписка"
              : `до ${dateLabel(subscription.expire_at)}`}
          </small>
        </div>
        <span className="card-arrow">
          <Glyph name="external" />
        </span>
      </div>
    </button>
  );
}
export function Overview({
  data,
  onPlan,
  onConnect,
  onPanel,
}: {
  data: DashboardData;
  onPlan: () => void;
  onConnect: () => void;
  onPanel: (panel: Panel) => void;
}) {
  const s = data.subscription;
  const ratio =
    s?.traffic_limit && s.used_traffic_bytes !== null
      ? Math.min(1, s.used_traffic_bytes / (s.traffic_limit * 1024 ** 3))
      : 0;
  return (
    <>
      <PageHeading
        kicker={`Рады видеть, ${data.user.name.split(/\s+/)[0]}`}
        title="Моя подписка"
      />
      <div className="overview-grid">
        <div>
          {s ? (
            <MembershipCard
              subscription={s}
              onDetails={() => onPanel("details")}
            />
          ) : (
            <Card className="no-subscription">
              <BrandMark />
              <h2>Начнём с подключения</h2>
              <p>Выберите тариф, получите ключ и добавьте его в приложение.</p>
            </Card>
          )}
          <div className="main-actions">
            <Button className="primary-button" onClick={onPlan}>
              {s ? "Продлить подписку" : "Выбрать тариф"}
              <Glyph name="arrow" />
            </Button>
            <Button
              className="round-button copy-action"
              variant="outline"
              size="icon"
              disabled={!s?.url}
              onClick={() => s && void copyKey(s.url)}
              aria-label="Скопировать ключ"
            >
              <Glyph name="copy" />
            </Button>
          </div>
        </div>
        <div className="overview-side">
          {s ? (
            <Card
              className="usage-section"
              role="region"
              aria-label="Использование подписки"
            >
              <div className="section-title">
                <h2>В вашем тарифе</h2>
                <span>{s.is_trial ? "Пробный период" : s.plan_name}</span>
              </div>
              <div className="usage-columns">
                <div>
                  <span className="metric-label">Трафик</span>
                  <strong>
                    {s.used_traffic_bytes === null
                      ? "—"
                      : trafficLabel(s.used_traffic_bytes)}
                    <small>
                      {" "}
                      {s.traffic_limit
                        ? `из ${s.traffic_limit} ГБ`
                        : "без лимита"}
                    </small>
                  </strong>
                  <div
                    className="traffic-track"
                    role="meter"
                    aria-label="Использование трафика"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.round(ratio * 100)}
                  >
                    <span style={{ transform: `scaleX(${ratio})` }} />
                  </div>
                </div>
                <div>
                  <span className="metric-label">Устройства</span>
                  <strong>
                    {s.device_limit || "∞"}
                    <small> одновременно</small>
                  </strong>
                  <p>Один ключ на все</p>
                </div>
              </div>
            </Card>
          ) : null}
          <section className="menu-group">
            <Row
              icon="connect"
              title="Подключить устройство"
              subtitle="Ваш ключ и инструкция"
              onClick={onConnect}
            />
            <Row
              icon="help"
              title="Нужна помощь?"
              subtitle="Ответы на частые вопросы"
              onClick={() => onPanel("help")}
            />
          </section>
        </div>
      </div>
    </>
  );
}
export function Plans({
  data,
  onSelect,
}: {
  data: DashboardData;
  onSelect: (plan: PlanOffer) => void;
}) {
  const plans = data.offers.plans;
  const [code, setCode] = useState<string>();
  const plan =
    plans.find((item) => item.public_code === code) ??
    plans.find((item) => item.recommended_purchase_type === "RENEW") ??
    plans[0];
  const duration = plan?.durations.find((item) => item.prices.length > 0);
  const price = duration?.prices[0];
  const current = plan?.recommended_purchase_type === "RENEW";

  return (
    <>
      <PageHeading
        title="Тарифы"
        description="Выберите объём трафика и количество устройств."
      />
      {plan ? (
        <Card className="plan plan-picker">
          <div>
            <h2>Тип подписки</h2>
            <RadioGroup
              className="choice-list"
              value={plan.public_code}
              onValueChange={setCode}
              aria-label="Тип подписки"
            >
              {plans.map((item) => (
                <ChoiceCard key={item.public_code} value={item.public_code}>
                  <span className="row-copy">
                    <strong>{item.name}</strong>
                    {item.recommended_purchase_type === "RENEW" ? (
                      <small>Ваш текущий тариф</small>
                    ) : null}
                  </span>
                </ChoiceCard>
              ))}
            </RadioGroup>
          </div>
          <div className="plan-detail">
            <div className="plan-top">
              <span className="row-icon">
                <Glyph name="grid" />
              </span>
            </div>
            <h2>{plan.name}</h2>
            <p className="plan-description">
              {plan.description || "Доступ на ваших устройствах"}
            </p>
            <div className="plan-features">
              <span>
                <Glyph name="connect" />
                {plan.traffic_limit
                  ? `${plan.traffic_limit} ГБ`
                  : "Безлимитный трафик"}
              </span>
              <span>
                <Glyph name="phone" />
                {plan.device_limit
                  ? `До ${plan.device_limit} устройств`
                  : "Без лимита устройств"}
              </span>
            </div>
            <div className="plan-bottom">
              <div>
                {price && duration ? (
                  <>
                    <strong>{money(price)}</strong>
                    <small>за {durationLabel(duration.days)}</small>
                  </>
                ) : (
                  <small>Пока недоступен</small>
                )}
              </div>
            </div>
            <Button
              className="primary-button"
              disabled={!price}
              onClick={() => onSelect(plan)}
            >
              {current ? "Продлить подписку" : "Выбрать срок"}
              <Glyph name="arrow" />
            </Button>
          </div>
        </Card>
      ) : (
        <p className="empty-inline">
          Пока нет доступных тарифов. Попробуйте обновить данные в профиле.
        </p>
      )}
      {data.offers.gateways.length ? (
        <div className="accepted-payments">
          <div className="payment-logo-stack">
            {data.offers.gateways.map((g) => (
              <PaymentLogo key={g.gateway_type} type={g.gateway_type} />
            ))}
          </div>
          <span>Доступные способы оплаты</span>
        </div>
      ) : null}
    </>
  );
}
export function Connection({
  data,
  onGuide,
  onPlan,
}: {
  data: DashboardData;
  onGuide: () => void;
  onPlan: () => void;
}) {
  const s = data.subscription;
  return (
    <>
      <PageHeading
        title="Подключение"
        description="Один ключ для телефона, ноутбука и других устройств."
      />
      <div className="connection-layout">
        <Card className="connection-visual" aria-hidden="true">
          <div className="device-screen">
            <span className="screen-notch" />
            <BrandMark />
            <span className="screen-connected">
              <i />
              remna
            </span>
          </div>
          <div className="device-phone">
            <span />
            <Glyph name="check" />
          </div>
        </Card>
        <div>
          {s?.url ? (
            <Card className="connection-key">
              <div className="section-title">
                <h2>Ключ подписки</h2>
                <span>Личный</span>
              </div>
              <code tabIndex={0}>{s.url}</code>
              <Button
                className="primary-button"
                onClick={() => void copyKey(s.url)}
              >
                <Glyph name="copy" />
                Скопировать ключ
              </Button>
              <Button
                className="secondary-button"
                variant="outline"
                onClick={() => openExternalLink(s.url)}
              >
                Открыть страницу подключения
                <Glyph name="external" />
              </Button>
            </Card>
          ) : (
            <div className="empty-inline">
              <p>Ключ появится после активации подписки.</p>
              <Button className="primary-button" onClick={onPlan}>
                Выбрать тариф <Glyph name="arrow" />
              </Button>
            </div>
          )}
          <section className="menu-group">
            <Row
              icon="phone"
              title="Как настроить приложение"
              subtitle="Инструкция для вашего устройства"
              onClick={onGuide}
            />
          </section>
          <p className="privacy-caption">
            <Glyph name="shield" />
            Не передавайте ключ незнакомым людям
          </p>
        </div>
      </div>
    </>
  );
}
export function Profile({
  data,
  theme,
  onTheme,
  onRefresh,
  refreshing,
  onHelp,
}: {
  data: DashboardData;
  theme: "light" | "dark";
  onTheme: () => void;
  onRefresh: () => void;
  refreshing: boolean;
  onHelp: () => void;
}) {
  return (
    <>
      <PageHeading title="Профиль" />
      <div className="profile-layout">
        <Card className="profile-identity">
          <span className="large-avatar">
            {data.user.name.slice(0, 1).toUpperCase()}
          </span>
          <h2>{data.user.name}</h2>
          <p>
            {data.user.username ? `@${data.user.username}` : "Аккаунт Telegram"}
          </p>
        </Card>
        <div>
          <dl className="account-details">
            <div>
              <dt>Telegram ID</dt>
              <dd>{data.user.telegram_id ?? "—"}</dd>
            </div>
            <div>
              <dt>Подписка</dt>
              <dd>{data.subscription?.plan_name ?? "Не подключена"}</dd>
            </div>
            {data.user.email ? (
              <div>
                <dt>Почта</dt>
                <dd>{data.user.email}</dd>
              </div>
            ) : null}
          </dl>
          <section className="menu-group">
            <Row
              icon={theme === "light" ? "sun" : "moon"}
              title="Оформление"
              trailing={theme === "light" ? "Светлое" : "Тёмное"}
              onClick={onTheme}
            />
            <Row
              icon="refresh"
              title={refreshing ? "Обновляем…" : "Обновить данные"}
              onClick={onRefresh}
            />
            <Row icon="help" title="Помощь с подпиской" onClick={onHelp} />
          </section>
        </div>
      </div>
    </>
  );
}
