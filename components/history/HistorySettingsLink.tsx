"use client";
import Link from "next/link";
import { useApp } from "@/components/providers/AppProvider";
export function HistorySettingsLink() {
  const { t } = useApp();
  return <Link href="/settings" className="inline-flex min-h-11 items-center font-bold text-primary">← {t("settings")}</Link>;
}
