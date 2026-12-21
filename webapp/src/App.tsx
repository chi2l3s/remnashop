import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { Toaster, toast } from "@/components/ui/toast";
import { Button } from "@/components/ui/button";
import { QualityContext, useRenderQuality } from "./renderQuality";
import { GlassMenu, GlassNav } from "@zakisheriff/liquid-glass";
import "@zakisheriff/liquid-glass/styles.css";

import Aurora from "./components/Aurora";

import { loadDashboard } from "./api";
import { Overview, Plans, Connection, Profile, type Panel } from "./pages";
import { demoDashboard } from "./demo";
import { getTelegramWebApp, hapticSelection, applyTheme } from "./telegram";
import { copyKey, BrandMark, friendlyError, Glyph } from "./ui";
import type { DashboardData, PlanOffer } from "./types";

const Tools = lazy(() => import("./Tools"));
const CheckoutDrawer = lazy(() =>
  import("./CheckoutDrawer").then((module) => ({
    default: module.CheckoutDrawer,
  })),
);
const InfoDrawer = lazy(() =>
  import("./InfoDrawer").then((module) => ({ default: module.InfoDrawer })),
);

const tabs = [
  { id: "subscription", label: "Подписка", icon: "home" },
  { id: "plans", label: "Тарифы", icon: "grid" },
  { id: "connect", label: "Подключение", icon: "connect" },
  { id: "profile", label: "Профиль", icon: "user" },
] as const;
const navItems = tabs.map((item) => ({
  label: item.label,
  icon: <Glyph name={item.icon} />,
}));
type Tab = (typeof tabs)[number]["id"];
type View =
  | { phase: "loading" }
  | { phase: "error"; message: string }
  | { phase: "ready"; data: DashboardData; demo: boolean };
let inflight: Promise<DashboardData> | null = null;
function getDashboard(initData: string) {
  inflight ??= loadDashboard(initData).finally(() => {
    inflight = null;
  });
  return inflight;
}
function currentTab(): Tab {
  const hash = window.location.hash.slice(1);
  return tabs.some((tab) => tab.id === hash) ? (hash as Tab) : "subscription";
}
export function App() {
  const quality = useRenderQuality();
  const lite = quality === "lite";
  const [view, setView] = useState<View>({ phase: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [{ tab, direction }, setNavigation] = useState(() => ({
    tab: currentTab(),
    direction: 0,
  }));
  const index = tabs.findIndex((item) => item.id === tab);
  const setTab = useCallback((next: Tab) => {
    setNavigation((prev) =>
      prev.tab === next
        ? prev
        : {
            tab: next,
            direction:
              tabs.findIndex((item) => item.id === next) -
              tabs.findIndex((item) => item.id === prev.tab),
          },
    );
  }, []);
  const [selectedPlan, setSelectedPlan] = useState<PlanOffer | null>(null);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [panel, setPanel] = useState<Panel>(null);
  const [panelOpen, setPanelOpen] = useState(false);
  const [panelSession, setPanelSession] = useState(0);
  const [checkoutSession, setCheckoutSession] = useState(0);
  const [theme, setTheme] = useState<"light" | "dark">(() =>
    document.documentElement.dataset.theme === "dark" ? "dark" : "light",
  );
  const [refreshing, setRefreshing] = useState(false);
  const refreshBusy = useRef(false);
  const initData = getTelegramWebApp()?.initData ?? "";
  useEffect(() => {
    let active = true;
    setView({ phase: "loading" });
    if (!initData) {
      setView(
        import.meta.env.DEV
          ? { phase: "ready", data: demoDashboard, demo: true }
          : {
              phase: "error",
              message:
                "Откройте приложение кнопкой «Личный кабинет» в меню Telegram-бота.",
            },
      );
      return;
    }
    getDashboard(initData)
      .then((data) => {
        if (active) setView({ phase: "ready", data, demo: false });
      })
      .catch((error) => {
        if (active) setView({ phase: "error", message: friendlyError(error) });
      });
    return () => {
      active = false;
    };
  }, [attempt, initData]);
  useEffect(() => {
    const change = () => {
      setTab(currentTab());
      window.scrollTo({ top: 0 });
    };
    window.addEventListener("hashchange", change);
    return () => window.removeEventListener("hashchange", change);
  }, [setTab]);
  const navigate = (next: Tab) => {
    if (next !== tab) {
      hapticSelection();
      window.location.hash = next;
      setTab(next);
      window.scrollTo({ top: 0 });
    }
  };
  const refresh = useCallback(async () => {
    if (refreshBusy.current) return;
    refreshBusy.current = true;
    setRefreshing(true);
    try {
      if (initData) {
        const data = await getDashboard(initData);
        setView({ phase: "ready", data, demo: false });
      }
    } finally {
      setRefreshing(false);
      refreshBusy.current = false;
    }
  }, [initData]);
  useEffect(() => {
    if (!initData) return;
    const visible = () => {
      if (document.visibilityState === "visible")
        void refresh().catch(() => {});
    };
    document.addEventListener("visibilitychange", visible);
    return () => document.removeEventListener("visibilitychange", visible);
  }, [initData, refresh]);
  const openPanel = (value: Panel) => {
    setPanel(value);
    setPanelSession((v) => v + 1);
    setPanelOpen(true);
    hapticSelection();
  };
  const openPlan = (plan: PlanOffer) => {
    setSelectedPlan(plan);
    setCheckoutSession((v) => v + 1);
    setCheckoutOpen(true);
    hapticSelection();
  };
  const renew = () => {
    if (view.phase !== "ready") return;
    const plan = view.data.offers.plans.find(
      (p) => p.recommended_purchase_type === "RENEW",
    );
    if (plan) openPlan(plan);
    else navigate("plans");
  };
  const changeTheme = () => {
    const next = theme === "light" ? "dark" : "light";
    applyTheme(next);
    setTheme(next);
    try {
      localStorage.setItem("remna-theme-v1", next);
    } catch {
      /* WebView storage is optional. */
    }
    hapticSelection();
  };
  useEffect(() => {
    const backButton = getTelegramWebApp()?.BackButton;
    if (!backButton || !initData || checkoutOpen || panelOpen) return;
    const back = () => {
      window.location.hash = "subscription";
    };
    if (tab !== "subscription") backButton.show();
    else backButton.hide();
    backButton.onClick(back);
    return () => {
      backButton.offClick(back);
    };
  }, [checkoutOpen, panelOpen, tab, initData]);
  return (
    <QualityContext.Provider value={quality}>
      <div className="polar-light" aria-hidden="true">
        <Aurora
          colorStops={["#186fff", "#64e0ff", "#197cff"]}
          height={0.57}
          scale={2.6}
          blend={0.33}
          layers={quality === "full" ? 2 : 1}
          amplitude={2.25}
          speed={2.1}
          opacity={theme === "dark" ? 0.56 : 0.66}
          dpr={lite ? 0.48 : quality === "balanced" ? 0.7 : 1}
          fps={lite ? 18 : quality === "balanced" ? 30 : 60}
          paused={lite && (panelOpen || checkoutOpen)}
          intro={false}
          mouseInteraction={false}
        />
      </div>
      {view.phase === "loading" ? (
        <main className="app-shell skeleton-shell" aria-busy="true">
          <div className="skeleton skeleton-top" />
          <div className="skeleton skeleton-title" />
          <div className="skeleton skeleton-card" />
          <div className="skeleton skeleton-button" />
          <p className="sheet-note">Загружаем вашу подписку…</p>
        </main>
      ) : null}
      {view.phase === "error" ? (
        <main className="error-screen">
          <BrandMark />
          <p className="kicker">Remna VPN</p>
          <h1>{initData ? "Не удалось загрузить" : "Начните с Telegram"}</h1>
          <p>{view.message}</p>
          {initData ? (
            <Button
              className="primary-button"
              onClick={() => setAttempt((n) => n + 1)}
            >
              Попробовать снова <Glyph name="refresh" />
            </Button>
          ) : null}
        </main>
      ) : null}
      {view.phase === "ready" ? (
        <>
          <div className="app-shell">
            <header className="app-header">
              <a
                className="brand"
                href="#subscription"
                aria-label="Remna — подписка"
              >
                <BrandMark />
                <span>remna</span>
              </a>
              <div className="header-right">
                {view.demo ? <span className="preview-label">Демо</span> : null}
                <Button
                  className="avatar-button"
                  aria-label="Открыть профиль"
                  onClick={() => navigate("profile")}
                >
                  {view.data.user.name.slice(0, 1).toUpperCase()}
                </Button>
                <GlassMenu
                  aria-label="Быстрые действия"
                  icon={
                    <svg
                      viewBox="0 0 24 24"
                      fill="currentColor"
                      aria-hidden="true"
                    >
                      {[5, 12, 19].map((x) => (
                        <circle key={x} cx={x} cy={12} r={1.9} />
                      ))}
                    </svg>
                  }
                  width={238}
                  align="end"
                  items={[
                    ...(view.data.subscription?.url
                      ? [
                          {
                            label: "Скопировать ключ",
                            icon: <Glyph name="copy" />,
                            onSelect: () =>
                              void copyKey(view.data.subscription!.url),
                          },
                        ]
                      : []),
                    ...(view.data.subscription
                      ? [
                          {
                            label: "Мои устройства",
                            icon: <Glyph name="phone" />,
                            onSelect: () => openPanel("devices"),
                          },
                        ]
                      : []),
                    {
                      label: "Промокод",
                      icon: <Glyph name="receipt" />,
                      onSelect: () => openPanel("promo"),
                    },
                    {
                      label: theme === "dark" ? "Светлая тема" : "Тёмная тема",
                      icon: <Glyph name={theme === "dark" ? "sun" : "moon"} />,
                      onSelect: changeTheme,
                    },
                    {
                      label: "Помощь",
                      icon: <Glyph name="help" />,
                      onSelect: () => openPanel("help"),
                    },
                  ]}
                />
              </div>
            </header>
            <main
              key={tab}
              className={
                "page-content " +
                (!direction ? "" : direction > 0 ? "enter-next" : "enter-prev")
              }
              id="page-content"
            >
              {tab === "subscription" && (
                <Overview
                  data={view.data}
                  onPlan={renew}
                  onConnect={() => navigate("connect")}
                  onPanel={openPanel}
                />
              )}
              {tab === "plans" && (
                <Plans data={view.data} onSelect={openPlan} />
              )}
              {tab === "connect" && (
                <Connection
                  data={view.data}
                  onGuide={() => openPanel("guide")}
                  onPlan={() => navigate("plans")}
                />
              )}
              {tab === "profile" && (
                <Profile
                  onPanel={openPanel}
                  data={view.data}
                  theme={theme}
                  onTheme={changeTheme}
                  refreshing={refreshing}
                  onRefresh={() => {
                    if (!refreshing)
                      void refresh()
                        .then(() =>
                          toast.add({
                            title: "Данные обновлены",
                            type: "success",
                          }),
                        )
                        .catch((error) =>
                          toast.add({
                            title: friendlyError(error),
                            type: "error",
                          }),
                        );
                  }}
                  onHelp={() => openPanel("help")}
                />
              )}
            </main>
            <div className="nav-dock">
              <GlassNav
                aria-label="Основная навигация"
                activeIndex={index}
                items={navItems}
                intensity={lite ? 1 : quality === "balanced" ? 3 : 6}
                onChange={(i) => navigate(tabs[i].id)}
              />
            </div>
          </div>
          <Suspense fallback={null}>
            {selectedPlan ? (
              <CheckoutDrawer
                key={checkoutSession}
                plan={selectedPlan}
                data={view.data}
                demo={view.demo}
                open={checkoutOpen}
                onClose={() => setCheckoutOpen(false)}
                onRefresh={refresh}
              />
            ) : null}
            {panel &&
            panel !== "guide" &&
            panel !== "help" &&
            panel !== "details" ? (
              <Tools
                key={panelSession}
                panel={panel}
                open={panelOpen}
                demo={view.demo}
                onClose={() => setPanelOpen(false)}
                refresh={refresh}
              />
            ) : panel ? (
              <InfoDrawer
                key={panelSession}
                panel={panel}
                data={view.data}
                open={panelOpen}
                onClose={() => setPanelOpen(false)}
              />
            ) : null}
          </Suspense>
        </>
      ) : null}
      <Toaster theme={theme} position="top-center" visibleToasts={3} />
    </QualityContext.Provider>
  );
}
