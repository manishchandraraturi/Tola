"use client";

import * as React from "react";
import {
  LayoutDashboard,
  ScrollText,
  PenLine,
  Users,
  Bot,
  BookLock,
  Globe,
  RotateCcw,
  Smartphone,
  MessageSquare,
  Menu,
  ChevronRight,
  ChevronDown,
  Mic,
  Bell,
  Scale,
  Receipt,
  LogOut,
  FileText,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  XAxis,
  YAxis,
} from "recharts";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import {
  SketchBox,
  SketchButton,
  Takeaway,
  SectionTitle,
  GoldBar,
  DueChip,
  Kicker,
} from "./sketch";
import {
  SlipsPanel,
  IssuePanel,
  ScribeDraft,
  CustomerShareButtons,
  customerStatusPath,
} from "./slips";
import { VoiceScribeCard } from "./voice-scribe";
import { ScalePhotoCard } from "./scale-photo";
import { OfflineBanner } from "./offline-banner";
import { GoldieAvatar, GoldieWidget, type GoldieAction } from "./goldie";
import { OFFLINE_SYNCED_EVENT } from "@/lib/config";
import {
  fmtDate,
  fmtDateTime,
  fmtRupees,
  type StateResponse,
  type AgentRunRow,
  type SlipRow,
  type SlipStatus,
  type WatcherAlert,
} from "./types";
import { useToast } from "@/hooks/use-toast";
import { LanguageSwitcher, useTranslation } from "./language-switcher";
import type { TranslationKey } from "@/lib/i18n";

type Tab = "overview" | "slips" | "issue" | "karigars" | "agents" | "messages" | "ledger";

type TabItem = {
  id: Tab;
  labelKey: TranslationKey;
  shortLabelKey?: TranslationKey;
  icon: React.ReactNode;
};

/** Always visible in the desktop nav bar & mobile bottom bar. */
const PRIMARY_TABS: TabItem[] = [
  { id: "overview", labelKey: "nav.overview", icon: <LayoutDashboard className="h-5 w-5 sm:h-5 sm:w-5" /> },
  { id: "slips", labelKey: "nav.slips", icon: <ScrollText className="h-5 w-5 sm:h-5 sm:w-5" /> },
  { id: "issue", labelKey: "nav.issue", shortLabelKey: "nav.issueShort", icon: <PenLine className="h-5 w-5 sm:h-5 sm:w-5" /> },
  { id: "karigars", labelKey: "nav.karigars", icon: <Users className="h-5 w-5 sm:h-5 sm:w-5" /> },
];

/** Secondary screens live in the more-options drawer. */
const MORE_TABS: TabItem[] = [
  { id: "ledger", labelKey: "nav.ledger", icon: <BookLock className="h-5 w-5" /> },
  { id: "agents", labelKey: "nav.agents", icon: <Bot className="h-5 w-5" /> },
  { id: "messages", labelKey: "nav.messages", icon: <MessageSquare className="h-5 w-5" /> },
];

// P12-05: every ledger row shows its kind as a translated badge.
const LEDGER_TAG_KEYS: Record<string, TranslationKey> = {
  ISSUE: "ledger.tag.issue",
  TAP: "ledger.tag.tap",
  RETURN: "ledger.tag.return",
  APPROVE: "ledger.tag.approve",
  SETTLE: "ledger.tag.settle",
  FLAG: "ledger.tag.flag",
  CLOCK: "ledger.tag.clock",
  DISPUTE: "ledger.tag.dispute",
  RESOLVE: "ledger.tag.resolve",
  PROPOSE: "ledger.tag.propose",
  ACCEPT: "ledger.tag.accept",
  DECLINE: "ledger.tag.decline",
  PAY: "ledger.tag.pay",
  PAID: "ledger.tag.paid",
  SCRAP_ACKNOWLEDGED: "ledger.tag.scrap_acknowledged",
  REFINER_RECOVERY: "ledger.tag.refiner_recovery",
};

function ledgerTag(kind: string, t: (key: TranslationKey) => string) {
  const key = LEDGER_TAG_KEYS[kind];
  return key ? t(key) : kind;
}

const KIND_TONE: Record<string, { bg: string; line: string }> = {
  ISSUE: { bg: "var(--blue-fill)", line: "var(--blue-line)" },
  TAP: { bg: "var(--marker-yellow-soft)", line: "#B99420" },
  RETURN: { bg: "var(--orange-fill)", line: "var(--orange-line)" },
  APPROVE: { bg: "var(--green-fill)", line: "var(--green-line)" },
  SETTLE: { bg: "var(--green-fill)", line: "var(--green-line)" },
  FLAG: { bg: "var(--salmon-fill)", line: "var(--salmon-line)" },
  CLOCK: { bg: "var(--blue-fill)", line: "var(--blue-line)" },
  DISPUTE: { bg: "var(--salmon-fill)", line: "var(--marker-red)" },
  RESOLVE: { bg: "var(--green-fill)", line: "var(--green-line)" },
  PROPOSE: { bg: "var(--blue-fill)", line: "var(--blue-line)" },
  ACCEPT: { bg: "var(--green-fill)", line: "var(--green-line)" },
  DECLINE: { bg: "var(--orange-fill)", line: "var(--orange-line)" },
};

// Fair-wastage v2 levels → sketch chip tones.
function monthShort(month: string) {
  const [year, m] = month.split("-").map(Number);
  return new Date(year, (m ?? 1) - 1, 1).toLocaleDateString("en-IN", { month: "short" });
}

const FAIR_TONE: Record<string, { bg: string; line: string }> = {
  ok: { bg: "var(--green-fill)", line: "var(--green-line)" },
  light: { bg: "var(--blue-fill)", line: "var(--blue-line)" },
  heavy: { bg: "var(--orange-fill)", line: "var(--orange-line)" },
  odd: { bg: "var(--salmon-fill)", line: "var(--salmon-line)" },
  "no-history": { bg: "var(--gray-fill)", line: "var(--gray-line)" },
};

export default function Dashboard({
  onExit,
  onOpenKarigar,
  onLogout,
}: {
  onExit: () => void;
  onOpenKarigar: () => void;
  onLogout: () => void;
}) {
  const { toast } = useToast();
  const { t } = useTranslation();
  const [tab, setTab] = React.useState<Tab>("overview");
  const [slipFilter, setSlipFilter] = React.useState<"ALL" | SlipStatus | "NEEDS" | "DUE">("ALL");
  const [state, setState] = React.useState<StateResponse | null>(null);
  const [selectedSlipId, setSelectedSlipId] = React.useState<string | null>(null);
  const [prefill, setPrefill] = React.useState<ScribeDraft | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [resetOpen, setResetOpen] = React.useState(false);
  const [resetWord, setResetWord] = React.useState("");
  const [resetBusy, setResetBusy] = React.useState(false);
  const [moreOpen, setMoreOpen] = React.useState(false);
  const [moreReportsOpen, setMoreReportsOpen] = React.useState(false);
  // P12-04: Goldie jumps straight to the agent she was asked about.
  const [goldieAction, setGoldieAction] = React.useState<GoldieAction | null>(null);

  const refresh = React.useCallback(async () => {
    try {
      const res = await fetch("/api/state", { cache: "no-store" });
      const data: StateResponse = await res.json();
      setState(data);
      return data;
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    refresh();
  }, [refresh]);

  // A queue flush after reconnect changes the ledger; pull the fresh state.
  React.useEffect(() => {
    const onSynced = () => {
      void refresh();
    };
    window.addEventListener(OFFLINE_SYNCED_EVENT, onSynced);
    return () => window.removeEventListener(OFFLINE_SYNCED_EVENT, onSynced);
  }, [refresh]);

  // P10-07: a reset now needs a typed confirmation and a deployment-level flag.
  // The word goes in the body; the shop comes from the session, never from here.
  async function reseed() {
    if (resetWord !== "RESET") return;
    setResetBusy(true);
    try {
      const res = await fetch("/api/seed", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ confirm: "RESET" }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        toast({
          title: t("reset.refused"),
          description: data.error ?? t("reset.failedHint"),
        });
        return;
      }
      setResetOpen(false);
      setResetWord("");
      setSelectedSlipId(null);
      await refresh();
      toast({ title: t("reset.done"), description: t("reset.doneHint") });
    } finally {
      setResetBusy(false);
    }
  }

  if (loading && !state) {
    return (
      <div className="paper-bg flex min-h-screen items-center justify-center font-hand">
        <div className="flex flex-col items-center gap-4">
          <GoldBar label="1 TOLA" className="tola-float h-16 w-32" />
          <p className="font-sketch text-xl font-bold text-ink">{t("app.loading")}</p>
        </div>
      </div>
    );
  }
  if (!state) return null;

  const selectedSlip = state.slips.find((s) => s.id === selectedSlipId) ?? null;

  return (
    <div className="paper-bg flex min-h-screen flex-col pb-20 font-hand sm:pb-0">
      {/* ---------- header: logo, shop name, More ---------- */}
      <header className="sticky top-0 z-40 border-b-[2.5px] border-ink bg-paper/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-2.5">
          <button
            onClick={onExit}
            className="flex min-h-12 shrink-0 items-center gap-2"
            title={t("shell.backToWebsite")}
          >
            <GoldBar label="1 TOLA" className="h-7 w-12" />
            <span className="font-sketch text-2xl font-bold text-ink">Tola</span>
          </button>
          <div className="flex min-w-0 flex-col leading-tight">
            <span className="truncate font-sketch text-base font-bold text-ink">{state.jeweller.name}</span>
            <span className="hidden font-hand text-xs text-ink-soft sm:inline">
              {state.jeweller.city} · {t("dash.karigarCount", { count: state.karigars.length })}
            </span>
          </div>
          <button
            onClick={() => setMoreOpen(true)}
            aria-haspopup="dialog"
            title={t("shell.moreOptions")}
            className={`ml-auto flex min-h-12 shrink-0 items-center gap-2 border-[2.5px] px-4 py-2 font-sketch text-base font-bold transition-all sketch-c ${
              MORE_TABS.some((item) => item.id === tab)
                ? "border-ink bg-[var(--marker-yellow)] text-ink"
                : "border-ink bg-white text-ink hover:bg-[var(--marker-yellow-soft)]"
            }`}
          >
            <Menu className="h-5 w-5" aria-hidden="true" />
            <span className="sm:hidden">{t("nav.moreShort")}</span>
            <span className="hidden sm:inline">{t("shell.moreOptions")}</span>
          </button>
        </div>

        {/* Desktop tabs: four primary sections */}
        <nav aria-label={t("shell.sections")} className="hidden border-t-2 border-dashed border-ink-soft/40 sm:block">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-2 px-4 py-2.5">
            {PRIMARY_TABS.map((tabItem) => {
              const isGiveGold = tabItem.id === "issue";
              const active = tab === tabItem.id;
              return (
                <button
                  key={tabItem.id}
                  onClick={() => setTab(tabItem.id)}
                  className={`flex min-h-12 shrink-0 items-center gap-2 border-[2.5px] px-4 py-2 font-sketch text-base font-bold transition-all sketch-c ${
                    active
                      ? "border-ink bg-[var(--marker-yellow)] text-ink"
                      : isGiveGold
                        ? "border-ink bg-[var(--gold)] text-ink hover:-translate-y-0.5"
                        : "border-ink-soft/60 bg-white text-ink-soft hover:border-ink hover:text-ink"
                  }`}
                >
                  {tabItem.icon}
                  {t(tabItem.labelKey)}
                </button>
              );
            })}
          </div>
        </nav>
      </header>

      {/* Mobile fixed bottom bar: 4 tabs, big icons, 1-word labels, Give gold highlighted */}
      <nav
        aria-label={t("shell.sections")}
        className="fixed inset-x-0 bottom-0 z-40 border-t-[2.5px] border-ink bg-paper/95 backdrop-blur-sm sm:hidden"
      >
        <div className="grid grid-cols-4 gap-1 px-2 py-1.5">
          {PRIMARY_TABS.map((tabItem) => {
            const isGiveGold = tabItem.id === "issue";
            const active = tab === tabItem.id;
            return (
              <button
                key={tabItem.id}
                onClick={() => setTab(tabItem.id)}
                className={`flex min-h-12 flex-col items-center justify-center gap-0.5 px-1 py-1 font-sketch text-xs font-bold transition-all sketch-c ${
                  active
                    ? "border-[2px] border-ink bg-[var(--marker-yellow)] text-ink"
                    : isGiveGold
                      ? "border-[2px] border-ink bg-[var(--gold)] text-ink"
                      : "text-ink-soft"
                }`}
              >
                <span className="[&>svg]:h-6 [&>svg]:w-6">{tabItem.icon}</span>
                <span className="leading-none">{t(tabItem.shortLabelKey ?? tabItem.labelKey)}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Secondary screens, reports, language, account & customer links live in More. */}
      <Sheet open={moreOpen} onOpenChange={setMoreOpen}>
        <SheetContent
          side="left"
          className="w-full max-w-md overflow-y-auto border-r-[3px] border-ink bg-paper p-0 font-hand"
        >
          <SheetHeader className="border-b-2 border-dashed border-ink-soft/50 px-6 pb-5 pt-14">
            <SheetTitle className="font-sketch text-2xl font-bold text-ink">
              {t("shell.moreOptions")}
            </SheetTitle>
            <p className="font-hand text-base text-ink-soft">
              {state.jeweller.name} · {t("shell.sections")}
            </p>
          </SheetHeader>

          <div className="flex flex-col gap-3 px-6 py-5">
            {MORE_TABS.map((item) => (
              <button
                key={item.id}
                onClick={() => {
                  setTab(item.id);
                  setMoreOpen(false);
                }}
                className={`flex min-h-12 w-full items-center gap-3 border-[2.5px] px-4 py-2.5 text-left font-sketch text-lg font-bold transition-all sketch-c ${
                  tab === item.id
                    ? "border-ink bg-[var(--marker-yellow)] text-ink"
                    : "border-ink-soft/60 bg-white text-ink hover:border-ink"
                }`}
              >
                {item.icon}
                {t(item.labelKey)}
                <ChevronRight className="ml-auto h-5 w-5 opacity-60" aria-hidden="true" />
              </button>
            ))}

            {/* Reports inside More */}
            <div className="border-[2.5px] border-ink-soft/60 bg-white sketch-c">
              <button
                type="button"
                onClick={() => setMoreReportsOpen((v) => !v)}
                aria-expanded={moreReportsOpen}
                className="flex min-h-12 w-full items-center gap-3 px-4 py-2.5 text-left font-sketch text-lg font-bold text-ink"
              >
                <FileText className="h-5 w-5" />
                {t("home.reports")}
                <ChevronDown
                  className={`ml-auto h-5 w-5 opacity-60 transition-transform ${moreReportsOpen ? "rotate-180" : ""}`}
                  aria-hidden="true"
                />
              </button>
              {moreReportsOpen && (
                <div className="space-y-2 border-t-2 border-dashed border-ink-soft/40 px-4 py-3">
                  <a
                    href="/audit/export"
                    target="_blank"
                    rel="noreferrer"
                    className="block font-hand text-base text-[var(--blue-ink)] underline"
                  >
                    {t("impact.auditPrint")}
                  </a>
                  <a
                    href="/api/audit/export"
                    className="block font-hand text-base text-[var(--blue-ink)] underline"
                  >
                    {t("impact.downloadCsv")}
                  </a>
                  {state.karigars.map((k) => (
                    <a
                      key={k.id}
                      href={`/statement/karigar/${k.id}`}
                      target="_blank"
                      rel="noreferrer"
                      className="block font-hand text-base text-[var(--blue-ink)] underline"
                    >
                      {k.name}
                    </a>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Language & account actions inside More */}
          <div className="space-y-3 border-t-2 border-dashed border-ink-soft/50 px-6 py-5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-sketch text-base font-bold text-ink">{t("lang.switch")}</span>
              <LanguageSwitcher />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => {
                  setMoreOpen(false);
                  onOpenKarigar();
                }}
                className="flex min-h-12 items-center justify-center gap-1.5 border-[2.5px] border-ink bg-white px-3 py-2 font-sketch text-sm font-bold text-ink sketch-c"
              >
                <Smartphone className="h-4 w-4" />
                {t("action.karigarPhone")}
              </button>
              <button
                onClick={() => {
                  setMoreOpen(false);
                  onExit();
                }}
                className="flex min-h-12 items-center justify-center gap-1.5 border-[2.5px] border-ink-soft bg-white px-3 py-2 font-sketch text-sm font-bold text-ink-soft sketch-c"
              >
                <Globe className="h-4 w-4" />
                {t("action.website")}
              </button>
              <button
                onClick={() => {
                  setMoreOpen(false);
                  setResetWord("");
                  setResetOpen(true);
                }}
                className="flex min-h-12 items-center justify-center gap-1.5 border-[2.5px] border-ink bg-[var(--marker-yellow)] px-3 py-2 font-sketch text-sm font-bold text-ink sketch-c"
              >
                <RotateCcw className="h-4 w-4" />
                {t("action.resetDemo")}
              </button>
              <button
                onClick={() => {
                  setMoreOpen(false);
                  onLogout();
                }}
                className="flex min-h-12 items-center justify-center gap-1.5 border-[2.5px] border-ink bg-[var(--paper-deep)] px-3 py-2 font-sketch text-sm font-bold text-ink sketch-c"
              >
                <LogOut className="h-4 w-4" />
                {t("action.logout")}
              </button>
            </div>
          </div>

          {/* Customer status links moved out of Overview (P12-03). */}
          <div className="border-t-2 border-dashed border-ink-soft/50 px-6 py-6">
            <div className="flex flex-wrap items-center gap-2">
              <p className="font-sketch text-xl font-bold text-ink">{t("customers.title")}</p>
              <span
                className="stamp ml-auto"
                style={{ background: "#fff", border: "2px solid var(--ink)", color: "var(--ink)" }}
              >
                {t("customers.badge")}
              </span>
            </div>
            <p className="mt-2 font-hand text-base leading-snug text-ink-soft">
              {t("customers.body")}
            </p>
            <div className="mt-4 grid gap-3">
              {state.slips
                .filter((s) => s.publicToken)
                .slice(0, 6)
                .map((s) => (
                  <div
                    key={s.id}
                    className="border-[2px] border-dashed border-ink-soft/50 bg-white px-4 py-3 sketch-c"
                  >
                    <div className="flex flex-wrap items-baseline gap-2">
                      <span className="font-sketch font-bold text-ink">#{s.number}</span>
                      <span className="font-hand text-base text-ink">
                        {s.customerName ?? t("customers.none")}
                      </span>
                      <a
                        href={customerStatusPath(s.publicToken as string)}
                        target="_blank"
                        rel="noreferrer"
                        className="ml-auto font-hand text-base text-[var(--blue-ink)] underline"
                      >
                        {t("customers.open")}
                      </a>
                    </div>
                    <div className="mt-2">
                      <CustomerShareButtons
                        token={s.publicToken as string}
                        slipNumber={s.number}
                        customerName={s.customerName}
                        customerPhone={s.customerPhone}
                      />
                    </div>
                  </div>
                ))}
            </div>
          </div>
        </SheetContent>
      </Sheet>

      {/* P10-07: destructive, shop-scoped, and it asks for the word RESET. */}
      {resetOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 px-4">
          <div className="w-full max-w-md border-[2.5px] border-ink bg-paper p-5 sketch-c">
            <h2 className="font-sketch text-xl font-bold text-ink">{t("reset.title")}</h2>
            <p className="mt-1 font-hand text-sm leading-snug text-ink-soft">
              {t("reset.body", { shop: state.jeweller.name })}
            </p>
            <label
              className="mt-4 block font-sketch text-sm font-bold text-ink"
              htmlFor="reset-confirm"
            >
              {t("reset.typeWord")}
            </label>
            <input
              id="reset-confirm"
              value={resetWord}
              onChange={(e) => setResetWord(e.target.value)}
              autoComplete="off"
              spellCheck={false}
              placeholder="RESET"
              className="mt-1 w-full border-[2.5px] border-ink bg-white px-3 py-2 font-mono text-base text-ink"
            />
            <div className="mt-4 flex justify-end gap-2">
              <SketchButton
                tone="paper"
                onClick={() => {
                  setResetOpen(false);
                  setResetWord("");
                }}
                className="min-h-12"
              >
                {t("reset.cancel")}
              </SketchButton>
              <SketchButton
                tone="yellow"
                onClick={reseed}
                disabled={resetWord !== "RESET" || resetBusy}
                className="min-h-12 disabled:opacity-50"
              >
                {resetBusy ? t("reset.busy") : t("action.resetDemo")}
              </SketchButton>
            </div>
          </div>
        </div>
      )}

      <OfflineBanner />

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-10 sm:px-6">
        {tab === "overview" && <Overview state={state} onSelectSlip={(id) => { setSelectedSlipId(id); setTab("slips"); }} onIssue={() => setTab("issue")} onOpenJobs={(f) => { setSlipFilter(f === "needs" ? "NEEDS" : "DUE"); setTab("slips"); }} />}
        {tab === "slips" && (
          <SlipsPanel
            slips={state.slips}
            selectedId={selectedSlipId}
            onSelect={setSelectedSlipId}
            onRefresh={refresh}
            defaultFilter={slipFilter}
            onGiveGold={() => setTab("issue")}
          />
        )}
        {tab === "issue" && (
          <IssuePanel
            karigars={state.karigars}
            prefill={prefill}
            onRefresh={refresh}
            onCreated={(slip) => {
              setSelectedSlipId(slip.id);
              setTab("slips");
              refresh();
            }}
          />
        )}
        {tab === "karigars" && <Karigars state={state} onRefresh={refresh} />}
        {tab === "agents" && (
          <Agents
            key={goldieAction ?? "agents"}
            state={state}
            initialOpen={goldieAction === "reminder" ? "watcher" : goldieAction === "wastage" ? "fair" : null}
            initialLogsOpen={goldieAction === "logs"}
            onPrefill={(d) => { setPrefill({ ...(d ?? {}) }); setTab("issue"); }}
            onSelectSlipByNumber={(n) => { const id = state.slips.find((s) => s.number === n)?.id; if (id) { setSelectedSlipId(id); setTab("slips"); } }}
            onRefresh={refresh}
          />
        )}
        {tab === "messages" && <Messages state={state} onRefresh={refresh} />}
        {tab === "ledger" && <Ledger state={state} />}
      </main>

      {/* P12-04: Goldie floats over every dashboard screen. */}
      <GoldieWidget
        onAction={(action) => {
          setGoldieAction(action);
          setTab("agents");
        }}
      />

      <footer className="mt-auto border-t-[2.5px] border-ink bg-[var(--paper-deep)]">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-3">
          <p className="font-hand text-sm text-ink-soft">{t("shell.footer")}</p>
          <Kicker>{t("shell.problem")}</Kicker>
        </div>
      </footer>
    </div>
  );
}

/* ================= Overview ================= */

import { HomeTile } from "./home-tiles";

function Overview({
  state,
  onSelectSlip,
  onIssue,
  onOpenJobs,
}: {
  state: StateResponse;
  onSelectSlip: (id: string) => void;
  onIssue: () => void;
  onOpenJobs: (filter: "needs" | "due") => void;
}) {
  const { t } = useTranslation();
  const { stats } = state;
  const [showStrip, setShowStrip] = React.useState(() => {
    try {
      return !localStorage.getItem("tola.home.strip.dismissed");
    } catch {
      return true;
    }
  });
  const [reportsOpen, setReportsOpen] = React.useState(false);

  const dismissStrip = () => {
    setShowStrip(false);
    try {
      localStorage.setItem("tola.home.strip.dismissed", "1");
    } catch {
      // ignore
    }
  };

  const needsYouSlips = state.slips.filter(
    (s) =>
      s.status === "RETURNED" ||
      s.wastageProposalStatus === "PENDING" ||
      (s.status === "SETTLED" && s.payment !== null && s.payment.status !== "PAID")
  );

  const buttonFor = (s: SlipRow) => {
    if (s.wastageProposalStatus === "PENDING") return t("home.answerOffer");
    if (s.status === "RETURNED") return t("home.checkReturn");
    if (s.status === "SETTLED") return t("home.payNow");
    return t("home.approve");
  };

  const statusWord = (s: SlipRow) => t(`status.${s.status.toLowerCase()}` as any) ?? s.status;

  // Donut data in grams.
  const withKarigars = stats.goldOut;
  const backWaiting = state.slips
    .filter((s) => s.status === "RETURNED")
    .reduce((a, s) => a + s.weightGrams, 0);
  const now = new Date();
  const paidDone = state.slips
    .filter(
      (s) =>
        s.status === "SETTLED" &&
        new Date(s.createdAt).getFullYear() === now.getFullYear() &&
        new Date(s.createdAt).getMonth() === now.getMonth()
    )
    .reduce((a, s) => a + s.weightGrams, 0);
  const donutData = [
    { name: t("home.withKarigars"), value: withKarigars, fill: "var(--gold)" },
    { name: t("home.backWaiting"), value: backWaiting, fill: "var(--orange)" },
    { name: t("home.paidDone"), value: paidDone, fill: "var(--green)" },
  ];
  const donutTotal = donutData.reduce((a, d) => a + d.value, 0);

  const steps = [
    { doodle: "bar_s", label: t("home.stepGive") },
    { doodle: "phone", label: t("home.stepConfirm") },
    { doodle: "scale_s", label: t("home.stepCheck") },
    { doodle: "coins", label: t("home.stepPay") },
  ];

  return (
    <div className="space-y-6">
      {/* Greeting */}
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <p className="font-sketch text-2xl font-bold text-ink">
            {t("home.greeting", { name: state.jeweller.name })}
          </p>
          <p className="font-hand text-base text-ink-soft">
            {new Date().toLocaleDateString()}
          </p>
        </div>
      </div>

      {/* First-time strip */}
      {showStrip && (
        <SketchBox tone="paper" variant="a" className="p-4">
          <div className="flex items-center justify-between gap-2">
            <p className="font-sketch text-base font-bold text-ink">{t("home.howTola")}</p>
            <button
              type="button"
              onClick={dismissStrip}
              className="min-h-8 min-w-8 font-sketch text-lg text-ink-soft"
              aria-label="dismiss"
            >
              ×
            </button>
          </div>
          <div className="mt-3 grid grid-cols-4 gap-2 text-center">
            {steps.map((s, i) => (
              <div key={i} className="flex flex-col items-center gap-1">
                <img src={`/doodles/${s.doodle}.png`} alt="" className="h-12 w-12 object-contain" />
                <p className="font-hand text-xs font-bold text-ink">{s.label}</p>
                {i < steps.length - 1 && (
                  <span className="absolute translate-x-12 font-sketch text-ink-soft" aria-hidden="true">
                    →
                  </span>
                )}
              </div>
            ))}
          </div>
        </SketchBox>
      )}

      {/* Three tiles */}
      <div className="grid gap-3 sm:grid-cols-3">
        <HomeTile
          doodle="calendar"
          label={t("home.tileNeeds")}
          value={needsYouSlips.length}
          tone="orange"
          onClick={() => onOpenJobs("needs")}
        />
        <HomeTile
          doodle="bar_s"
          label={t("home.tileGold")}
          value={`${stats.goldOut.toFixed(0)}g`}
          tone="gold"
          onClick={() => onOpenJobs("due")}
        />
        <HomeTile
          doodle="clock"
          label={t("home.tileDue")}
          value={stats.dueSoon}
          tone={stats.dueSoon > 0 ? "red" : "gold"}
          onClick={() => onOpenJobs("due")}
        />
      </div>

      {/* Give gold button */}
      <SketchButton tone="yellow" className="w-full min-h-14" onClick={onIssue}>
        <span className="inline-flex items-center gap-2">
          <img src="/doodles/bar_tola.png" alt="" className="h-8 w-8 object-contain" />
          {t("home.giveGold")}
        </span>
      </SketchButton>

      {/* Needs your tap */}
      <div className="space-y-3">
        <p className="font-sketch text-xl font-bold text-ink">{t("home.needsTap")}</p>
        {needsYouSlips.length === 0 && (
          <p className="font-hand text-base text-ink-soft">{t("watcher.quiet")}</p>
        )}
        {needsYouSlips.slice(0, 3).map((s) => (
          <SketchBox key={s.id} tone="paper" variant="a" className="p-4">
            <div className="flex flex-wrap items-center gap-2">
              <p className="font-sketch text-lg font-bold text-ink">{s.karigarName}</p>
              <span className="stamp" style={{ background: "var(--gray-fill)", border: "2px solid var(--ink)", color: "var(--ink)" }}>
                {statusWord(s)}
              </span>
              <span className="ml-auto font-hand text-sm text-ink-soft">{s.job}</span>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <span className="font-hand text-sm text-ink-soft">
                {t("slips.due")} {fmtDate(s.dueDate, false)}
              </span>
              <SketchButton tone="yellow" className="ml-auto min-h-12" onClick={() => onSelectSlip(s.id)}>
                {buttonFor(s)}
              </SketchButton>
            </div>
          </SketchBox>
        ))}
        {needsYouSlips.length > 3 && (
          <button
            type="button"
            onClick={() => onOpenJobs("needs")}
            className="font-hand text-sm text-[var(--blue-ink)] underline"
          >
            {t("home.seeAll")}
          </button>
        )}
      </div>

      {/* Donut */}
      <SketchBox tone="white" variant="b" className="p-4">
        <p className="font-sketch text-xl font-bold text-ink">{t("home.whereGold")}</p>
        <div className="mt-3 flex flex-col items-center gap-3 sm:flex-row">
          <ChartContainer config={{}} className="mx-auto aspect-square h-48 w-48">
            <PieChart>
              <Pie
                data={donutData}
                dataKey="value"
                nameKey="name"
                innerRadius={48}
                outerRadius={72}
                paddingAngle={2}
              >
                {donutData.map((d, i) => (
                  <Cell key={i} fill={d.fill} />
                ))}
              </Pie>
              <text x="50%" y="50%" textAnchor="middle" dominantBaseline="middle" className="font-sketch text-lg font-bold fill-ink">
                {donutTotal.toFixed(0)}g
              </text>
            </PieChart>
          </ChartContainer>
          <div className="flex flex-col gap-2">
            {donutData.map((d, i) => (
              <div key={i} className="flex items-center gap-2">
                <span className="h-3 w-3 rounded-full" style={{ background: d.fill }} />
                <img
                  src={`/doodles/${i === 0 ? "bar_s" : i === 1 ? "calendar" : "coins"}.png`}
                  alt=""
                  className="h-6 w-6 object-contain"
                />
                <span className="font-hand text-sm text-ink">
                  {d.name} · {d.value.toFixed(0)}g
                </span>
              </div>
            ))}
          </div>
        </div>
      </SketchBox>

      {/* Quiet facts */}
      <div className="flex flex-wrap items-center gap-4">
        <div className="border-[2px] border-ink-soft/50 bg-white px-4 py-3 sketch-c">
          <p className="font-sketch text-3xl font-bold text-ink">{stats.onTimeDeliveryPct.toFixed(0)}%</p>
          <p className="font-hand text-sm text-ink-soft">{t("home.onTime")}</p>
        </div>
        <div className="border-[2px] border-ink-soft/50 bg-white px-4 py-3 sketch-c">
          <p className="font-sketch text-3xl font-bold text-ink">{stats.avgPayDays.toFixed(1)}</p>
          <p className="font-hand text-sm text-ink-soft">{t("home.avgDays")}</p>
        </div>
        {stats.disputes > 0 && (
          <span className="stamp" style={{ background: "var(--salmon-fill)", border: "2px solid var(--marker-red)", color: "var(--ink)" }}>
            {stats.disputes} disputes
          </span>
        )}
      </div>

      {/* Reports accordion */}
      <details className="border-[2.5px] border-ink bg-white sketch-c">
        <summary
          className="cursor-pointer px-4 py-3 font-sketch text-base font-bold text-ink"
          onClick={(e) => {
            e.preventDefault();
            setReportsOpen((v) => !v);
          }}
        >
          {t("home.reports")}
        </summary>
        {reportsOpen && (
          <div className="border-t-2 border-dashed border-ink-soft/40 px-4 py-3 space-y-2">
            <a
              href="/audit/export"
              target="_blank"
              rel="noreferrer"
              className="block font-hand text-sm text-[var(--blue-ink)] underline"
            >
              {t("impact.auditPrint")}
            </a>
            <a
              href="/api/audit/export"
              className="block font-hand text-sm text-[var(--blue-ink)] underline"
            >
              {t("impact.downloadCsv")}
            </a>
            {state.karigars.map((k) => (
              <a
                key={k.id}
                href={`/statement/karigar/${k.id}`}
                target="_blank"
                rel="noreferrer"
                className="block font-hand text-sm text-[var(--blue-ink)] underline"
              >
                {k.name}
              </a>
            ))}
          </div>
        )}
      </details>
    </div>
  );
}

function AlertRow({ alert, onClick }: { alert: WatcherAlert; onClick: () => void }) {
  const tone = {
    "wedding-soon": { bg: "var(--salmon-fill)", line: "var(--salmon-line)" },
    urgent: { bg: "var(--marker-yellow)", line: "#B99420" },
    overdue: { bg: "var(--salmon-fill)", line: "var(--salmon-line)" },
    info: { bg: "var(--blue-fill)", line: "var(--blue-line)" },
  }[alert.level];
  return (
    <button onClick={onClick} className="block w-full text-left">
      <div
        className="flex items-start gap-3 border-[2px] px-3 py-2 sketch-c transition-transform hover:-translate-y-0.5"
        style={{ background: tone.bg, borderColor: tone.line }}
      >
        <DueChip
          day={fmtDate(alert.dueDate, false)}
          month={new Date(alert.dueDate).toLocaleDateString("en-IN", { month: "short" }).toUpperCase()}
          className="mt-0.5 scale-90"
        />
        <p className="flex-1 font-hand text-base leading-snug text-ink sm:text-lg">{alert.message}</p>
      </div>
    </button>
  );
}

/* ================= Karigars ================= */

function Karigars({ state, onRefresh }: { state: StateResponse; onRefresh: () => void }) {
  const { toast } = useToast();
  const { t } = useTranslation();
  const [open, setOpen] = React.useState(false);
  const [name, setName] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [speciality, setSpeciality] = React.useState("");
  const [city, setCity] = React.useState("Bengaluru");
  const [busy, setBusy] = React.useState(false);
  const count = state.karigars.length;
  const cap = state.plan.cap;
  const atCap = count >= cap;

  async function add() {
    setBusy(true);
    try {
      const res = await fetch("/api/karigars", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, phone, speciality, city }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? t("karigars.addFailed"));
      toast({ title: t("karigars.added", { name }), description: t("karigars.addedHint") });
      setName("");
      setPhone("");
      setSpeciality("");
      setCity("Bengaluru");
      setOpen(false);
      onRefresh();
    } catch (e) {
      toast({ title: t("karigars.addFailed"), description: e instanceof Error ? e.message : "", variant: "destructive" });
    } finally {
      setBusy(false);
    }
  }

  const inputCls =
    "mt-1 w-full border-[2.5px] border-ink bg-white px-3 py-2 font-hand text-base text-ink sketch-c outline-none focus:ring-2 focus:ring-[var(--gold)]";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <SectionTitle>{t("karigars.title")}</SectionTitle>
        <span
          className="stamp ml-auto"
          style={{ background: "var(--marker-yellow)", border: "2px solid #B99420", color: "var(--ink)" }}
        >
          {t("karigars.cap", { count, cap, rupees: state.plan.proposedRupees })}
        </span>
      </div>

      <SketchBox tone="white" variant="b" className="px-4 py-4">
        <div className="flex flex-wrap items-center gap-2">
          <p className="font-sketch text-lg font-bold text-ink">{t("karigars.addTitle")}</p>
          <button
            onClick={() => setOpen((v) => !v)}
            className="ml-auto font-hand text-sm text-ink-soft underline hover:text-ink"
          >
            {open ? t("karigars.close") : t("karigars.open")}
          </button>
        </div>
        {atCap && (
          <p className="mt-2 font-hand text-sm text-marker-red">
            {t("karigars.atCap", { cap })}
          </p>
        )}
        {open && !atCap && (
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <label className="font-sketch text-sm font-bold text-ink">
              {t("karigars.name")}
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Lakshmi Devi" className={inputCls} />
            </label>
            <label className="font-sketch text-sm font-bold text-ink">
              {t("karigars.phone")}
              <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+91 98450 00000" className={inputCls} />
            </label>
            <label className="font-sketch text-sm font-bold text-ink">
              {t("karigars.speciality")}
              <input value={speciality} onChange={(e) => setSpeciality(e.target.value)} placeholder={t("issue.jobPlaceholder")} className={inputCls} />
            </label>
            <label className="font-sketch text-sm font-bold text-ink">
              {t("karigars.city")}
              <input value={city} onChange={(e) => setCity(e.target.value)} placeholder="Bengaluru" className={inputCls} />
            </label>
            <div className="sm:col-span-2">
              <SketchButton tone="yellow" disabled={busy} onClick={add}>
                {busy ? t("karigars.adding") : t("karigars.add")}
              </SketchButton>
            </div>
          </div>
        )}
      </SketchBox>

      <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
        {state.karigars.map((k, i) => {
          const his = state.slips.filter((s) => s.karigarId === k.id);
          const settled = his.filter((s) => s.status === "SETTLED" && s.wastageActualPct !== null);
          const vals = settled.map((s) => s.wastageActualPct as number);
          const band = vals.length
            ? `${Math.min(...vals).toFixed(1)}% – ${Math.max(...vals).toFixed(1)}%`
            : t("karigars.noHistory");
          const paid = his.reduce((a, s) => a + (s.payment?.amount ?? 0), 0);
          return (
            <SketchBox key={k.id} tone="paper" variant={(["a", "b", "c"] as const)[i % 3]} className="px-4 py-4">
              <div className="flex items-center justify-between">
                <p className="font-sketch text-xl font-bold text-ink">{k.name}</p>
                <span className="stamp" style={{ background: "var(--green-fill)", border: "2px solid var(--green-line)", color: "var(--green-ink)" }}>
                  {t("karigars.free")}
                </span>
              </div>
              <p className="font-hand text-sm text-ink-soft">
                {k.speciality} · {k.city} · {k.phone}
              </p>
              <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                <div className="border-2 border-ink-soft/50 bg-white px-1 py-2 sketch-c">
                  <p className="font-sketch text-lg font-bold text-ink">{k.goldBalance.toFixed(2)} g</p>
                  <p className="font-hand text-[11px] text-ink-soft">{t("karigars.goldWithHim")}</p>
                </div>
                <div className="border-2 border-ink-soft/50 bg-white px-1 py-2 sketch-c">
                  <p className="font-sketch text-lg font-bold text-ink">{k.openSlips}</p>
                  <p className="font-hand text-[11px] text-ink-soft">{t("karigars.openSlips")}</p>
                </div>
                <div className="border-2 border-ink-soft/50 bg-white px-1 py-2 sketch-c">
                  <p className="font-sketch text-lg font-bold text-ink">{settled.length}</p>
                  <p className="font-hand text-[11px] text-ink-soft">{t("karigars.settled")}</p>
                </div>
              </div>
              <div className="mt-3 space-y-1 font-hand text-sm text-ink">
                <p>{t("karigars.band", { band })}</p>
                <p>{t("karigars.paid", { amount: fmtRupees(paid) })}</p>
              </div>
            </SketchBox>
          );
        })}
      </div>
    </div>
  );
}

/* ================= Agents ================= */

type AgentId = "scribe" | "watcher" | "fair" | "settler";

function Agents({
  state,
  initialOpen,
  initialLogsOpen,
  onPrefill,
  onSelectSlipByNumber,
  onRefresh,
}: {
  state: StateResponse;
  initialOpen?: AgentId | null;
  initialLogsOpen?: boolean;
  onPrefill: (draft: ScribeDraft | null) => void;
  onSelectSlipByNumber: (slipNumber: number) => void;
  onRefresh: () => void;
}) {
  const { t } = useTranslation();
  const returnable = state.slips.filter((s) => s.status === "RETURNED");
  // P12-04: one agent open at a time, so the tab stays calm.
  const [open, setOpen] = React.useState<AgentId | null>(initialOpen ?? null);
  const [logs, setLogs] = React.useState(initialLogsOpen ?? false);
  const toggle = (id: AgentId) => setOpen((cur) => (cur === id ? null : id));

  return (
    <div className="space-y-8">
      {/* Welcome header — Goldie introduces the team. */}
      <div className="flex flex-col items-start gap-6 border-b-2 border-dashed border-ink-soft/40 pb-8 sm:flex-row sm:items-center sm:gap-8">
        <GoldieAvatar size="lg" className="drop-shadow-[0_10px_18px_rgba(33,64,107,0.14)]" />
        <div className="min-w-0">
          <p className="font-sketch text-sm font-bold uppercase tracking-wide text-ink-soft">
            {t("goldie.name")}
          </p>
          <h2 className="mt-1 font-sketch text-2xl font-bold leading-tight text-ink sm:text-3xl">
            {t("goldie.agentsIntro")}
          </h2>
          <p className="mt-3 font-hand text-base leading-relaxed text-ink-soft sm:text-lg">
            {t("goldie.agentsHint")}
          </p>
        </div>
      </div>

      {/* Compact agent rows; tap one to open its controls. */}
      <div className="grid gap-4">
        <AgentRow
          title="Scribe"
          desc={t("agents.scribeDesc")}
          icon={<Mic className="h-5 w-5" />}
          open={open === "scribe"}
          onToggle={() => toggle("scribe")}
        >
          <ScribeConsole karigars={state.karigars} onPrefill={onPrefill} />
        </AgentRow>
        <AgentRow
          title="Watcher"
          desc={t("agents.watcherDesc")}
          icon={<Bell className="h-5 w-5" />}
          open={open === "watcher"}
          onToggle={() => toggle("watcher")}
        >
          <WatcherConsole alerts={state.alerts} onSelectSlipByNumber={onSelectSlipByNumber} onRefresh={onRefresh} />
        </AgentRow>
        <AgentRow
          title="Fair-Wastage"
          desc={t("agents.fairDesc")}
          icon={<Scale className="h-5 w-5" />}
          open={open === "fair"}
          onToggle={() => toggle("fair")}
        >
          <FairConsole />
        </AgentRow>
        <AgentRow
          title="Settler"
          desc={t("agents.settlerDesc")}
          icon={<Receipt className="h-5 w-5" />}
          open={open === "settler"}
          onToggle={() => toggle("settler")}
        >
          <SettlerConsole slips={returnable} onRefresh={onRefresh} />
        </AgentRow>
      </div>

      {/* Developer logs stay out of the way until someone asks for them. */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-3 border-t-2 border-dashed border-ink-soft/40 pt-5">
          <p className="font-hand text-base text-ink-soft">{t("trace.subtitle")}</p>
          <button
            type="button"
            onClick={() => setLogs((v) => !v)}
            aria-expanded={logs}
            className="ml-auto flex min-h-12 items-center gap-2 border-[2.5px] border-ink bg-white px-4 py-2 font-sketch text-sm font-bold text-ink sketch-c transition-transform hover:-translate-y-0.5"
          >
            {logs ? t("goldie.hideLogs") : t("goldie.showLogs")}
            <ChevronDown className={`h-4 w-4 transition-transform ${logs ? "rotate-180" : ""}`} aria-hidden="true" />
          </button>
        </div>
        {logs && <AgentTrace runs={state.agentRuns ?? []} />}
      </div>
    </div>
  );
}

/** One compact row in the Goldie agent list. */
function AgentRow({
  title,
  desc,
  icon,
  open,
  onToggle,
  children,
}: {
  title: string;
  desc: string;
  icon: React.ReactNode;
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="border-[2.5px] border-ink-soft/60 bg-white sketch-c">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex w-full items-center gap-4 px-5 py-4 text-left transition-colors hover:bg-[var(--marker-yellow-soft)]/40"
      >
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-[2px] border-ink-soft/50 bg-[var(--marker-yellow-soft)] text-ink">
          {icon}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-sketch text-lg font-bold text-ink">{title}</span>
          <span className="block font-hand text-sm leading-snug text-ink-soft">{desc}</span>
        </span>
        <ChevronDown
          className={`h-5 w-5 shrink-0 text-ink-soft transition-transform ${open ? "rotate-180" : ""}`}
          aria-hidden="true"
        />
      </button>
      {open && <div className="border-t-2 border-dashed border-ink-soft/40 px-4 py-4">{children}</div>}
    </div>
  );
}

// P6-06: proof that the models are running. Every row is a real LLM attempt the
// agent routes wrote down, including the ones that fell back to a rule.
function AgentTrace({ runs }: { runs: AgentRunRow[] }) {
  const { t } = useTranslation();
  const labels: Record<string, string> = {
    Scribe: "Scribe",
    "Fair-Wastage": "Fair-Wastage",
    Watcher: "Watcher",
    Settler: "Settler",
  };
  const [status, setStatus] = React.useState<{
    fairwastage: boolean;
    scribe: boolean;
    watcher: boolean;
    settler: boolean;
  } | null>(null);
  React.useEffect(() => {
    let cancelled = false;
    fetch("/api/agents/status", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!cancelled && data) setStatus(data);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);
  return (
    <SketchBox tone="white" variant="a" className="px-4 py-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className="font-sketch text-lg font-bold text-ink">{t("trace.title")}</p>
        <span className="stamp ml-auto" style={{ background: "var(--marker-yellow)", border: "2px solid #B99420", color: "var(--ink)" }}>
          {runs.length === 1 ? t("trace.runOne") : t("trace.runs", { count: runs.length })}
        </span>
      </div>
      <p className="mt-1 font-hand text-sm text-ink-soft">{t("trace.subtitle")}</p>
      <p className="mt-1 font-hand text-sm text-ink-soft">
        AI agents: Fair-wastage {status ? (status.fairwastage ? "✅" : "❌") : "…"}, Scribe{" "}
        {status ? (status.scribe ? "✅" : "❌") : "…"}, Watcher{" "}
        {status ? (status.watcher ? "✅" : "❌") : "…"}, Settler{" "}
        {status ? (status.settler ? "✅" : "❌") : "…"}
      </p>
      {runs.length === 0 ? (
        <p className="mt-3 font-hand text-sm text-ink-soft">{t("trace.empty")}</p>
      ) : (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[560px] border-collapse text-left font-hand text-sm text-ink">
            <thead>
              <tr className="border-b-[2px] border-ink font-sketch text-xs uppercase tracking-wide">
                <th className="py-1 pr-3">{t("trace.agent")}</th>
                <th className="py-1 pr-3">{t("trace.provider")}</th>
                <th className="py-1 pr-3">{t("trace.latency")}</th>
                <th className="py-1 pr-3">{t("trace.fallback")}</th>
                <th className="py-1 pr-3">{t("trace.saw")}</th>
                <th className="py-1">{t("trace.when")}</th>
              </tr>
            </thead>
            <tbody>
              {runs.map((r) => (
                <tr key={r.id} className="border-b border-dashed border-ink/30 align-top">
                  <td className="py-1 pr-3 font-sketch font-bold">{labels[r.agent] ?? r.agent}</td>
                  <td className="py-1 pr-3">
                    {r.provider === "rule" ? "Rule" : r.provider === "lyzr" ? "Lyzr" : "LLM"}
                  </td>
                  <td className="py-1 pr-3">{r.latencyMs} ms</td>
                  <td className="py-1 pr-3">{r.fallback ? t("trace.ruleUsed") : t("trace.modelUsed")}</td>
                  <td className="max-w-[220px] truncate py-1 pr-3 text-ink-soft" title={r.input}>
                    {r.decision ? `${r.input} → ${r.decision}` : r.input}
                  </td>
                  <td className="py-1 whitespace-nowrap text-ink-soft">{fmtDateTime(r.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </SketchBox>
  );
}

function ScribeConsole({
  karigars,
  onPrefill,
}: {
  karigars: StateResponse["karigars"];
  onPrefill: (draft: ScribeDraft | null) => void;
}) {
  const [text, setText] = React.useState(
    "Ravi Kumar: 25.4 grams 22K necklace set, wastage 3, due 12 Nov, wedding order"
  );
  const [out, setOut] = React.useState<null | {
    heard: string;
    note: string;
    missing: string[];
    karigarId: string | null;
    karigarName: string | null;
    parsed: {
      weight?: number;
      purity?: string;
      wastage?: number;
      wedding: boolean;
      due?: string;
      job?: string;
    };
  }>(null);
  const [pick, setPick] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const { toast } = useToast();
  const { t } = useTranslation();

  async function run() {
    setBusy(true);
    setOut(null);
    setPick("");
    try {
      const res = await fetch("/api/agents/scribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setOut(data);
      // Scribe matched a name in the note? Pre-select him. Otherwise the
      // dropdown starts empty and the user picks who this slip is for.
      setPick(data.karigarId ?? "");
    } catch (e) {
      toast({ title: t("agents.scribeFailed"), description: e instanceof Error ? e.message : "", variant: "destructive" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <SketchBox tone="blue" variant="a" className="flex flex-col px-4 py-4">
      <p className="font-sketch text-lg font-bold text-ink">{t("agents.scribeTitle")}</p>
      <p className="mt-1 font-hand text-sm text-ink-soft">{t("agents.scribeDesc")}</p>
      <div className="mt-3 space-y-3">
        <ScalePhotoCard onUse={(draft) => onPrefill(draft)} />
        <VoiceScribeCard karigars={karigars} onUse={(draft) => onPrefill(draft)} />
      </div>
      <p className="mt-3 font-sketch text-xs font-bold uppercase tracking-wide text-ink-soft">
        {t("agents.quickDemo")}
      </p>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={2}
        className="mt-2 w-full border-[2.5px] border-ink bg-white px-3 py-2 font-hand text-base text-ink sketch-c outline-none focus:ring-2 focus:ring-[var(--gold)]"
      />
      <div className="mt-2 flex flex-wrap gap-2">
        <SketchButton tone="blue" onClick={run} disabled={busy}>
          {busy ? t("agents.listening") : t("agents.letListen")}
        </SketchButton>
        <button
          onClick={() => setText("14 grams 18K ring set, wastage 3, in 5 days")}
          className="font-hand text-sm text-ink-soft underline hover:text-ink"
        >
          {t("agents.tryAnother")}
        </button>
      </div>
      {out && (
        <div className="tola-pop mt-3 border-[2px] border-ink bg-white px-3 py-2 sketch-c">
          <p className="font-hand text-sm text-ink">{out.heard}</p>
          <p className="mt-1 font-hand text-sm text-ink-soft">{out.note}</p>
          <label className="mt-2 flex flex-wrap items-center gap-2">
            <span className="font-sketch text-sm font-bold text-ink">{t("agents.thisSlipFor")}</span>
            <select
              value={pick}
              onChange={(e) => setPick(e.target.value)}
              className="border-[2.5px] border-ink bg-white px-2 py-1 font-hand text-base text-ink sketch-c outline-none"
            >
              {!pick && <option value="">{t("agents.pickFor")}</option>}
              {karigars.map((k) => (
                <option key={k.id} value={k.id}>
                  {k.name}
                </option>
              ))}
            </select>
            {out.karigarId && pick === out.karigarId ? (
              <span className="font-hand text-xs text-ink-soft">{t("agents.nameMatched")}</span>
            ) : (
              <span className="font-hand text-xs text-marker-red">{t("agents.noName")}</span>
            )}
          </label>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <SketchButton
              tone="yellow"
              className="!py-1 text-sm"
              disabled={!pick}
              onClick={() =>
                onPrefill({
                  karigarId: pick,
                  weightGrams: out.parsed.weight,
                  purity: out.parsed.purity,
                  job: out.parsed.job,
                  isWedding: out.parsed.wedding,
                  dueDate: out.parsed.due,
                  wastageAgreedPct: out.parsed.wastage,
                })
              }
            >
              {t("agents.sendToIssue")}
            </SketchButton>
            {!pick && (
              <span className="font-hand text-xs text-ink-soft">
                {t("agents.noGuess")}
              </span>
            )}
          </div>
        </div>
      )}
    </SketchBox>
  );
}

function WatcherConsole({
  alerts,
  onSelectSlipByNumber,
  onRefresh,
}: {
  alerts: WatcherAlert[];
  onSelectSlipByNumber: (slipNumber: number) => void;
  onRefresh: () => void;
}) {
  const [ran, setRan] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const { toast } = useToast();
  const { t } = useTranslation();
  return (
    <SketchBox tone="yellow" variant="b" className="flex flex-col px-4 py-4">
      <p className="font-sketch text-lg font-bold text-ink">{t("agents.watcherTitle")}</p>
      <p className="mt-1 font-hand text-sm text-ink-soft">{t("agents.watcherDesc")}</p>
      <div className="mt-2">
        <SketchButton
          tone="yellow"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              const res = await fetch("/api/agents/watcher/run", { method: "POST" });
              const data = await res.json();
              if (!res.ok) throw new Error(data.error ?? t("agents.watcherRunFailed"));
              setRan(true);
              toast({ title: t("agents.watcherRun"), description: data.summary });
              onRefresh();
            } catch (e) {
              toast({ title: t("agents.watcherSendFailed"), description: e instanceof Error && e.message ? e.message : t("action.tryAgain"), variant: "destructive" });
            } finally {
              setBusy(false);
            }
          }}
        >
          {busy ? t("agents.sending") : t("agents.runWatcher")}
        </SketchButton>
      </div>
      <div className="tola-scroll mt-3 max-h-64 space-y-2 overflow-y-auto pr-1">
        {(ran ? alerts : alerts.slice(0, 2)).map((a) => (
          <button
            key={a.slipNumber + a.level}
            onClick={() => onSelectSlipByNumber(a.slipNumber)}
            className="block w-full text-left border-[2px] border-ink-soft/50 bg-white px-3 py-1.5 font-hand text-sm leading-snug sketch-c transition-transform hover:-translate-y-0.5"
          >
            <b className="font-sketch">#{a.slipNumber}</b> · {a.message}
          </button>
        ))}
        {alerts.length === 0 && <p className="font-hand text-sm text-ink-soft">{t("agents.allQuiet")}</p>}
      </div>
    </SketchBox>
  );
}

function FairConsole() {
  const [out, setOut] = React.useState<null | {
    summary: string;
    trade: Array<{ keyword: string; minPct: number; maxPct: number; avgPct: number; source: string }>;
    bands: Array<{
      name: string;
      jobs: number;
      band: { min: number; avg: number; max: number } | null;
      pairBand: { min: number; max: number; avg: number; median: number; q1: number; q3: number; n: number } | null;
      agreedAvg: number | null;
      actualAvg: number | null;
      flags: Array<{ slipNumber: number; level: string; text: string; evidence: string }>;
    }>;
  }>(null);
  const [busy, setBusy] = React.useState(false);
  const { t } = useTranslation();
  return (
    <SketchBox tone="green" variant="c" className="flex flex-col px-4 py-4">
      <p className="font-sketch text-lg font-bold text-ink">{t("agents.fairTitle")}</p>
      <p className="mt-1 font-hand text-sm text-ink-soft">{t("agents.fairDesc")}</p>
      <div className="mt-2">
        <SketchButton
          tone="green"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            const res = await fetch("/api/agents/fairwastage");
            setOut(await res.json());
            setBusy(false);
          }}
        >
          {busy ? t("agents.checking") : t("agents.checkEveryPair")}
        </SketchButton>
      </div>
      {out && (
        <div className="tola-pop mt-3 space-y-2">
          <p className="font-hand text-sm text-ink">{out.summary}</p>

          {/* trade-wide ranges — demo assumption, editable */}
          <div className="border-[2px] border-dashed border-ink-soft/60 bg-white px-3 py-2 sketch-c">
            <p className="font-sketch text-xs font-bold uppercase tracking-wide text-ink-soft">
              {t("agents.tradeRanges")}
            </p>
            <div className="mt-1 flex flex-wrap gap-2 font-hand text-sm text-ink">
              {out.trade.map((row) => (
                <span key={row.keyword} className="border-[2px] border-ink-soft/50 px-2 py-0.5 sketch-c">
                  {row.keyword} {row.minPct}%–{row.maxPct}%{" "}
                  <span className="text-ink-soft">{t("agents.avg", { pct: row.avgPct })}</span>
                </span>
              ))}
            </div>
          </div>

          {out.bands.map((b) => (
            <div key={b.name} className="border-[2px] border-ink-soft/50 bg-white px-3 py-2 sketch-c">
              <p className="font-sketch text-sm font-bold text-ink">
                {b.name}{" "}
                <span className="font-hand font-normal text-ink-soft">
                  {t(b.jobs === 1 ? "agents.settledJobOne" : "agents.settledJobs", { count: b.jobs })}
                </span>
              </p>
              <p className="mt-0.5 font-hand text-xs text-ink-soft">
                {b.pairBand
                  ? t("agents.hisUsual", {
                      q1: b.pairBand.q1,
                      q3: b.pairBand.q3,
                      median: b.pairBand.median,
                      count: b.pairBand.n,
                    })
                  : t("agents.notEnoughHistory")}
                {b.agreedAvg !== null && b.actualAvg !== null
                  ? t("agents.agreedVsActual", { agreed: b.agreedAvg, actual: b.actualAvg })
                  : ""}
              </p>
              {b.flags.map((f) => (
                <p key={f.slipNumber} className="mt-1 font-hand text-sm leading-snug text-ink">
                  <span
                    className="stamp mr-1.5 align-middle"
                    style={{
                      background: (FAIR_TONE[f.level] ?? FAIR_TONE["no-history"]).bg,
                      border: `2px solid ${(FAIR_TONE[f.level] ?? FAIR_TONE["no-history"]).line}`,
                      color: "var(--ink)",
                      fontSize: "10px",
                    }}
                  >
                    {f.level.toUpperCase()}
                  </span>
                  <b>#{f.slipNumber}</b> — {f.text}
                </p>
              ))}
            </div>
          ))}
        </div>
      )}
    </SketchBox>
  );
}

function SettlerConsole({
  slips,
  onRefresh,
}: {
  slips: SlipRow[];
  onRefresh: () => void;
}) {
  const [slipId, setSlipId] = React.useState(slips[0]?.id ?? "");
  // P10-04b: the Settler sends null (not a guessed `<phone>@upi`) when the
  // karigar has no UPI id, so the payload type has to allow it.
  const [out, setOut] = React.useState<null | { lines: string[]; upiLink: string | null; clockStartedAt: string; waitingFor: string[] }>(null);
  const [busy, setBusy] = React.useState(false);
  const { toast } = useToast();
  const { t } = useTranslation();

  React.useEffect(() => {
    if (!slips.find((s) => s.id === slipId)) {
      // Settling a slip removes it from this list; keep the picker pointing at
      // a slip that still exists and drop the stale statement.
      // eslint-disable-next-line react-hooks/set-state-in-effect -- reconcile picker with a changed list
      setSlipId(slips[0]?.id ?? "");
      setOut(null);
    }
  }, [slips, slipId]);

  return (
    <SketchBox tone="salmon" variant="d" className="flex flex-col px-4 py-4">
      <p className="font-sketch text-lg font-bold text-ink">{t("agents.settlerTitle")}</p>
      <p className="mt-1 font-hand text-sm text-ink-soft">{t("agents.settlerDesc")}</p>
      {slips.length === 0 ? (
        <p className="mt-3 font-hand text-base text-ink-soft">{t("agents.noReturned")}</p>
      ) : (
        <>
          <select
            value={slipId}
            onChange={(e) => {
              setSlipId(e.target.value);
              setOut(null);
            }}
            className="mt-2 w-full border-[2.5px] border-ink bg-white px-3 py-2 font-hand text-base text-ink sketch-c outline-none"
          >
            {slips.map((s) => (
              <option key={s.id} value={s.id}>
                {t("agents.slipOption", { number: s.number, job: s.job, name: s.karigarName })}
              </option>
            ))}
          </select>
          <div className="mt-2">
            <SketchButton
              tone="salmon"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  const res = await fetch("/api/agents/settler", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ slipId }),
                  });
                  const data = await res.json();
                  if (!res.ok) throw new Error(data.error);
                  setOut(data.statement);
                  onRefresh();
                } catch (e) {
                  toast({ title: t("agents.settlerFailed"), description: e instanceof Error ? e.message : "", variant: "destructive" });
                } finally {
                  setBusy(false);
                }
              }}
            >
              {busy ? t("agents.building") : t("agents.buildStatements")}
            </SketchButton>
          </div>
          {out && (
            <div className="tola-pop mt-3 border-[2px] border-ink bg-white px-3 py-2 sketch-c">
              <ul className="space-y-0.5 font-hand text-sm text-ink">
                {out.lines.map((l) => (
                  <li key={l}>• {l}</li>
                ))}
              </ul>
              <p className="mt-2 font-hand text-xs text-ink-soft">
                {t("agents.clockStarted", {
                  at: fmtDateTime(out.clockStartedAt),
                  who: out.waitingFor.length ? out.waitingFor.join(" + ") : t("agents.nobody"),
                })}
              </p>
            </div>
          )}
        </>
      )}
    </SketchBox>
  );
}

/* ================= Message log ================= */

const LEVEL_TONE: Record<WatcherAlert["level"], { bg: string; line: string }> = {
  "wedding-soon": { bg: "var(--marker-yellow)", line: "#B99420" },
  overdue: { bg: "var(--salmon-fill)", line: "var(--marker-red)" },
  urgent: { bg: "var(--orange-fill)", line: "var(--orange-line)" },
  info: { bg: "var(--blue-fill)", line: "var(--blue-line)" },
};

const LEVEL_LABEL: Record<WatcherAlert["level"], TranslationKey> = {
  "wedding-soon": "messages.level.weddingSoon",
  overdue: "messages.level.overdue",
  urgent: "messages.level.urgent",
  info: "messages.level.info",
};

function Messages({ state, onRefresh }: { state: StateResponse; onRefresh: () => void }) {
  const { toast } = useToast();
  const { t } = useTranslation();
  const [busy, setBusy] = React.useState(false);
  const [lastRun, setLastRun] = React.useState<string | null>(null);

  const ranked = [...state.alerts].sort((a, b) => {
    const rank = { "wedding-soon": 0, overdue: 1, urgent: 2, info: 3 } as const;
    return rank[a.level] - rank[b.level] || a.daysLeft - b.daysLeft;
  });

  function actorName(actor: string) {
    if (actor === "jeweller") {
      return state.jeweller.name;
    }
    const k = state.karigars.find((x) => actor === `karigar:${x.id}`);
    if (k) return k.name;
    if (actor.startsWith("jeweller:")) return t("common.jeweller");
    if (actor.startsWith("karigar:")) return t("common.karigar");
    return actor;
  }

  // Never show a one-time code in the list. The person can open the slip for it.
  function shownText(text: string) {
    return /\bOTP\b/i.test(text) ? t("messages.codeSent") : text;
  }

  async function runWatcher() {
    setBusy(true);
    try {
      const res = await fetch("/api/agents/watcher/run", { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? t("messages.runFailed"));
      setLastRun(data.summary ?? null);
      toast({ title: t("messages.runTitle"), description: data.summary });
      onRefresh();
    } catch (e) {
      toast({
        title: t("messages.sendFailed"),
        description: e instanceof Error && e.message ? e.message : t("action.tryAgain"),
        variant: "destructive",
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <SectionTitle>{t("messages.title")}</SectionTitle>
        <SketchButton tone="yellow" className="ml-auto" disabled={busy} onClick={runWatcher}>
          {busy ? t("messages.sending") : t("messages.run")}
        </SketchButton>
      </div>
      <p className="font-hand text-sm text-ink-soft">{t("messages.intro")}</p>
      {lastRun && <p className="font-hand text-base text-[var(--green-ink)]">{lastRun}</p>}

      <div className="grid gap-5 lg:grid-cols-2">
        <SketchBox tone="yellow" variant="b" className="px-4 py-4">
          <p className="font-sketch text-lg font-bold text-ink">
            {t("messages.queued", { count: ranked.length })}
          </p>
          <div className="tola-scroll mt-3 max-h-80 space-y-2 overflow-y-auto pr-1">
            {ranked.length === 0 && (
              <p className="font-hand text-sm text-ink-soft">{t("messages.emptyQueue")}</p>
            )}
            {ranked.map((a) => {
              const tone = LEVEL_TONE[a.level];
              return (
                <div
                  key={a.slipNumber + a.level}
                  className="border-[2px] bg-white px-3 py-2 sketch-c"
                  style={{ borderColor: tone.line }}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="stamp" style={{ background: tone.bg, border: `2px solid ${tone.line}`, color: "var(--ink)" }}>
                      {t(LEVEL_LABEL[a.level])}
                    </span>
                    <span className="font-sketch text-sm font-bold text-ink">#{a.slipNumber}</span>
                    <span className="font-hand text-xs text-ink-soft">{a.karigarName}</span>
                  </div>
                  <p className="mt-1 font-hand text-sm leading-snug text-ink">{a.message}</p>
                </div>
              );
            })}
          </div>
        </SketchBox>

        <SketchBox tone="white" variant="c" className="px-4 py-4">
          <p className="font-sketch text-lg font-bold text-ink">{t("messages.sent")}</p>
          <div className="tola-scroll mt-3 max-h-80 space-y-2 overflow-y-auto pr-1">
            {state.notifications.length === 0 && (
              <p className="font-hand text-sm text-ink-soft">{t("messages.emptySent")}</p>
            )}
            {state.notifications.map((n) => (
              <div key={n.id} className="border-[2px] border-ink-soft/40 bg-white px-3 py-2 sketch-c">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className="stamp"
                    style={{
                      background: n.channel === "WHATSAPP" ? "var(--green-fill)" : "var(--gray-fill)",
                      border: `2px solid ${n.channel === "WHATSAPP" ? "var(--green-line)" : "var(--gray-line)"}`,
                      color: "var(--ink)",
                    }}
                  >
                    {n.channel}
                  </span>
                  <span className="font-hand text-xs text-ink-soft">
                    {t("messages.to", { name: actorName(n.actor) })}
                  </span>
                  <span className="ml-auto font-hand text-xs text-ink-soft">{fmtDateTime(n.createdAt)}</span>
                </div>
                <p className="mt-1 font-hand text-sm leading-snug text-ink">{shownText(n.text)}</p>
              </div>
            ))}
          </div>
        </SketchBox>
      </div>

      <Takeaway>{t("messages.takeaway")}</Takeaway>
    </div>
  );
}

/* ================= Ledger ================= */

type VerifyResult = { ok: boolean; checked: number; brokenAtSeq?: number };

// P11-01a: recompute the whole hash chain on the server and say, in one badge,
// whether it is intact. Green is a verified chain; red names the first break.
// P11-01b: the state lives in Ledger, so a demo tamper/repair can verify again
// and show the badge flip without a second button.
function VerifyChain({
  result,
  busy,
  error,
  onVerify,
}: {
  result: VerifyResult | null;
  busy: boolean;
  error: string | null;
  onVerify: () => void;
}) {
  const { t } = useTranslation();

  return (
    <div className="flex flex-wrap items-center gap-3">
      <SketchButton tone="green" className="!py-1.5 text-sm" disabled={busy} onClick={onVerify}>
        {t("ledger.verify")}
      </SketchButton>
      {result &&
        (result.ok ? (
          <span
            className="stamp"
            style={{
              background: "var(--green-fill)",
              border: "2px solid var(--green-line)",
              color: "var(--green-ink)",
            }}
          >
            {t("ledger.ok", { count: result.checked })}
          </span>
        ) : (
          <span
            className="stamp"
            style={{
              background: "var(--salmon-fill)",
              border: "2px solid var(--marker-red)",
              color: "var(--ink)",
            }}
          >
            {t("ledger.broken", { seq: result.brokenAtSeq ?? "?" })}
          </span>
        ))}
      {error && <span className="font-hand text-sm text-[var(--red-ink)]">{error}</span>}
    </div>
  );
}

function Ledger({ state }: { state: StateResponse }) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const [result, setResult] = React.useState<VerifyResult | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [demoAction, setDemoAction] = React.useState<null | "tamper" | "repair">(null);
  const [demoWord, setDemoWord] = React.useState("");
  const [demoBusy, setDemoBusy] = React.useState(false);
  // P11-01b: the demo buttons exist only in a demo build. The routes behind
  // them also need DEMO_RESET_ENABLED and the typed word, so this is just UI.
  const demo = process.env.NEXT_PUBLIC_DEMO === "1";

  const verify = React.useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/ledger/verify", { cache: "no-store" });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error((body as { error?: string }).error ?? "");
      setResult(body as VerifyResult);
    } catch (e) {
      setResult(null);
      setError(e instanceof Error && e.message ? e.message : t("ledger.verifyFailed"));
    } finally {
      setBusy(false);
    }
  }, [t]);

  function openDemo(action: "tamper" | "repair") {
    setDemoWord("");
    setDemoAction(action);
  }

  async function runDemo() {
    if (!demoAction || demoWord !== "RESET") return;
    setDemoBusy(true);
    try {
      const res = await fetch("/api/ledger/demo-tamper", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: demoAction, confirm: "RESET" }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        toast({
          title: t(demoAction === "tamper" ? "ledger.tamper" : "ledger.repair"),
          description: data.error ?? t("ledger.demoFailed"),
          variant: "destructive",
        });
        return;
      }
      setDemoAction(null);
      setDemoWord("");
      // Show the result straight away: red after a tamper, green after a repair.
      await verify();
    } finally {
      setDemoBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <SectionTitle>{t("ledger.title")}</SectionTitle>
      <VerifyChain result={result} busy={busy} error={error} onVerify={() => void verify()} />
      {demo && (
        <SketchBox tone="white" variant="c" className="px-4 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <SketchButton tone="salmon" className="!py-1.5 text-sm" onClick={() => openDemo("tamper")}>
              {t("ledger.tamper")}
            </SketchButton>
            <SketchButton tone="green" className="!py-1.5 text-sm" onClick={() => openDemo("repair")}>
              {t("ledger.repair")}
            </SketchButton>
            <p className="font-hand text-sm text-ink-soft">{t("ledger.tamper_hint")}</p>
          </div>
        </SketchBox>
      )}

      {demoAction && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 px-4">
          <div className="w-full max-w-md border-[2.5px] border-ink bg-paper p-5 sketch-c">
            <h2 className="font-sketch text-xl font-bold text-ink">
              {t(demoAction === "tamper" ? "ledger.tamper" : "ledger.repair")}
            </h2>
            <p className="mt-1 font-hand text-sm leading-snug text-ink-soft">
              {t("ledger.tamper_confirm")}
            </p>
            <label
              className="mt-4 block font-sketch text-sm font-bold text-ink"
              htmlFor="ledger-demo-confirm"
            >
              {t("reset.typeWord")}
            </label>
            <input
              id="ledger-demo-confirm"
              value={demoWord}
              onChange={(e) => setDemoWord(e.target.value)}
              autoComplete="off"
              spellCheck={false}
              placeholder="RESET"
              className="mt-1 w-full border-[2.5px] border-ink bg-white px-3 py-2 font-mono text-base text-ink"
            />
            <div className="mt-4 flex justify-end gap-2">
              <SketchButton
                tone="paper"
                onClick={() => {
                  setDemoAction(null);
                  setDemoWord("");
                }}
                className="min-h-12"
              >
                {t("reset.cancel")}
              </SketchButton>
              <SketchButton
                tone={demoAction === "tamper" ? "salmon" : "green"}
                onClick={runDemo}
                disabled={demoWord !== "RESET" || demoBusy}
                className="min-h-12 disabled:opacity-50"
              >
                {t(demoAction === "tamper" ? "ledger.tamper" : "ledger.repair")}
              </SketchButton>
            </div>
          </div>
        </div>
      )}
      <SketchBox tone="paper" variant="a" className="px-4 py-3">
        <p className="font-hand text-sm text-ink-soft sm:text-base">{t("ledger.intro")}</p>
      </SketchBox>
      <p className="font-hand text-xs text-[var(--red-ink)] mt-1">{t("ledger.demoNote")}</p>
      <div className="tola-scroll max-h-[65vh] space-y-2 overflow-y-auto pr-1">
        {state.ledger.map((e, i) => {
          const tone = KIND_TONE[e.kind] ?? KIND_TONE.ISSUE;
          return (
            <div key={e.id} className="flex flex-wrap items-start gap-x-3 gap-y-1">
              <span className="pt-1 font-mono text-[10px] text-ink-soft">{state.ledger.length - i}.</span>
              <div className="min-w-0 flex-1 border-[2px] px-3 py-2 sketch-c" style={{ background: "rgba(255,255,255,0.7)", borderColor: tone.line }}>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="stamp" style={{ background: tone.bg, border: `2px solid ${tone.line}`, color: "var(--ink)" }}>
                    {ledgerTag(e.kind, t)}
                  </span>
                  {e.slip?.number && (
                    <span className="font-sketch text-sm font-bold text-ink">
                      {t("ledger.slipRef", { number: e.slip.number })}
                    </span>
                  )}
                  <span className="font-hand text-xs text-ink-soft">{fmtDateTime(e.createdAt)}</span>
                </div>
                <p className="mt-1 font-hand text-sm leading-snug text-ink sm:text-base">{e.text}</p>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
