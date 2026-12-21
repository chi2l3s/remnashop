import { QRCodeSVG } from "qrcode.react";
import { useEffect, useState, useRef } from "react";
import { ApiError, request } from "./api";
import { Button } from "./components/ui/button";
import { FamilyDrawer } from "./FamilyDrawer";
import { Row, type Tool } from "./pages";
import {
  friendlyError,
  gatewayNames,
  money,
  PaymentLogo,
  durationLabel,
} from "./ui";
import { openExternalLink } from "./telegram";
import type { GatewayPrice, PaymentInit } from "./types";
import { LiquidGlassRadioGroup } from "./components/liquid-glass-radio";
import { ChoiceCard } from "./ChoiceCard";

type Device = {
  hwid: string;
  device_model?: string;
  platform?: string;
  os_version?: string;
};
type Devices = {
  can_remove: boolean;
  can_clear: boolean;
  can_reissue: boolean;
  devices: Device[];
  max_count: number;
};
type Pack = { count: number; prices: GatewayPrice[] };
type Invite = {
  points: number;
  referral_url: string;
  can_reset: boolean;
  invited_count: number;
  invited_with_payment_count: number;
  reward_levels: { level: number; value: number }[];
  reward_strategy: string;
  reward_type: string;
};
type Trial = {
  activated: boolean;
  duration_days: number;
  gateways: GatewayPrice[];
};
type Action = "remove" | "clear" | "reissue" | "reset" | "buy";
const titles = {
  devices: "Мои устройства",
  invite: "Пригласить друзей",
  promo: "Промокод",
  trial: "Пробный доступ",
  remove: "Отключить устройство?",
  clear: "Отключить все устройства?",
  reissue: "Заменить ключ?",
  reset: "Заменить ссылку?",
  buy: "Дополнительные места",
};
const warnings = {
  remove:
    "Это устройство освободит одно место. Его можно подключить снова по ключу.",
  clear:
    "Все устройства будут удалены из списка. Чтобы подключить их снова, используйте ключ подписки.",
  reissue:
    "Старый ключ перестанет работать. Добавьте новый ключ на каждом устройстве.",
  reset: "По старой ссылке больше нельзя будет приглашать друзей.",
};
function failure(err: unknown) {
  if (err instanceof ApiError) {
    if (err.status === 429)
      return "Действие временно недоступно. Попробуйте позже.";
    if (err.status === 403)
      return "Эта функция сейчас недоступна для вашей подписки.";
    if (err.status === 409 && err.message.includes("Trial"))
      return "Пробный доступ сейчас недоступен.";
    if (err.status === 409 && !/[а-я]/i.test(err.message))
      return "Не удалось выполнить действие. Проверьте условия подписки.";
  }
  return friendlyError(err);
}
const post = (body?: object) => ({
  method: "POST",
  body: JSON.stringify(body),
});
const deviceName = (d: Device) => d.device_model || d.platform || "Устройство";

export default function Tools({
  panel,
  open,
  demo,
  onClose,
  refresh,
}: {
  panel: Tool;
  open: boolean;
  demo: boolean;
  onClose: () => void;
  refresh: () => Promise<void>;
}) {
  const [devices, setDevices] = useState<Devices>();
  const [packs, setPacks] = useState<Pack[]>([]);
  const [invite, setInvite] = useState<Invite>();
  const [trial, setTrial] = useState<Trial>();
  const [pack, setPack] = useState(0);
  const [method, setMethod] = useState(0);
  const [device, setDevice] = useState<Device>();
  const [action, setAction] = useState<Action>();
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState("");
  const [url, setUrl] = useState("");
  const [copied, setCopied] = useState(false);
  const [retry, setRetry] = useState(0);
  const lock = useRef(false);
  const prices = trial?.gateways ?? packs[pack]?.prices ?? [];
  const price = prices[method];
  useEffect(() => {
    if (!open) return;
    const ctrl = new AbortController();
    const opts = { signal: ctrl.signal };
    async function load() {
      if (panel === "devices") {
        if (demo) {
          setDevices({
            can_remove: true,
            can_clear: true,
            can_reissue: true,
            max_count: 5,
            devices: [
              { hwid: "demo", device_model: "iPhone", platform: "iOS" },
              { hwid: "demo2", device_model: "MacBook", platform: "macOS" },
            ],
          });
          setPacks(
            [1, 2, 3, 5, 10].map((count) => ({
              count,
              prices: [
                {
                  gateway_type: "YOOKASSA",
                  currency: "RUB",
                  currency_symbol: "₽",
                  original_amount: String(count * 50),
                  final_amount: String(count * 50),
                  discount_percent: 0,
                  is_free: false,
                },
              ],
            })),
          );
        } else {
          const data = await request<Devices>("/subscription/devices", opts);
          if (!ctrl.signal.aborted) setDevices(data);
          const available = await request<Pack[]>(
            "/subscription/device-packs",
            opts,
          );
          if (!ctrl.signal.aborted) setPacks(available);
        }
      } else if (panel === "invite") {
        const info: Invite = demo
          ? {
              points: 0,
              referral_url: "",
              can_reset: false,
              invited_count: 4,
              invited_with_payment_count: 2,
              reward_levels: [{ level: 1, value: 3 }],
              reward_strategy: "AMOUNT",
              reward_type: "EXTRA_DAYS",
            }
          : await request<Invite>("/referral/program", opts);
        if (!ctrl.signal.aborted) setInvite(info);
      }
    }
    void load().catch((e) => {
      if (!ctrl.signal.aborted) setError(failure(e));
    });
    return () => ctrl.abort();
  }, [panel, open, demo, retry]);
  function go(next?: Action) {
    setError("");
    setAction(next);
  }
  async function submit() {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      if (demo) {
        setDone("Деморежим. Изменения не сохранены, платёж не создан.");
        return;
      }
      let message = "";
      if (action === "buy" || trial) {
        if (!price) return;
        const payment = await request<PaymentInit>(
          trial
            ? "/subscription/trial/purchase"
            : "/subscription/device-packs/purchase",
          post({
            gateway_type: price.gateway_type,
            ...(trial
              ? {}
              : {
                  count: packs[pack].count,
                  expected_amount: price.final_amount,
                  currency: price.currency,
                }),
          }),
        );
        if (payment.status === "COMPLETED")
          message = trial ? "Пробный доступ активирован" : "Места добавлены";
        else if (payment.payment_url) {
          setUrl(payment.payment_url);
          setDone("Счёт создан. После оплаты вернитесь в приложение.");
          openExternalLink(payment.payment_url);
          return;
        } else {
          setDone("Проверьте статус платежа в боте.");
          return;
        }
      } else if (panel === "trial") {
        const data = await request<Trial>("/subscription/trial", post());
        if (!data.activated) {
          if (!data.gateways.length) {
            setError("Нет доступных способов оплаты.");
            return;
          }
          setTrial(data);
          return;
        }
        message =
          "Пробный доступ активирован на " + durationLabel(data.duration_days);
      } else if (panel === "promo") {
        const data = await request<{ success: boolean }>(
          "/subscription/promocode",
          post({ code: code.trim() }),
        );
        if (!data.success) {
          setError("Код не активирован");
          return;
        }
        message = "Промокод активирован";
      } else if (action === "reset" && invite) {
        const result = await request<{ referral_url: string }>(
          "/referral/reset",
          post(),
        );
        setInvite({ ...invite, referral_url: result.referral_url });
        setCopied(false);
        go();
        return;
      } else if (action === "reissue") {
        const result = await request<{ success: boolean }>(
          "/subscription/reissue",
          post(),
        );
        if (!result.success) {
          setError("Не удалось заменить ключ");
          return;
        }
        message = "Новый ключ доступен во вкладке «Подключение»";
      } else if (action === "remove" || action === "clear") {
        if (action === "remove" && !device) return;
        const result = await request<{ success?: boolean; deleted?: boolean }>(
          "/subscription/devices" +
            (action === "remove" ? "/" + encodeURIComponent(device!.hwid) : ""),
          { method: "DELETE" },
        );
        if (!(result.success || result.deleted)) {
          setError("Не удалось отключить устройство");
          return;
        }
        message =
          action === "remove" ? "Устройство отключено" : "Устройства отключены";
      } else return;
      setDone(message);
      try {
        await refresh();
      } catch {
        setDone(message + ". Обновите данные в профиле.");
      }
    } catch (e) {
      setError(
        panel === "promo" &&
          e instanceof ApiError &&
          [404, 409].includes(e.status)
          ? "Проверьте код. Возможно, он уже использован или срок действия истёк."
          : failure(e),
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  const loading =
    panel === "devices" ? !devices : panel === "invite" ? !invite : false;
  return (
    <FamilyDrawer
      title={done ? "Результат" : titles[action ?? panel]}
      description={demo ? "Деморежим" : "Remna VPN"}
      open={open}
      busy={busy}
      onClose={onClose}
      onBack={action && !done ? () => go() : undefined}
      pageKey={done ? "done" : (action ?? (trial ? "paid" : panel))}
      direction={action || trial ? 1 : -1}
    >
      <div className="tool-body">
        {done ? (
          <>
            <p role="status">{done}</p>
            {url && (
              <Button
                className="primary-button"
                onClick={() => openExternalLink(url)}
              >
                Открыть счёт
              </Button>
            )}
            <Button className="secondary-button" onClick={onClose}>
              Закрыть
            </Button>
          </>
        ) : action && action !== "buy" ? (
          <>
            {action === "remove" && device && (
              <strong>{deviceName(device)}</strong>
            )}
            <p>{warnings[action]}</p>
            <Button
              disabled={busy}
              className="secondary-button danger"
              onClick={submit}
            >
              {action === "remove" || action === "clear"
                ? "Отключить"
                : "Заменить"}
            </Button>
            <Button
              disabled={busy}
              className="secondary-button"
              onClick={() => go()}
            >
              Отмена
            </Button>
          </>
        ) : action === "buy" || trial ? (
          <>
            {trial ? (
              <p>Пробный период на {durationLabel(trial.duration_days)}</p>
            ) : (
              <>
                <p>Сколько мест добавить к текущей подписке?</p>
                <div className="pack-options">
                  {packs.map((item, i) => (
                    <Button
                      disabled={busy}
                      variant={i === pack ? "filled" : "glass"}
                      key={item.count}
                      aria-pressed={i === pack}
                      onClick={() => {
                        setPack(i);
                        setMethod(0);
                      }}
                    >
                      +{item.count}
                    </Button>
                  ))}
                </div>
              </>
            )}
            <LiquidGlassRadioGroup
              disabled={busy}
              className="choice-list"
              aria-label="Способ оплаты"
              value={String(method)}
              onValueChange={(v) => setMethod(Number(v))}
            >
              {prices.map((item, i) => (
                <ChoiceCard key={item.gateway_type} value={String(i)}>
                  <PaymentLogo type={item.gateway_type} />
                  <span className="row-copy">
                    <strong>{gatewayNames[item.gateway_type]}</strong>
                    <small>{money(item)}</small>
                  </span>
                </ChoiceCard>
              ))}
            </LiquidGlassRadioGroup>
            {price && (
              <Button
                disabled={busy}
                className="primary-button"
                onClick={submit}
              >
                {price.is_free ? "Активировать" : "Оплатить " + money(price)}
              </Button>
            )}
          </>
        ) : panel === "promo" ? (
          <form
            className="tool-body"
            onSubmit={(e) => {
              e.preventDefault();
              if (code.trim()) void submit();
            }}
          >
            <input
              aria-label="Промокод"
              placeholder="Введите промокод"
              autoComplete="off"
              disabled={busy}
              value={code}
              onChange={(e) => setCode(e.target.value)}
            />
            <Button
              className="primary-button"
              type="submit"
              disabled={busy || !code.trim()}
            >
              Активировать
            </Button>
          </form>
        ) : panel === "trial" ? (
          <>
            <p>
              Если вам доступен бесплатный период, он начнётся сразу. Для
              платного периода сначала покажем цену.
            </p>
            <Button className="primary-button" disabled={busy} onClick={submit}>
              Получить пробный доступ
            </Button>
          </>
        ) : devices ? (
          <>
            <strong>
              Подключено {devices.devices.length} из {devices.max_count || "∞"}
            </strong>
            {devices.devices.map((d, i) =>
              !devices.can_remove ? (
                <p key={d.hwid}>{deviceName(d)}</p>
              ) : (
                <Row
                  key={d.hwid}
                  icon="phone"
                  title={deviceName(d)}
                  subtitle={
                    [d.platform, d.os_version].filter(Boolean).join(" ") ||
                    "Устройство " + (i + 1)
                  }
                  onClick={() => {
                    setDevice(d);
                    go("remove");
                  }}
                />
              ),
            )}
            {devices.can_remove && !!devices.devices.length && (
              <p>Выберите устройство, чтобы отключить его.</p>
            )}
            {!!packs.length && (
              <Button className="primary-button" onClick={() => go("buy")}>
                Добавить места
              </Button>
            )}
            {devices.can_reissue && (
              <Button
                className="secondary-button"
                onClick={() => go("reissue")}
              >
                Заменить ключ
              </Button>
            )}
            {devices.can_clear && !!devices.devices.length && (
              <Button className="text-button" onClick={() => go("clear")}>
                Отключить все устройства
              </Button>
            )}
          </>
        ) : invite ? (
          <>
            <dl className="details-list">
              <div>
                <dt>Приглашено</dt>
                <dd>{invite.invited_count}</dd>
              </div>
              <div>
                <dt>Оплатили</dt>
                <dd>{invite.invited_with_payment_count}</dd>
              </div>
              {invite.reward_type === "POINTS" && (
                <div>
                  <dt>Баланс баллов</dt>
                  <dd>{invite.points}</dd>
                </div>
              )}
              {invite.reward_levels.map((l) => (
                <div key={l.level}>
                  <dt>Награда за уровень {l.level}</dt>
                  <dd>
                    {l.value}
                    {invite.reward_strategy === "PERCENT"
                      ? "%"
                      : invite.reward_type === "EXTRA_DAYS"
                        ? " дн."
                        : " балл."}
                  </dd>
                </div>
              ))}
            </dl>
            {invite.referral_url && (
              <>
                <QRCodeSVG
                  value={invite.referral_url}
                  size={160}
                  marginSize={3}
                  style={{ width: 160, height: 160, margin: "auto" }}
                  title="QR-код приглашения"
                />
                <div className="tool-link">{invite.referral_url}</div>
                <Button
                  className="primary-button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(invite.referral_url);
                      setCopied(true);
                    } catch {
                      setError("Выделите ссылку и скопируйте вручную");
                    }
                  }}
                >
                  {copied ? "Скопировано" : "Скопировать ссылку"}
                </Button>
                <Button
                  className="secondary-button"
                  onClick={() =>
                    openExternalLink(
                      "https://t.me/share/url?url=" +
                        encodeURIComponent(invite.referral_url),
                    )
                  }
                >
                  Поделиться
                </Button>
              </>
            )}
            {invite.can_reset && (
              <Button className="text-button" onClick={() => go("reset")}>
                Заменить ссылку
              </Button>
            )}
          </>
        ) : !error ? (
          <p>Загрузка…</p>
        ) : null}
        {busy && <p role="status">Обрабатываем запрос…</p>}
        {error && (
          <p className="inline-error" role="alert">
            {error}
          </p>
        )}
        {loading && error && (
          <Button
            className="secondary-button"
            onClick={() => {
              setError("");
              setRetry((n) => n + 1);
            }}
          >
            Повторить
          </Button>
        )}
      </div>
    </FamilyDrawer>
  );
}
