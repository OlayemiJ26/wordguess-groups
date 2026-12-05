export function Countdown({ ms, total }: { ms: number; total: number }) {
  const s = Math.ceil(ms / 1000);
  const cls = ms < 15000 ? "danger" : ms < total * 1000 * 0.25 ? "warn" : "";
  return (
    <span className={`timer ${cls}`}>
      ⏳ {Math.floor(s / 60)}:{String(s % 60).padStart(2, "0")}
    </span>
  );
}
