import { useEffect, useRef, useState } from "react";
import { Alert, Text, View } from "react-native";
import * as Crypto from "expo-crypto";
import * as api from "./api";
import { careDay, displayInstant, type Language, type Provider, type Quote, type Slot } from "./contracts";
import { Button, Card, Feedback, Field, LoadState, styles, useResource, Words } from "./ui";

export function Booking({ patientId, language, onBooked }: { patientId: string; language: Language; onBooked(): void }) {
  const ne = language === "ne", catalog = useResource("specialties", api.specialties);
  const [step, setStep] = useState(0), [specialty, setSpecialty] = useState<string | null>(null), [rows, setRows] = useState<Provider[]>([]), [provider, setProvider] = useState<Provider | null>(null);
  const [date, setDate] = useState(careDay()), [quote, setQuote] = useState<Quote | null>(null), [slots, setSlots] = useState<Slot[]>([]), [slot, setSlot] = useState<Slot | null>(null);
  const [purpose, setPurpose] = useState(""), [symptoms, setSymptoms] = useState(""), [help, setHelp] = useState(false), [urgent, setUrgent] = useState(false), [helpStatus, setHelpStatus] = useState("");
  const [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null), [result, setResult] = useState<string | null>(null);
  const lock = useRef(false), alive = useRef(true), requestId = useRef(Crypto.randomUUID()), request = useRef<AbortController | null>(null);
  useEffect(() => { alive.current = true; return () => { alive.current = false; request.current?.abort(); }; }, []);
  async function perform(action: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true; setBusy(true); setError(null);
    try { await action(); } catch (error) { if (alive.current) setError(error instanceof api.CareError ? error.code : "unavailable"); }
    finally { lock.current = false; if (alive.current) setBusy(false); }
  }
  async function loadTimes(day: string) {
    if (!provider) return;
    const response = await api.available(provider, day, patientId);
    if (!alive.current) return;
    setQuote(response.quote); setSlots(response.slots); setSlot(null); setDate(day); requestId.current = Crypto.randomUUID();
  }
  const heading = [ne ? "कस्तो सेवा चाहिन्छ?" : "Choose care", ne ? "चिकित्सक छान्नुहोस्" : "Choose a doctor", ne ? "समय छान्नुहोस्" : "Choose a time", ne ? "हेरेर बुक गर्नुहोस्" : "Review and book"][step];
  if (result) return <Card><Words heading language={language} en={result === "confirmed" ? "Appointment confirmed" : "Appointment requested"} ne={result === "confirmed" ? "अपोइन्टमेन्ट निश्चित भयो" : "अपोइन्टमेन्ट अनुरोध पठाइयो"} /><Button onPress={onBooked}>{ne ? "अपोइन्टमेन्ट हेर्नुहोस्" : "View appointments"}</Button></Card>;
  return <View style={{ gap: 14 }}>
    <Text style={styles.muted}>{ne ? `चरण ${["१", "२", "३", "४"][step]} / ४` : `Step ${step + 1} of 4`}</Text>
    <Text accessibilityRole="header" style={styles.title}>{heading}</Text>
    {urgent ? <Card><Text accessibilityRole="alert" style={styles.error}>{ne ? "तुरुन्त स्वास्थ्यकर्मीको सहायता लिनुहोस्। नजिकको आकस्मिक कक्ष वा स्थानीय आपत्कालीन सेवामा सम्पर्क गर्नुहोस्। सामान्य बुकिङको प्रतीक्षा नगर्नुहोस्।" : "Seek professional help immediately. Contact your nearest emergency department or local emergency services. Do not wait for a routine booking."}</Text></Card> : null}
    <Feedback code={error} language={language} />
    {step === 0 ? <>
      <LoadState resource={catalog} language={language} />
      {!urgent ? (catalog.data ?? []).map(item => <Button key={item.id} secondary selected={specialty === item.id} disabled={busy} onPress={() => { setSpecialty(item.id); setRows([]); setProvider(null); }}>{ne ? item.name_ne : item.name_en}</Button>) : null}
      {!catalog.loading && !catalog.error && !catalog.data?.length ? <Words language={language} en="No specialties are available yet." ne="अहिले विशेषज्ञता उपलब्ध छैन।" /> : null}
      <Button secondary disabled={busy} onPress={() => setHelp(value => !value)}>{ne ? "छान्न मद्दत चाहिन्छ?" : "Help me choose"}</Button>
      {help ? <Card>
        <Words language={language} en="Your symptoms go to Google Gemini. Do not include your name. AI is not a doctor." ne="तपाईंको लक्षण गुगल जेमिनिमा पठाइन्छ। नाम नलेख्नुहोस्। एआई चिकित्सक होइन।" />
        <Field label={ne ? "के समस्या छ?" : "What is bothering you?"} multiline maxLength={2000} value={symptoms} onChangeText={setSymptoms} editable={!busy} />
        <Button disabled={busy || !symptoms.trim()} onPress={() => void perform(async () => {
          request.current?.abort(); request.current = new AbortController();
          const timer = setTimeout(() => request.current?.abort(), 30000);
          try {
            const guidance = await api.guide(symptoms, patientId, request.current.signal);
            if (!alive.current) return;
            if (["urgent", "emergency"].includes(guidance.status)) { setUrgent(true); setRows([]); setProvider(null); return; }
            setHelpStatus(guidance.status);
            if (guidance.status === "matches") { setRows(guidance.providers.filter(row => row.doctor_profile_id && row.affiliation_id)); setSpecialty(null); setProvider(null); }
          } finally { clearTimeout(timer); }
        })}>{ne ? "सुझाव लिनुहोस्" : "Get guidance"}</Button>
        {helpStatus ? <Words language={language} en={helpStatus === "matches" ? "Matching care is ready. Continue to see doctors." : "We need more information. Choose a specialty or ask a clinician."} ne={helpStatus === "matches" ? "मिल्दो सेवा भेटियो। चिकित्सक हेर्न अगाडि जानुहोस्।" : "थप जानकारी चाहिन्छ। विशेषज्ञता छान्नुहोस् वा स्वास्थ्यकर्मीसँग सोध्नुहोस्।"} /> : null}
      </Card> : null}
      {!urgent ? <Button disabled={busy || (!specialty && !rows.length)} onPress={() => void perform(async () => {
        if (specialty) { const matches = await api.providers(specialty); if (!alive.current) return; setRows(matches); }
        setStep(1);
      })}>{ne ? "अगाडि" : "Continue"}</Button> : null}
    </> : null}
    {step === 1 ? <>
      {!rows.length ? <Words language={language} en="No eligible doctors match. Go back and choose another specialty." ne="योग्य चिकित्सक भेटिएनन्। पछाडि गएर अर्को विशेषज्ञता छान्नुहोस्।" /> : null}
      {rows.map(item => <Card key={`${item.provider_id}:${item.affiliation_id}:${item.specialty_id}`}>
        <Text style={styles.heading}>{item.display_name}</Text>
        <Text style={styles.text}>{ne ? item.specialty_name_ne : item.specialty_name_en}{"\n"}{item.facility_name}</Text>
        <Text style={styles.text}>{item.fee_amount === null ? (ne ? "शुल्क निश्चित छैन" : "Fee not provided") : `${item.currency} ${new Intl.NumberFormat(ne ? "ne-NP-u-nu-deva" : "en").format(item.fee_amount)}`}</Text>
        {item.is_sponsored ? <Text style={styles.muted}>{ne ? item.sponsorship_label_ne : item.sponsorship_label_en}</Text> : null}
        {item.is_demo ? <Words language={language} en="Fictional demo" ne="काल्पनिक नमुना" /> : null}
        <View style={styles.row}><Button secondary disabled={busy} selected={provider === item} onPress={() => { setProvider(item); setQuote(null); setSlot(null); }}>{ne ? "छान्नुहोस्" : "Select doctor"}</Button><Button secondary onPress={() => Alert.alert(item.display_name, `${item.facility_name}\n${ne ? item.specialty_name_ne : item.specialty_name_en}`)}>{ne ? "विवरण" : "View details"}</Button></View>
      </Card>)}
      <Button disabled={busy || !provider} onPress={() => void perform(async () => { await loadTimes(date); if (alive.current) setStep(2); })}>{ne ? "अगाडि" : "Continue"}</Button>
    </> : null}
    {step === 2 ? <>
      <Text style={styles.muted}>{quote?.timeZone}</Text>
      <View style={styles.row}>{Array.from({ length: 7 }, (_, i) => careDay(i)).map(day => <Button key={day} secondary selected={date === day} disabled={busy} onPress={() => void perform(() => loadTimes(day))}>{new Intl.DateTimeFormat(ne ? "ne-NP-u-nu-deva" : "en-GB", { timeZone: "Asia/Kathmandu", month: "short", day: "numeric" }).format(new Date(`${day}T12:00:00+05:45`))}</Button>)}</View>
      <View style={styles.row}>{slots.map(item => <Button key={item.starts_at} secondary selected={slot === item} disabled={busy} onPress={() => { setSlot(item); requestId.current = Crypto.randomUUID(); }}>{new Intl.DateTimeFormat(ne ? "ne-NP-u-nu-deva" : "en-GB", { timeZone: quote!.timeZone, hour: "2-digit", minute: "2-digit" }).format(new Date(item.starts_at))}</Button>)}</View>
      {!slots.length ? <Words language={language} en="No free times. Choose another date." ne="खाली समय छैन। अर्को मिति छान्नुहोस्।" /> : null}
      <Button disabled={busy || !slot || !quote} onPress={() => setStep(3)}>{ne ? "अगाडि" : "Continue"}</Button>
    </> : null}
    {step === 3 && quote && slot ? <Card>
      <Text style={styles.heading}>{quote.providerName}</Text><Text style={styles.text}>{quote.facilityName}{"\n"}{displayInstant(slot.starts_at, language, quote.timeZone)}{"\n"}{quote.timeZone}</Text>
      <Text style={styles.text}>{quote.feeAmount === null ? (ne ? "शुल्क निश्चित छैन" : "Fee not provided") : `${quote.currency} ${new Intl.NumberFormat(ne ? "ne-NP-u-nu-deva" : "en").format(quote.feeAmount)}`}</Text>
      {provider?.is_sponsored ? <Text style={styles.muted}>{ne ? provider.sponsorship_label_ne : provider.sponsorship_label_en}</Text> : null}
      <Field label={ne ? "भेट्नुको कारण" : "Reason for visit"} value={purpose} maxLength={500} onChangeText={value => { setPurpose(value); requestId.current = Crypto.randomUUID(); }} editable={!busy} />
      <Words language={language} en="This sends a booking request. No online payment is taken." ne="यसले बुकिङ अनुरोध पठाउँछ। अनलाइन भुक्तानी लिइँदैन।" />
      <Button disabled={busy || !purpose.trim()} onPress={() => void perform(async () => {
        const saved = await api.book(quote, slot, patientId, purpose, requestId.current);
        if (alive.current) setResult(saved.status);
      })}>{busy ? (ne ? "पठाउँदैछ" : "Sending…") : (ne ? "अपोइन्टमेन्ट बुक गर्नुहोस्" : "Book appointment")}</Button>
      {error === "conflict" || error === "stale" ? <Button secondary disabled={busy} onPress={() => void perform(async () => { await loadTimes(date); if (alive.current) setStep(2); })}>{ne ? "नयाँ समय हेर्नुहोस्" : "Refresh available times"}</Button> : null}
    </Card> : null}
    <Button secondary disabled={busy} onPress={() => { setError(null); setStep(value => Math.max(0, value - 1)); }}>{ne ? "पछाडि" : "Back"}</Button>
  </View>;
}
