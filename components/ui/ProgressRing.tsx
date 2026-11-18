"use client";
import { useApp } from "@/components/providers/AppProvider";
import { formatNumber } from "@/lib/i18n/format";

export function ProgressRing({ value, label, emptyLabel }: { value: number | null; label: string; emptyLabel: string }) {
  const { language } = useApp();
  const radius = 51; const circumference = 2 * Math.PI * radius; const safeValue = value ?? 0; const offset = circumference - (safeValue / 100) * circumference;
  return <div className="relative grid h-36 w-36 place-items-center" role="img" aria-label={value === null ? `${label}: ${emptyLabel}` : `${label}: ${formatNumber(value, language)}%`}><svg className="h-full w-full -rotate-90 text-primary" viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r={radius} fill="none" stroke="currentColor" strokeWidth="10" className="text-blue-100 dark:text-blue-900" /><circle cx="60" cy="60" r={radius} fill="none" stroke="currentColor" strokeWidth="10" strokeLinecap="round" strokeDasharray={circumference} strokeDashoffset={offset} /></svg><span className="absolute text-3xl font-extrabold">{value === null ? "—" : `${formatNumber(value, language)}%`}</span></div>;
}
