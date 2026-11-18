"use client";

import { useApp } from "@/components/providers/AppProvider";
import { formatDate, formatDateTime } from "@/lib/i18n/format";

export function LocalizedDateTime({
  value,
  includeTime = false,
}: {
  value: string;
  includeTime?: boolean;
}) {
  const { language } = useApp();
  return <>{includeTime ? formatDateTime(value, language) : formatDate(value, language)}</>;
}
