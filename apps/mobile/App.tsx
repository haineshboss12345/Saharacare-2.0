import { useEffect, useState } from "react";
import { ActivityIndicator, AppState, BackHandler, KeyboardAvoidingView, Linking, Platform, ScrollView, Text, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import * as SecureStore from "expo-secure-store";
import type { Session } from "@supabase/supabase-js";
import { configured, supabase } from "./src/supabase";
import { loadProfile } from "./src/api";
import type { Language, Profile } from "./src/contracts";
import { Booking } from "./src/Booking";
import { Appointments, Dashboard, Family, Medicines, Notifications } from "./src/Screens";
import { Button, Card, Feedback, Field, LoadState, palette, styles, useResource, Words } from "./src/ui";
import { publicPolicyUrl } from "./src/policy-links";

function SignIn({ language }: { language: Language }) {
  const ne = language === "ne", [email, setEmail] = useState(""), [password, setPassword] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null);
  return <Card><Words heading language={language} en="Welcome back" ne="स्वागत छ" /><Field label={ne ? "इमेल" : "Email"} keyboardType="email-address" autoComplete="email" autoCapitalize="none" value={email} onChangeText={setEmail} editable={!busy} maxLength={254} /><Field label={ne ? "पासवर्ड" : "Password"} secureTextEntry autoComplete="current-password" value={password} onChangeText={setPassword} editable={!busy} maxLength={200} /><Feedback language={language} code={error} /><Button disabled={busy || !email.trim() || !password} onPress={() => {
    setBusy(true); setError(null);
    void supabase!.auth.signInWithPassword({ email: email.trim(), password }).then(({ error }) => { if (error) setError("sign_in"); else setPassword(""); }).catch(() => setError("unavailable")).finally(() => setBusy(false));
  }}>{busy ? (ne ? "प्रवेश गर्दैछ" : "Signing in…") : (ne ? "प्रवेश गर्नुहोस्" : "Sign in")}</Button><Words language={language} en="Use your existing SaharaCare account. This native preview does not yet support registration or password recovery." ne="आफ्नो सहाराकेयर खाता प्रयोग गर्नुहोस्। यो नेटिभ पूर्वावलोकनमा नयाँ खाता र पासवर्ड पुनःप्राप्ति अझै उपलब्ध छैन।" /></Card>;
}
function PolicyLinks({ language }: { language: Language }) {
  const privacy = publicPolicyUrl(process.env.EXPO_PUBLIC_PRIVACY_POLICY_URL), deletion = publicPolicyUrl(process.env.EXPO_PUBLIC_ACCOUNT_DELETION_URL);
  return <View style={{ gap: 10 }}>{[[privacy, language === "ne" ? "गोपनीयता नीति" : "Privacy policy"], [deletion, language === "ne" ? "खाता र डाटा हटाउने अनुरोध" : "Request account and data deletion"]].map(([url, label]) => url ? <Button key={label} secondary onPress={() => { void Linking.openURL(url).catch(() => {}); }}>{label}</Button> : null)}</View>;
}
function Portal({ session, language }: { session: Session; language: Language }) {
  // Token refresh must not unmount an in-progress booking or medicine draft.
  const resource = useResource(session.user.id, loadProfile);
  const [screen, setScreen] = useState("home"), [selectedPatient, setSelectedPatient] = useState<string | null>(null), [signOutError, setSignOutError] = useState<string | null>(null);
  const profile = resource.data;
  useEffect(() => {
    const listener = BackHandler.addEventListener("hardwareBackPress", () => { if (screen === "home") return false; setScreen("home"); return true; });
    return () => listener.remove();
  }, [screen]);
  const ne = language === "ne";
  if (!profile) return <ScrollView contentContainerStyle={styles.page}><LoadState resource={resource} language={language} />{resource.error ? <Button onPress={() => void supabase!.auth.signOut({ scope: "local" })}>{ne ? "बाहिर निस्कनुहोस्" : "Sign out"}</Button> : null}</ScrollView>;
  const patientId = profile.role === "patient" ? profile.id : selectedPatient ?? "";
  const props = { profile, language, patientId };
  const supported = profile.role === "patient" || profile.role === "caregiver" || profile.role === "doctor";
  const needPatient = profile.role === "caregiver" && !patientId;
  let content;
  if (screen === "settings" || !supported) content = <Card><Text style={styles.heading}>{profile.full_name}</Text><Words language={language} en="Native Android preview" ne="नेटिभ एन्ड्रोइड पूर्वावलोकन" /><Words language={language} en="Medical files, medical-summary PDFs, voice, push reminders and administration still need native integration. The existing web app is unchanged." ne="चिकित्सा फाइल, स्वास्थ्य सारांश पीडीएफ, आवाज, रिमाइन्डर र प्रशासनलाई नेटिभमा जोड्ने काम बाँकी छ। पहिलेको वेब एप यथावत् छ।" /><PolicyLinks language={language} /><Feedback language={language} code={signOutError} /><Button onPress={() => { void supabase!.auth.signOut({ scope: "local" }).then(({ error }) => { if (error) setSignOutError("unavailable"); }); }}>{ne ? "बाहिर निस्कनुहोस्" : "Sign out"}</Button></Card>;
  else if (profile.role === "doctor") content = <Appointments {...props} />;
  else if (screen === "links" || needPatient) content = <Family profile={profile} language={language} onPatient={id => { setSelectedPatient(id); setScreen("home"); }} />;
  else if (screen === "booking") content = <Booking patientId={patientId} language={language} onBooked={() => setScreen("appointments")} />;
  else if (screen === "medicines") content = <Medicines {...props} />;
  else if (screen === "appointments") content = <Appointments {...props} />;
  else if (screen === "notifications") content = <Notifications profile={profile} language={language} />;
  else content = <Dashboard {...props} navigate={setScreen} />;
  return <View style={{ flex: 1 }}><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.page} key={`${profile.id}:${patientId}:${screen}`}>{screen !== "home" ? <Button secondary onPress={() => setScreen("home")}>{ne ? "मुख्य पृष्ठ" : "Back to home"}</Button> : null}{content}</ScrollView><View style={{ borderTopWidth: 1, borderColor: palette.border, padding: 8, gap: 6, flexDirection: "row", backgroundColor: "white" }}>{[["home", ne ? "मुख्य" : "Home"], ["appointments", ne ? "भेट" : "Visits"], ["settings", ne ? "सेटिङ" : "Settings"]].map(([route, label]) => <View key={route} style={{ flex: 1 }}><Button secondary selected={screen === route} onPress={() => setScreen(route)}>{label}</Button></View>)}</View></View>;
}
export default function App() {
  const [language, setLanguage] = useState<Language>("ne"), [session, setSession] = useState<Session | null>(null), [ready, setReady] = useState(false);
  useEffect(() => {
    let alive = true;
    void SecureStore.getItemAsync("saharacare.language").then(value => { if (alive && (value === "en" || value === "ne")) setLanguage(value); }).catch(() => {});
    if (!supabase) { setReady(true); return; }
    void supabase.auth.getSession().then(({ data }) => { if (alive) { setSession(data.session); setReady(true); } }).catch(() => { if (alive) setReady(true); });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, next) => { if (alive) { setSession(next); setReady(true); } });
    if (AppState.currentState === "active") supabase.auth.startAutoRefresh();
    const appState = AppState.addEventListener("change", state => { if (state === "active") supabase!.auth.startAutoRefresh(); else supabase!.auth.stopAutoRefresh(); });
    return () => { alive = false; subscription.unsubscribe(); appState.remove(); supabase?.auth.stopAutoRefresh(); };
  }, []);
  function selectLanguage(value: Language) { setLanguage(value); void SecureStore.setItemAsync("saharacare.language", value).catch(() => {}); }
  return <SafeAreaProvider><SafeAreaView style={{ flex: 1, backgroundColor: palette.background }}><StatusBar style="dark" /><KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
    <View style={{ padding: 12, gap: 8, borderBottomWidth: 1, borderColor: palette.border, backgroundColor: "white" }}><Text accessibilityRole="header" style={styles.heading}>SaharaCare</Text><View style={styles.row}><Button secondary selected={language === "ne"} onPress={() => selectLanguage("ne")}>नेपाली</Button><Button secondary selected={language === "en"} onPress={() => selectLanguage("en")}>English</Button></View></View>
    {!ready ? <ActivityIndicator color={palette.green} size="large" /> : !configured ? <View style={styles.page}><Feedback code="configuration" language={language} /></View> : session ? <Portal key={session.user.id} session={session} language={language} /> : <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.page}><SignIn language={language} /><PolicyLinks language={language} /></ScrollView>}
  </KeyboardAvoidingView></SafeAreaView></SafeAreaProvider>;
}
