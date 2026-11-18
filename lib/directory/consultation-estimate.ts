// Presentation-only estimate, not a payment or a persisted booking snapshot.
export function consultationEstimate(fee: number | null | undefined, currency: string | null | undefined) {
  if (fee == null || !Number.isFinite(fee) || fee < 0 || !currency || !/^[A-Z]{3}$/.test(currency)) return null;
  const decimals = new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions().maximumFractionDigits ?? 2;
  const scale = 10 ** decimals;
  const baseMinor = Math.round(fee * scale);
  if (!Number.isSafeInteger(baseMinor)) return null;
  const platformMinor = Math.round(baseMinor / 10);
  if (!Number.isSafeInteger(baseMinor + platformMinor)) return null;
  return { base: baseMinor / scale, platform: platformMinor / scale, total: (baseMinor + platformMinor) / scale };
}
