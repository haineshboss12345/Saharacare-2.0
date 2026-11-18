"use client";
import { useApp } from "@/components/providers/AppProvider";
import { formatMoney } from "@/lib/i18n/format";
import { consultationEstimate } from "@/lib/directory/consultation-estimate";
export function ConsultationEstimate({ fee, currency }: { fee: number | null | undefined; currency: string | null | undefined }) {
  const { language, t } = useApp();
  const estimate = consultationEstimate(fee, currency);
  if (!estimate) return <p className="text-sm text-muted">{t("guidanceFeeUnknown")}</p>;
  const ne = language === "ne";
  return <div className="space-y-1 text-sm leading-relaxed" data-fee-estimate>
    <p>{ne ? "चिकित्सकको शुल्क" : "Doctor fee"}: {formatMoney(estimate.base, currency, language)}</p>
    <p>{ne ? "प्लेटफर्म शुल्क (१०%)" : "Platform fee (10%)"}: {formatMoney(estimate.platform, currency, language)}</p>
    <p className="font-bold">{ne ? "अनुमानित जम्मा" : "Estimated total"}: {formatMoney(estimate.total, currency, language)}</p>
    <p className="text-xs text-muted">{ne ? "अनुमान मात्र। यो शुल्क बुकिङमा सुरक्षित वा अनलाइन असुल गरिएको छैन।" : "Estimate only. The platform fee is not saved to the booking or collected online."}</p>
  </div>;
}
