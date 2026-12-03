/**
 * Thin gold strip that tells a viewer this build is a demo: every slip, SMS and
 * UPI reference on screen is synthetic. The layout only mounts it when
 * NEXT_PUBLIC_DEMO=1, and the component re-checks the flag so it can never leak
 * into a real deployment by accident.
 */
export function DemoBanner() {
  if (process.env.NEXT_PUBLIC_DEMO !== "1") return null;

  return (
    <div
      role="status"
      className="border-b-[2px] border-[#B99420] bg-[var(--gold)] px-3 py-1.5 text-center"
    >
      <p className="font-sketch text-[11px] font-bold tracking-[0.12em] text-[#6B4A08] uppercase sm:text-xs">
        DEMO MODE: Synthetic data, simulated SMS/UPI
      </p>
    </div>
  );
}
