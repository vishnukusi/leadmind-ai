export const cx = (...c: (string | false | null | undefined)[]) =>
  c.filter(Boolean).join(" ");

export const lakhFromInr = (amount?: number | null): string => {
  if (amount == null || Number.isNaN(amount)) return "Not set";
  if (amount >= 10_000_000) return `₹${+(amount / 10_000_000).toFixed(2)} Cr`;
  if (amount >= 100_000) return `₹${+(amount / 100_000).toFixed(1)} L`;
  return `₹${amount.toLocaleString("en-IN")}`;
};

export const lakh = (v: number): string =>
  v >= 100 ? `₹${+(v / 100).toFixed(2)} Cr` : `₹${+v.toFixed(1)} L`;

const ZONE = "Asia/Kolkata";

function parseSafeDate(iso?: string | null): Date | null {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

export const day = (iso?: string | null): string => {
  const d = parseSafeDate(iso);
  if (!d) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    timeZone: ZONE,
  }).format(d);
};

export const dayTime = (iso?: string | null): string => {
  const d = parseSafeDate(iso);
  if (!d) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    timeZone: ZONE,
  }).format(d);
};

export const initials = (name: string): string => {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  return parts
    .map((w) => w[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
};

export const budgetGapInr = (deltaInr?: number | null, withinBudget?: boolean): string => {
  if (withinBudget) return "Within budget";
  if (deltaInr == null || deltaInr <= 0) return "Above budget";
  return `${lakhFromInr(deltaInr)} over budget`;
};
