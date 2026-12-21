import {
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type Ref,
} from "react";
import { QualityContext } from "./renderQuality";
import { Drawer } from "@base-ui/react/drawer";
import { Button } from "@/components/ui/button";
import {
  AnimatePresence,
  motion,
  useIsPresent,
  useReducedMotion,
} from "motion/react";
import { Glyph } from "./ui";
import { getTelegramWebApp } from "./telegram";

interface Props {
  open: boolean;
  onClose: () => void;
  title: string;
  description: string;
  pageKey: string;
  direction?: number;
  onBack?: () => void;
  busy?: boolean;
  children: ReactNode;
}

function DrawerPage({
  children,
  direction = 1,
  ref,
}: {
  children: ReactNode;
  direction?: number;
  ref: Ref<HTMLDivElement>;
}) {
  const present = useIsPresent();
  const reduce = useReducedMotion();
  const lite = useContext(QualityContext) === "lite";
  return (
    <motion.div
      ref={ref}
      className="drawer-page"
      inert={!present}
      aria-hidden={!present || undefined}
      initial={{
        opacity: 0,
        x: reduce ? 0 : direction * (lite ? 12 : 28),
      }}
      animate={{ opacity: 1, x: 0 }}
      variants={{
        leave: (d: number) => ({
          opacity: 0,
          x: reduce ? 0 : d * (lite ? -8 : -20),
        }),
      }}
      exit="leave"
      transition={{
        opacity: { duration: reduce ? 0.08 : 0.14 },
        x: {
          type: "spring",
          stiffness: lite ? 580 : 460,
          damping: 36,
          mass: 0.82,
        },
      }}
    >
      {children}
    </motion.div>
  );
}

// One measured surface, multiple pages: content never scales with the shell.
// The small height transition is intentional for the Family-style drawer.
function DrawerPages({
  pageKey,
  direction,
  children,
}: Pick<Props, "pageKey" | "direction" | "children">) {
  const reduce = useReducedMotion();
  const lite = useContext(QualityContext) === "lite";
  const content = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number>();
  useLayoutEffect(() => {
    const element = content.current;
    if (!element) return;
    const observer = new ResizeObserver(() =>
      setHeight(element.getBoundingClientRect().height),
    );
    setHeight(element.getBoundingClientRect().height);
    observer.observe(element);
    return () => observer.disconnect();
  }, [pageKey]);
  return (
    <motion.div
      className="drawer-measure"
      animate={{ height: height ?? "auto" }}
      transition={
        reduce
          ? { duration: 0 }
          : {
              type: "spring",
              stiffness: lite ? 620 : 450,
              damping: 42,
              mass: 0.92,
            }
      }
    >
      <AnimatePresence initial={false} mode="popLayout" custom={direction}>
        <DrawerPage key={pageKey} ref={content} direction={direction}>
          {children}
        </DrawerPage>
      </AnimatePresence>
    </motion.div>
  );
}

export function FamilyDrawer({
  open,
  onClose,
  title,
  description,
  onBack,
  children,
  pageKey,
  direction = 1,
  busy = false,
}: Props) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const app = getTelegramWebApp();
    if (!open || !app?.initData || !app.BackButton) return;
    const back = () => {
      if (!busy) (onBack ?? onClose)();
    };
    app.BackButton.show();
    app.BackButton.onClick(back);
    return () => {
      app.BackButton?.offClick(back);
    };
  }, [open, busy, onBack, onClose]);
  useLayoutEffect(() => {
    if (open) heading.current?.focus({ preventScroll: true });
  }, [pageKey, open]);
  return (
    <Drawer.Root
      open={open}
      onOpenChange={(next, event) => {
        if (busy) event.cancel();
        else if (!next) onClose();
      }}
      swipeDirection="down"
    >
      <Drawer.Portal>
        <Drawer.Backdrop className="drawer-backdrop" />
        <Drawer.Viewport className="drawer-viewport">
          <Drawer.Popup className="family-drawer" initialFocus={heading}>
            <div className="drawer-grip" aria-hidden="true">
              <span />
            </div>
            <header className="drawer-header">
              {onBack ? (
                <Button
                  className="round-button"
                  aria-label="Назад"
                  disabled={busy}
                  onClick={onBack}
                >
                  <Glyph name="back" />
                </Button>
              ) : (
                <span className="drawer-symbol">
                  <Glyph name="receipt" />
                </span>
              )}
              <div>
                <Drawer.Title ref={heading} tabIndex={-1}>
                  {title}
                </Drawer.Title>
                <Drawer.Description>{description}</Drawer.Description>
              </div>
              <Drawer.Close
                render={<Button className="round-button" />}
                aria-label="Закрыть"
                disabled={busy}
              >
                <Glyph name="close" />
              </Drawer.Close>
            </header>
            <Drawer.Content className="drawer-scroll">
              <DrawerPages pageKey={pageKey} direction={direction}>
                {children}
              </DrawerPages>
            </Drawer.Content>
          </Drawer.Popup>
        </Drawer.Viewport>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
