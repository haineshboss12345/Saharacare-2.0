import { HistorySettingsLink } from "@/components/history/HistorySettingsLink";
import { getOwnDoseAnalytics } from "@/lib/data/analytics";
import { MedicationHistory } from "@/components/history/MedicationHistory";
import { DataErrorState } from "@/components/ui/DataState";
export default async function HistoryPage() {
  const result = await getOwnDoseAnalytics();
  return <main className="mx-auto max-w-4xl space-y-6 px-4 py-8"><HistorySettingsLink />{result.error ? <DataErrorState messageKey="todayDoseError" /> : <MedicationHistory history={result.data.history} />}</main>;
}
