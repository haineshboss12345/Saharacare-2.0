import { useEffect, useRef, useState, type ReactNode } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View, type TextInputProps } from "react-native";
import type { Language } from "./contracts";

export const palette = { green: "#17615a", ink: "#153c38", muted: "#506b67", background: "#f5faf8", border: "#cedfd9", red: "#a52d2d" };
export const styles = StyleSheet.create({
  page: { padding: 16, gap: 14, paddingBottom: 32 },
  card: { borderWidth: 1, borderColor: palette.border, borderRadius: 14, padding: 16, gap: 10, backgroundColor: "white" },
  title: { color: palette.ink, fontSize: 25, fontWeight: "800", lineHeight: 34 },
  heading: { color: palette.ink, fontSize: 20, fontWeight: "700", lineHeight: 29 },
  text: { color: palette.ink, fontSize: 17, lineHeight: 26 },
  muted: { color: palette.muted, fontSize: 16, lineHeight: 25 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "center" },
  input: { minHeight: 52, borderWidth: 1, borderColor: palette.border, borderRadius: 10, padding: 12, fontSize: 18, color: palette.ink, backgroundColor: "white", textAlignVertical: "top" },
  button: { minHeight: 50, minWidth: 48, justifyContent: "center", alignItems: "center", borderRadius: 10, paddingHorizontal: 15, paddingVertical: 12, backgroundColor: palette.green, borderWidth: 1, borderColor: palette.green, flexShrink: 1 },
  secondary: { backgroundColor: "white", borderColor: palette.border },
  buttonText: { color: "white", fontSize: 17, lineHeight: 25, fontWeight: "700", textAlign: "center" },
  error: { color: palette.red, fontSize: 17, lineHeight: 26 },
});
export function Button({ children, onPress, disabled, secondary, selected }: { children: ReactNode; onPress(): void; disabled?: boolean; secondary?: boolean; selected?: boolean }) {
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled: Boolean(disabled), selected }} disabled={disabled} onPress={onPress} style={({ pressed }) => [styles.button, secondary && !selected ? styles.secondary : null, { opacity: disabled ? 0.5 : pressed ? 0.75 : 1 }]}>
    <Text style={[styles.buttonText, secondary && !selected ? { color: palette.green } : null]}>{children}</Text>
  </Pressable>;
}
export function Card({ children }: { children: ReactNode }) { return <View style={styles.card}>{children}</View>; }
export function Field({ label, ...props }: TextInputProps & { label: string }) {
  return <View style={{ gap: 5 }}><Text style={styles.text}>{label}</Text><TextInput accessibilityLabel={label} placeholderTextColor={palette.muted} style={styles.input} {...props} /></View>;
}
export function Words({ en, ne, language, heading = false }: { en: string; ne: string; language: Language; heading?: boolean }) {
  return <Text accessibilityRole={heading ? "header" : undefined} style={heading ? styles.heading : styles.text}>{language === "ne" ? ne : en}</Text>;
}
export function message(code: string, language: Language) {
  const dictionary: Record<string, [string, string]> = {
    conflict: ["That time was just booked. Choose another time.", "यो समय बुक भइसकेको छ। अर्को समय छान्नुहोस्।"],
    stale: ["Details changed. Go back and review a new time and fee.", "विवरण बदलिएको छ। नयाँ समय र शुल्क हेर्न पछाडि जानुहोस्।"],
    denied: ["Your account cannot do this.", "तपाईंको खातालाई यो अनुमति छैन।"],
    sign_in: ["Please sign in again.", "कृपया फेरि प्रवेश गर्नुहोस्।"],
    api_configuration: ["AI is not connected in this build. You can still choose a specialty.", "यो संस्करणमा एआई जोडिएको छैन। विशेषज्ञता आफैँ छान्न सक्नुहुन्छ।"],
    review_required: ["AI guidance is awaiting clinical review. Choose a specialty instead.", "एआई सुझावको चिकित्सकीय समीक्षा बाँकी छ। विशेषज्ञता आफैँ छान्नुहोस्।"],
    invalid_times: ["Use 24-hour times, for example 08:00, 20:00.", "२४ घण्टाको समय लेख्नुहोस्, जस्तै ०८:००, २०:००।"],
    configuration: ["This build needs its Supabase URL and publishable key.", "यो संस्करणमा सुपाबेसको ठेगाना र सार्वजनिक कुञ्जी चाहिन्छ।"],
  };
  return (dictionary[code] ?? ["We couldn’t finish. Check your connection and try again.", "काम पूरा भएन। इन्टरनेट जाँचेर फेरि प्रयास गर्नुहोस्।"])[language === "ne" ? 1 : 0];
}
export function Feedback({ code, language }: { code: string | null; language: Language }) {
  return code ? <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={styles.error}>{message(code, language)}</Text> : null;
}
export function useResource<T>(key: string, loader: () => Promise<T>) {
  const [data, setData] = useState<T | null>(null), [error, setError] = useState<string | null>(null), [loading, setLoading] = useState(true), [revision, setRevision] = useState(0);
  const task = useRef(loader); task.current = loader;
  useEffect(() => {
    let active = true;
    setData(null); setLoading(true); setError(null);
    task.current().then(value => { if (active) setData(value); }).catch(error => { if (active) setError(error?.code ?? "unavailable"); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [key, revision]);
  return { data, error, loading, reload: () => setRevision(value => value + 1) };
}
export function LoadState({ resource, language }: { resource: { loading: boolean; error: string | null; reload(): void }; language: Language }) {
  if (resource.loading) return <ActivityIndicator size="large" color={palette.green} accessibilityLabel={language === "ne" ? "खुल्दैछ" : "Loading"} />;
  return resource.error ? <Card><Feedback code={resource.error} language={language} /><Button onPress={resource.reload}>{language === "ne" ? "फेरि प्रयास" : "Retry"}</Button></Card> : null;
}
