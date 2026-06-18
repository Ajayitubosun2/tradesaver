import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { Analytics } from "@vercel/analytics/react";

type Market = "Forex" | "Crypto";
type Direction = "Long" | "Short";
type Verdict = "Safe" | "Caution" | "Weak";
type Status = "Open" | "TP hit" | "SL hit" | "Closed";

type Trade = {
  id: number;
  pair: string;
  market: Market;
  direction: Direction;
  entry: string;
  stop: string;
  target: string;
  rr: number;
  verdict: Verdict;
  riskAmount: number;
  projectedTp: number;
  projectedSl: number;
  sizeText: string;
  leverage: number;
  status: Status;
  pnl: number;
  dayOpened: number;
  openedOn: string;
  dayClosed?: number;
  carried: boolean;
};

const tradingPairs = [
  "EUR/USD",
  "GBP/USD",
  "USD/JPY",
  "USD/CHF",
  "AUD/USD",
  "NZD/USD",
  "USD/CAD",
  "EUR/GBP",
  "EUR/JPY",
  "EUR/CHF",
  "EUR/CAD",
  "EUR/AUD",
  "EUR/NZD",
  "GBP/JPY",
  "GBP/CHF",
  "GBP/CAD",
  "GBP/AUD",
  "GBP/NZD",
  "AUD/JPY",
  "AUD/NZD",
  "AUD/CAD",
  "AUD/CHF",
  "CAD/JPY",
  "CAD/CHF",
  "CHF/JPY",
  "NZD/JPY",
  "NZD/CAD",
  "NZD/CHF",
  "XAU/USD",
  "XAG/USD",
  "BTC/USDT",
  "ETH/USDT",
  "SOL/USDT",
  "BNB/USDT",
  "XRP/USDT",
  "ADA/USDT",
  "DOGE/USDT",
  "DOT/USDT",
  "LINK/USDT",
  "AVAX/USDT",
  "LTC/USDT",
  "MATIC/USDT",
  "ATOM/USDT",
  "TRX/USDT",
  "BCH/USDT",
];

function getSizing(balance: number) {
  if (balance < 1000) return { riskPerTrade: 20, leverage: 4 };
  if (balance < 2500) return { riskPerTrade: 35, leverage: 5 };
  if (balance < 5000) return { riskPerTrade: 50, leverage: 10 };
  if (balance < 12000) return { riskPerTrade: 75, leverage: 12 };
  return { riskPerTrade: 99, leverage: 15 };
}

function getVerdict(rr: number): Verdict {
  if (rr >= 2) return "Safe";
  if (rr >= 1.5) return "Caution";
  return "Weak";
}

function money(value: number) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(value);
}

function formatDay(day: number) {
  return `Trading Day ${day}`;
}

function parseChartNumber(value: string) {
  const normalized = value.replace(/,/g, "").trim();
  return Number(normalized);
}

function dayToDateString(day: number) {
  const baseDate = new Date("2026-06-01T00:00:00");
  baseDate.setDate(baseDate.getDate() + (day - 1));
  return baseDate.toISOString().slice(0, 10);
}

function verdictClass(verdict: Verdict) {
  if (verdict === "Safe") return "border-emerald-400/50 bg-emerald-500/10 text-emerald-200";
  if (verdict === "Caution") return "border-amber-400/50 bg-amber-500/10 text-amber-200";
  return "border-rose-400/50 bg-rose-500/10 text-rose-200";
}

function statusClass(status: Status) {
  if (status === "TP hit") return "border-emerald-400/40 text-emerald-200";
  if (status === "SL hit") return "border-rose-400/40 text-rose-200";
  if (status === "Open") return "border-cyan-400/40 text-cyan-200";
  return "border-slate-400/40 text-slate-200";
}

export default function App() {
  const formRef = useRef<HTMLFormElement | null>(null);
  const [day, setDay] = useState(1);
  const [nextId, setNextId] = useState(1);
  const [startingBalance, setStartingBalance] = useState(2500);
  const [isBalanceLocked, setIsBalanceLocked] = useState(false);
  const [topUpInput, setTopUpInput] = useState("500");
  const [accountMessage, setAccountMessage] = useState("");
  const [accountMessageType, setAccountMessageType] = useState<"success" | "error">("success");
  const [historyStartDate, setHistoryStartDate] = useState("");
  const [historyEndDate, setHistoryEndDate] = useState("");
  const [pair, setPair] = useState("EUR/USD");
  const [market, setMarket] = useState<Market>("Forex");
  const [direction, setDirection] = useState<Direction>("Long");
  const [entryInput, setEntryInput] = useState("1.0842");
  const [stopInput, setStopInput] = useState("1.0807");
  const [targetInput, setTargetInput] = useState("1.0912");
  const [error, setError] = useState("");
  const [trades, setTrades] = useState<Trade[]>([]);

  const closedPnl = useMemo(() => trades.filter((t) => t.status !== "Open").reduce((sum, t) => sum + t.pnl, 0), [trades]);
  const balance = useMemo(() => startingBalance + closedPnl, [startingBalance, closedPnl]);
  const openTrades = useMemo(() => trades.filter((t) => t.status === "Open"), [trades]);
  const atRisk = openTrades.reduce((sum, t) => sum + t.riskAmount, 0);
  const availableBalance = Math.max(0, balance - atRisk);
  const sizing = useMemo(() => getSizing(balance), [balance]);
  const historyTrades = useMemo(() => [...trades].slice().reverse(), [trades]);
  const filteredHistoryTrades = useMemo(
    () =>
      historyTrades.filter((trade) => {
        if (historyStartDate && trade.openedOn < historyStartDate) return false;
        if (historyEndDate && trade.openedOn > historyEndDate) return false;
        return true;
      }),
    [historyEndDate, historyStartDate, historyTrades],
  );
  const openedToday = useMemo(() => trades.filter((t) => t.dayOpened === day).length, [day, trades]);
  const dayPnl = useMemo(
    () => trades.filter((t) => t.dayClosed === day).reduce((sum, t) => sum + t.pnl, 0),
    [day, trades],
  );
  const accountHealth = useMemo(() => {
    const baseline = Math.max(1, startingBalance);
    const percentage = Math.round((balance / baseline) * 100);
    return Math.max(0, Math.min(100, percentage));
  }, [balance, startingBalance]);
  const riskCap = sizing.riskPerTrade * 3;
  const isCarriedLock = openTrades.some((trade) => trade.carried);
  const isCapLock = openTrades.length >= 3;
  const isDailyLock = openedToday >= 20;
  const isFundsLock = availableBalance < sizing.riskPerTrade;
  const lockReason = isCarriedLock
    ? "Locked: resolve carried trades from yesterday before creating a new trade."
    : isCapLock
      ? "Locked: max three open trades reached."
      : isDailyLock
        ? "Daily limit reached: only 20 trades per day are allowed."
        : isFundsLock
          ? "Locked: insufficient available balance for the next risk allocation."
        : "";

  const entryValue = useMemo(() => parseChartNumber(entryInput), [entryInput]);
  const stopValue = useMemo(() => parseChartNumber(stopInput), [stopInput]);
  const targetValue = useMemo(() => parseChartNumber(targetInput), [targetInput]);

  const rr = useMemo(() => {
    if (![entryValue, stopValue, targetValue].every((value) => Number.isFinite(value))) return 0;
    const riskDistance = Math.abs(entryValue - stopValue);
    const rewardDistance = Math.abs(targetValue - entryValue);
    if (riskDistance === 0) return 0;
    return rewardDistance / riskDistance;
  }, [entryValue, stopValue, targetValue]);
  const verdict = getVerdict(rr);

  const pairOptions = useMemo(
    () =>
      market === "Crypto"
        ? tradingPairs.filter((item) => item.endsWith("USDT"))
        : tradingPairs.filter((item) => !item.endsWith("USDT")),
    [market],
  );

  useEffect(() => {
    if (!pairOptions.includes(pair)) {
      setPair(pairOptions[0] ?? "EUR/USD");
    }
  }, [pair, pairOptions]);

  const projectedTp = sizing.riskPerTrade * rr;
  const projectedSl = -sizing.riskPerTrade;
  const sizeText = useMemo(() => {
    if (![entryValue, stopValue].every((value) => Number.isFinite(value))) return "--";
    if (market === "Forex") {
      const pipDistance = Math.abs(entryValue - stopValue) * 10000;
      const lot = Math.max(0.01, sizing.riskPerTrade / Math.max(10, pipDistance * 10));
      return `${lot.toFixed(2)} lot`;
    }
    const margin = sizing.riskPerTrade * sizing.leverage;
    return `${money(margin)} margin`;
  }, [market, entryValue, stopValue, sizing.riskPerTrade, sizing.leverage]);

  const submitTrade = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (lockReason) {
      setError(lockReason);
      return;
    }

    if (!pair.trim()) {
      setError("Pair is required.");
      return;
    }

    if (![entryValue, stopValue, targetValue].every((value) => Number.isFinite(value) && value > 0)) {
      setError("Use chart numbers for entry, stop, and target. Commas are allowed.");
      return;
    }

    if (direction === "Long" && !(stopValue < entryValue && targetValue > entryValue)) {
      setError("For Long trades, stop must be below entry and target must be above entry.");
      return;
    }

    if (direction === "Short" && !(stopValue > entryValue && targetValue < entryValue)) {
      setError("For Short trades, stop must be above entry and target must be below entry.");
      return;
    }

    if (rr < 1) {
      setError("R:R below 1:1 is blocked by discipline rules.");
      return;
    }

    setTrades((current) => [
      ...current,
      {
        id: nextId,
        pair: pair.toUpperCase(),
        market,
        direction,
        entry: entryInput.trim(),
        stop: stopInput.trim(),
        target: targetInput.trim(),
        rr,
        verdict,
        riskAmount: sizing.riskPerTrade,
        projectedTp,
        projectedSl,
        sizeText,
        leverage: sizing.leverage,
        status: "Open",
        pnl: 0,
        dayOpened: day,
        openedOn: dayToDateString(day),
        carried: false,
      },
    ]);
    setNextId((id) => id + 1);
    setError("");
  };

  const closeTrade = (tradeId: number, outcome: Exclude<Status, "Open">) => {
    setTrades((current) =>
      current.map((trade) => {
        if (trade.id !== tradeId || trade.status !== "Open") return trade;
        const pnl = outcome === "TP hit" ? trade.projectedTp : outcome === "SL hit" ? trade.projectedSl : 0;
        return { ...trade, status: outcome, pnl, carried: false, dayClosed: day };
      }),
    );
  };

  const advanceDay = () => {
    setTrades((current) =>
      current.map((trade) => (trade.status === "Open" ? { ...trade, carried: true } : trade)),
    );
    setDay((d) => d + 1);
  };

  const scrollToForm = () => {
    formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const topUpAccount = () => {
    const amount = parseChartNumber(topUpInput);
    if (!Number.isFinite(amount) || amount <= 0) {
      setAccountMessageType("error");
      setAccountMessage("Enter a valid top-up amount greater than 0.");
      return;
    }
    setStartingBalance((value) => value + amount);
    setTopUpInput("");
    setAccountMessageType("success");
    setAccountMessage(`Account topped up by ${money(amount)}.`);
  };

  const clearHistory = () => {
    setTrades([]);
    setDay(1);
    setNextId(1);
    setError("");
    setAccountMessageType("success");
    setAccountMessage("Trade history cleared.");
  };

  return (
    <div className="min-h-screen bg-trade-bg text-slate-100">
      <div className="pointer-events-none fixed inset-0 -z-10 bg-[radial-gradient(circle_at_12%_0%,rgba(94,242,207,0.22),transparent_40%),radial-gradient(circle_at_90%_18%,rgba(34,199,166,0.2),transparent_35%)]" />
      <header className="border-b border-trade-border/70 bg-trade-bg/95 backdrop-blur">
        <div className="mx-auto w-full max-w-6xl px-4 py-3 sm:px-6">
          <p className="mb-2 text-center text-xs text-emerald-300 sm:text-left">Free for all traders. No subscription. No signup required.</p>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-emerald-300/40 bg-emerald-400/10">
                <svg viewBox="0 0 24 24" className="h-6 w-6 text-emerald-200" fill="none" stroke="currentColor" strokeWidth="1.8">
                  <path d="M4 15.5L8 11.5L11 14.5L17 8.5L20 11.5" strokeLinecap="round" strokeLinejoin="round" />
                  <path d="M4 19.5H20" strokeLinecap="round" />
                </svg>
              </div>
              <div>
                <p className="text-xs uppercase tracking-[0.22em] text-emerald-200">TradeSaver</p>
                <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">Risk Management On Autopilot</h1>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={scrollToForm}
                className="rounded-full bg-trade-accent px-4 py-2 text-sm font-semibold text-white transition hover:opacity-90"
              >
                New trade
              </button>
              <button
                onClick={advanceDay}
                className="rounded-full border border-trade-border bg-trade-surface px-4 py-2 text-sm font-semibold transition hover:border-emerald-300/80"
              >
                Start next day
              </button>
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto grid w-full max-w-6xl gap-8 px-4 py-6 pb-24 sm:px-6 sm:py-8 sm:pb-8">
        <section className="animate-fade-up grid gap-6 rounded-2xl border border-trade-border bg-trade-surface/70 p-4 shadow-[0_10px_40px_rgba(0,0,0,0.24)] sm:p-6 lg:grid-cols-[1.35fr_1fr]">
          <div>
            <p className="text-sm text-slate-300">{formatDay(day)}</p>
            <div className="mt-4 grid grid-cols-2 gap-3 text-sm md:grid-cols-4">
              <p>
                <span className="block text-slate-400">Trades today</span>
                <span className="mt-1 block text-lg font-semibold">{openedToday} / 20</span>
              </p>
              <p>
                <span className="block text-slate-400">Day P / L</span>
                <span className={`mt-1 block text-lg font-semibold ${dayPnl < 0 ? "text-red-300" : "text-emerald-300"}`}>{money(dayPnl)}</span>
              </p>
              <p>
                <span className="block text-slate-400">Leverage</span>
                <span className="mt-1 block text-lg font-semibold">{sizing.leverage}x</span>
              </p>
              <p>
                <span className="block text-slate-400">Risk / trade</span>
                <span className="mt-1 block text-lg font-semibold">{money(sizing.riskPerTrade)}</span>
              </p>
            </div>
          </div>
          <div className="border-t border-trade-border pt-5 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
            <p className="text-sm text-slate-300">USD Account</p>
            <p className="mt-1 text-3xl font-semibold">{money(balance)}</p>
            <label className="mt-3 block text-sm">
              <span className="mb-1 block text-slate-300">Starting balance</span>
              <div className="flex gap-2">
                <input
                  type="number"
                  min={0}
                  value={startingBalance}
                  disabled={isBalanceLocked}
                  onChange={(e) => {
                    const value = Number(e.target.value);
                    setStartingBalance(Number.isFinite(value) ? Math.max(0, value) : 0);
                  }}
                  className="h-11 w-full rounded-xl border border-trade-border bg-trade-bg px-3 transition outline-none focus:border-emerald-300/80 focus:ring-2 focus:ring-emerald-300/25 disabled:cursor-not-allowed disabled:opacity-60"
                />
                <button
                  type="button"
                  onClick={() => setIsBalanceLocked((prev) => !prev)}
                  className={`h-11 rounded-xl border px-4 text-xs font-semibold transition ${
                    isBalanceLocked
                      ? "border-emerald-400/70 bg-emerald-500/15 text-emerald-200"
                      : "border-trade-border bg-trade-bg text-slate-200 hover:border-emerald-300/80"
                  }`}
                >
                  {isBalanceLocked ? "Locked" : "Lock"}
                </button>
              </div>
              <p className="mt-1 text-xs text-slate-400">{isBalanceLocked ? "Balance is locked." : "Set your balance, then lock it."}</p>
            </label>
            <div className="mt-3">
              <p className="mb-1 text-sm text-slate-300">Top up account</p>
              <div className="flex gap-2">
                <input
                  type="text"
                  inputMode="decimal"
                  value={topUpInput}
                  onChange={(e) => setTopUpInput(e.target.value)}
                  placeholder="e.g. 500 or 1,000"
                  className="h-11 w-full rounded-xl border border-trade-border bg-trade-bg px-3 transition outline-none focus:border-emerald-300/80 focus:ring-2 focus:ring-emerald-300/25"
                />
                <button
                  type="button"
                  onClick={topUpAccount}
                  className="h-11 rounded-xl bg-trade-accent px-4 text-xs font-semibold text-white transition hover:opacity-90"
                >
                  Top up
                </button>
              </div>
            </div>
            <p className="mt-2 text-sm">
              Account health <span className="font-semibold text-emerald-200">{accountHealth}%</span>
            </p>
            <p className="mt-3 text-sm text-slate-300">
              At risk {money(atRisk)} / {money(riskCap)} across {openTrades.length} open trades.
            </p>
            <p className="mt-2 text-sm text-slate-300">
              Available balance <span className="font-semibold text-emerald-200">{money(availableBalance)}</span>
            </p>
            <p className={`mt-2 text-sm ${lockReason ? "text-yellow-300" : "text-emerald-300"}`}>
              {lockReason || "Status: healthy and unlocked"}
            </p>
            {accountMessage ? (
              <p className={`mt-2 text-xs ${accountMessageType === "error" ? "text-rose-200" : "text-emerald-200"}`}>
                {accountMessage}
              </p>
            ) : null}
          </div>
        </section>

        <section className="grid gap-8 lg:grid-cols-[1.2fr_1fr]">
          <form ref={formRef} onSubmit={submitTrade} className="animate-fade-up rounded-2xl border border-trade-border bg-trade-surface/70 p-4 shadow-[0_10px_40px_rgba(0,0,0,0.2)] [animation-delay:120ms] sm:p-6">
            <h2 className="text-xl font-semibold">New Trade</h2>
            <p className="mt-2 text-sm text-slate-300">Fast, free, and mobile-friendly trade logging with auto sizing and instant verdicts.</p>

            <div className="mt-6 grid gap-4 md:grid-cols-2">
              <label className="text-sm">
                <span className="mb-2 block text-slate-300">Pair</span>
                <select
                  value={pair}
                  onChange={(e) => setPair(e.target.value)}
                  className="h-11 w-full rounded-xl border border-trade-border bg-trade-bg px-3 transition outline-none focus:border-emerald-300/80 focus:ring-2 focus:ring-emerald-300/25"
                >
                  {pairOptions.map((pairOption) => (
                    <option key={pairOption} value={pairOption}>
                      {pairOption}
                    </option>
                  ))}
                </select>
              </label>

              <label className="text-sm">
                <span className="mb-2 block text-slate-300">Market</span>
                <select
                  value={market}
                  onChange={(e) => setMarket(e.target.value as Market)}
                  className="h-11 w-full rounded-xl border border-trade-border bg-trade-bg px-3 transition outline-none focus:border-emerald-300/80 focus:ring-2 focus:ring-emerald-300/25"
                >
                  <option>Forex</option>
                  <option>Crypto</option>
                </select>
              </label>

              <label className="text-sm">
                <span className="mb-2 block text-slate-300">Direction</span>
                <select
                  value={direction}
                  onChange={(e) => setDirection(e.target.value as Direction)}
                  className="h-11 w-full rounded-xl border border-trade-border bg-trade-bg px-3 transition outline-none focus:border-emerald-300/80 focus:ring-2 focus:ring-emerald-300/25"
                >
                  <option>Long</option>
                  <option>Short</option>
                </select>
              </label>

              <label className="text-sm">
                <span className="mb-2 block text-slate-300">Entry</span>
                <input
                  type="text"
                  inputMode="decimal"
                  value={entryInput}
                  onChange={(e) => setEntryInput(e.target.value)}
                  placeholder="e.g. 1.0842 or 108,245.50"
                  className="h-11 w-full rounded-xl border border-trade-border bg-trade-bg px-3 transition outline-none focus:border-emerald-300/80 focus:ring-2 focus:ring-emerald-300/25"
                />
              </label>

              <label className="text-sm">
                <span className="mb-2 block text-slate-300">Stop</span>
                <input
                  type="text"
                  inputMode="decimal"
                  value={stopInput}
                  onChange={(e) => setStopInput(e.target.value)}
                  placeholder="e.g. 1.0807 or 107,800"
                  className="h-11 w-full rounded-xl border border-trade-border bg-trade-bg px-3 transition outline-none focus:border-emerald-300/80 focus:ring-2 focus:ring-emerald-300/25"
                />
              </label>

              <label className="text-sm">
                <span className="mb-2 block text-slate-300">Target</span>
                <input
                  type="text"
                  inputMode="decimal"
                  value={targetInput}
                  onChange={(e) => setTargetInput(e.target.value)}
                  placeholder="e.g. 1.0912 or 109,500"
                  className="h-11 w-full rounded-xl border border-trade-border bg-trade-bg px-3 transition outline-none focus:border-emerald-300/80 focus:ring-2 focus:ring-emerald-300/25"
                />
              </label>
            </div>

            <div className="mt-6 grid gap-2 border-t border-trade-border pt-4 text-sm">
              <p className="flex justify-between">
                <span className="text-slate-400">Risk : Reward</span>
                <span>1:{rr.toFixed(2)}</span>
              </p>
              <p className="flex justify-between">
                <span className="text-slate-400">Verdict</span>
                <span className={`rounded-full border px-2 py-0.5 text-xs font-semibold ${verdictClass(verdict)}`}>
                  {verdict}
                </span>
              </p>
              <p className="flex justify-between">
                <span className="text-slate-400">Auto size</span>
                <span>{sizeText}</span>
              </p>
              <p className="flex justify-between">
                <span className="text-slate-400">If TP hit</span>
                <span className="text-emerald-300">{money(projectedTp)}</span>
              </p>
              <p className="flex justify-between">
                <span className="text-slate-400">If SL hit</span>
                <span className="text-red-300">{money(projectedSl)}</span>
              </p>
            </div>

            {error ? <p className="mt-3 text-sm text-red-300">{error}</p> : null}

            <button
              type="submit"
              className="animate-pulse-glow mt-5 min-h-11 rounded-full bg-trade-accent px-5 py-2 text-sm font-semibold text-white transition hover:opacity-90 disabled:opacity-50"
              disabled={Boolean(lockReason)}
            >
              Log trade
            </button>
          </form>

          <div className="animate-fade-up rounded-2xl border border-trade-border bg-trade-surface/70 p-4 shadow-[0_10px_40px_rgba(0,0,0,0.2)] [animation-delay:220ms] sm:p-6">
            <h2 className="text-xl font-semibold">Open Trades</h2>
            <p className="mt-2 text-sm text-slate-300">Max 3 open at once. Carried trades lock new entries.</p>
            <div className="mt-4 space-y-3">
              {openTrades.length === 0 ? <p className="text-sm text-slate-400">No open trades.</p> : null}
              {openTrades.map((trade) => (
                <div key={trade.id} className="rounded-xl border border-trade-border bg-trade-bg p-3 text-sm">
                  <p className="font-medium">
                    {trade.pair} {trade.direction}
                  </p>
                  <p className="mt-1 text-slate-300">
                    1:{trade.rr.toFixed(2)} · {trade.verdict} · {trade.sizeText}
                  </p>
                  <p className="mt-1 text-slate-400">
                    E {trade.entry} · S {trade.stop} · T {trade.target}
                  </p>
                  {trade.carried ? <p className="mt-1 text-amber-300">Carried overnight</p> : null}
                  <p className="mt-2">
                    <span className={`rounded-full border px-2 py-0.5 text-xs font-medium ${statusClass(trade.status)}`}>{trade.status}</span>
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => closeTrade(trade.id, "TP hit")}
                      className="min-h-10 rounded-full border border-emerald-400/50 px-3 py-1 text-xs text-emerald-300 transition hover:bg-emerald-500/10"
                    >
                      TP hit
                    </button>
                    <button
                      type="button"
                      onClick={() => closeTrade(trade.id, "SL hit")}
                      className="min-h-10 rounded-full border border-red-400/50 px-3 py-1 text-xs text-red-300 transition hover:bg-red-500/10"
                    >
                      SL hit
                    </button>
                    <button
                      type="button"
                      onClick={() => closeTrade(trade.id, "Closed")}
                      className="min-h-10 rounded-full border border-trade-border px-3 py-1 text-xs transition hover:border-emerald-300/80"
                    >
                      Manual close
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="animate-drift rounded-2xl border border-trade-border bg-trade-surface/70 p-4 shadow-[0_10px_40px_rgba(0,0,0,0.2)] sm:p-6">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xl font-semibold">Journal</h2>
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-sm text-slate-300">Snapshot at entry, settled at close.</p>
              <input
                type="date"
                value={historyStartDate}
                onChange={(e) => setHistoryStartDate(e.target.value)}
                className="h-10 rounded-xl border border-trade-border bg-trade-bg px-3 text-xs text-slate-200"
                aria-label="History start date"
              />
              <input
                type="date"
                value={historyEndDate}
                onChange={(e) => setHistoryEndDate(e.target.value)}
                className="h-10 rounded-xl border border-trade-border bg-trade-bg px-3 text-xs text-slate-200"
                aria-label="History end date"
              />
              <button
                type="button"
                onClick={() => {
                  setHistoryStartDate("");
                  setHistoryEndDate("");
                }}
                className="min-h-10 rounded-full border border-trade-border px-3 py-1 text-xs font-semibold transition hover:border-emerald-300/80"
              >
                View all
              </button>
              <button
                type="button"
                onClick={clearHistory}
                className="min-h-10 rounded-full border border-trade-border px-3 py-1 text-xs font-semibold transition hover:border-rose-300/80 hover:text-rose-200"
              >
                Clear history
              </button>
            </div>
          </div>
          <div className="hidden overflow-x-auto md:block">
            <table className="min-w-full text-left text-sm">
              <thead className="text-slate-400">
                <tr className="border-b border-trade-border">
                  <th className="py-2 font-medium">Date</th>
                  <th className="py-2 font-medium">Pair</th>
                  <th className="py-2 font-medium">Dir</th>
                  <th className="py-2 font-medium">RR</th>
                  <th className="py-2 font-medium">Setup</th>
                  <th className="py-2 font-medium">Verdict</th>
                  <th className="py-2 font-medium">Size</th>
                  <th className="py-2 font-medium">P / L</th>
                  <th className="py-2 font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {filteredHistoryTrades.length === 0 ? (
                  <tr>
                    <td className="py-3 text-slate-400" colSpan={9}>
                      No trade history in this period.
                    </td>
                  </tr>
                ) : null}
                {filteredHistoryTrades.map((trade) => (
                  <tr key={trade.id} className="border-b border-trade-border/60">
                    <td className="py-2 text-xs text-slate-300">{trade.openedOn}</td>
                    <td className="py-2">{trade.pair}</td>
                    <td className="py-2">{trade.direction}</td>
                    <td className="py-2">1:{trade.rr.toFixed(2)}</td>
                    <td className="py-2 text-xs text-slate-300">E {trade.entry} / S {trade.stop} / T {trade.target}</td>
                    <td className="py-2">
                      <span className={`rounded-full border px-2 py-0.5 text-xs font-semibold ${verdictClass(trade.verdict)}`}>
                        {trade.verdict}
                      </span>
                    </td>
                    <td className="py-2">{trade.sizeText}</td>
                    <td className={`py-2 ${trade.pnl < 0 ? "text-red-300" : trade.pnl > 0 ? "text-emerald-300" : "text-slate-300"}`}>
                      {trade.status === "Open" ? "open" : money(trade.pnl)}
                    </td>
                    <td className="py-2">
                      <span className={`rounded-full border px-2 py-0.5 text-xs ${statusClass(trade.status)}`}>{trade.status}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="space-y-3 md:hidden">
            {filteredHistoryTrades.length === 0 ? <p className="text-sm text-slate-400">No trade history in this period.</p> : null}
            {filteredHistoryTrades.map((trade) => (
              <article key={trade.id} className="rounded-xl border border-trade-border bg-trade-bg p-3 text-sm">
                <p className="font-medium">
                  {trade.pair} · {trade.direction}
                </p>
                <p className="mt-1 text-xs text-slate-400">{trade.openedOn}</p>
                <p className="mt-1 text-slate-300">
                  RR 1:{trade.rr.toFixed(2)} · {trade.verdict} · {trade.sizeText}
                </p>
                <p className="mt-1 text-slate-400">E {trade.entry} / S {trade.stop} / T {trade.target}</p>
                <p className={`mt-1 ${trade.pnl < 0 ? "text-red-300" : trade.pnl > 0 ? "text-emerald-300" : "text-slate-300"}`}>
                  {trade.status === "Open" ? "open" : money(trade.pnl)} · {trade.status}
                </p>
              </article>
            ))}
          </div>
        </section>
      </main>

      <div className="safe-area-bottom fixed inset-x-0 bottom-0 z-40 border-t border-trade-border bg-trade-bg/95 p-3 backdrop-blur sm:hidden">
        <div className="mx-auto flex w-full max-w-6xl gap-2">
          <button
            onClick={scrollToForm}
            className="min-h-11 flex-1 rounded-full bg-trade-accent px-4 text-sm font-semibold text-white"
          >
            New trade
          </button>
          <button
            onClick={advanceDay}
            className="min-h-11 flex-1 rounded-full border border-trade-border bg-trade-surface px-4 text-sm font-semibold"
          >
            Next day
          </button>
        </div>
      </div>

      <footer className="px-4 pb-24 pt-4 text-center sm:px-6 sm:pb-6">
        <div className="mx-auto flex max-w-6xl flex-col items-center gap-3 border-t border-trade-border pt-6">
          <p className="text-xs text-slate-400">Application created by Tubosun Olaoluwa Ajayi (TOA)</p>
        </div>
      </footer>
      <Analytics />
    </div>
  );
}
