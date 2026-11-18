import { useRef, useState } from "react";
import { Alert, Text, View } from "react-native";
import * as api from "./api";
import { careDay, displayInstant, scheduleTimes, type Appointment, type Language, type Medication, type Profile, type Slot } from "./contracts";
import { Button, Card, Feedback, Field, LoadState, message, styles, useResource, Words } from "./ui";

type Props = { profile: Profile; language: Language; patientId: string };
function statusText(value: string, ne: boolean) {
  return ne ? ({ requested: "अनुरोध पठाइएको", confirmed: "निश्चित", completed: "पूरा", cancelled: "रद्द", taken: "लिइएको", scheduled: "तालिकामा", late: "ढिलो", missed: "छुटेको" } as Record<string, string>)[value] ?? value : value.charAt(0).toUpperCase() + value.slice(1);
}
export function Dashboard({ profile, language, patientId, navigate }: Props & { navigate(screen: string): void }) {
  const ne = language === "ne", data = useResource(`${profile.id}:${patientId}`, async () => {
    const [today, visits] = await Promise.all([api.doses(patientId, profile.role === "patient"), api.appointments(profile, patientId)]);
    return { today, visits };
  });
  const [pending, setPending] = useState(false), [error, setError] = useState<string | null>(null), lock = useRef(false);
  const nextDose = data.data?.today.find(row => !row.taken_at && row.status !== "taken");
  const nextVisit = data.data?.visits.find(row => Date.parse(row.starts_at) > Date.now() && ["requested", "confirmed"].includes(row.status));
  return <>
    <Text style={styles.title}>{profile.full_name}</Text><Words language={language} en="Your care today" ne="आजको स्वास्थ्य हेरचाह" />
    <LoadState resource={data} language={language} /><Feedback code={error} language={language} />
    {data.data ? <>
      <Card><Words heading language={language} en="Next medicine" ne="अर्को औषधि" />
        {nextDose ? <><Text style={styles.heading}>{nextDose.medications.name}</Text><Text style={styles.text}>{nextDose.medications.dosage}{"\n"}{displayInstant(nextDose.scheduled_at, language)}</Text>{nextDose.medications.instructions ? <Text style={styles.muted}>{nextDose.medications.instructions}</Text> : null}
          {profile.role === "patient" ? <Button disabled={pending} onPress={() => {
            if (lock.current) return; lock.current = true; setPending(true); setError(null);
            api.takeDose(nextDose.id).then(data.reload).catch(error => setError(error.code ?? "unavailable")).finally(() => { lock.current = false; setPending(false); });
          }}>{ne ? "मैले लिएँ" : "I took it"}</Button> : null}</> : <Words language={language} en="No remaining doses today." ne="आज लिन बाँकी औषधि छैन।" />}
      </Card>
      <Card><Words heading language={language} en="Next appointment" ne="अर्को अपोइन्टमेन्ट" />
        {nextVisit ? <><Text style={styles.heading}>{nextVisit.doctor?.full_name}</Text><Text style={styles.text}>{nextVisit.facility}{"\n"}{displayInstant(nextVisit.starts_at, language, nextVisit.booking_time_zone ?? "Asia/Kathmandu")}{"\n"}{statusText(nextVisit.status, ne)}</Text></> : <Words language={language} en="No upcoming appointment." ne="आउँदो अपोइन्टमेन्ट छैन।" />}
        <Button secondary onPress={() => navigate("appointments")}>{ne ? "अपोइन्टमेन्ट हेर्नुहोस्" : "View appointments"}</Button>
      </Card>
      <Words heading language={language} en="Your health essentials" ne="स्वास्थ्यका आवश्यक सेवा" />
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>{[["medicines", ne ? "औषधि" : "Medicines"], ["booking", ne ? "बुकिङ" : "Book care"], ["links", ne ? "परिवार" : "Family access"], ["notifications", ne ? "सूचना" : "Notifications"]].map(([route, label]) => <View key={route} style={{ width: "31%" }}><Button secondary onPress={() => navigate(route)}>{label}</Button></View>)}</View>
      <Button secondary onPress={data.reload}>{ne ? "ताजा गर्नुहोस्" : "Refresh"}</Button>
    </> : null}
  </>;
}
export function Medicines({ profile, language, patientId }: Props) {
  const ne = language === "ne", data = useResource(patientId, () => api.medications(patientId));
  const [editing, setEditing] = useState(false), [draft, setDraft] = useState<Medication | null>(null);
  const [name, setName] = useState(""), [dosage, setDosage] = useState(""), [instructions, setInstructions] = useState(""), [times, setTimes] = useState("08:00"), [days, setDays] = useState([0, 1, 2, 3, 4, 5, 6]);
  const [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null), lock = useRef(false);
  function edit(row: Medication | null) {
    setDraft(row); setName(row?.name ?? ""); setDosage(row?.dosage ?? ""); setInstructions(row?.instructions ?? "");
    setTimes(row?.medication_schedules?.map(schedule => schedule.scheduled_time.slice(0, 5)).join(", ") || "08:00");
    setDays(row?.medication_schedules?.[0]?.days_of_week.map(Number) ?? [0, 1, 2, 3, 4, 5, 6]); setEditing(true); setError(null);
  }
  async function perform(action: () => Promise<unknown>) {
    if (lock.current) return; lock.current = true; setBusy(true); setError(null);
    try { await action(); setEditing(false); data.reload(); } catch (error) { setError(error instanceof Error ? (error as api.CareError).code ?? error.message : "unavailable"); } finally { lock.current = false; setBusy(false); }
  }
  return <><Words heading language={language} en="Medicines" ne="औषधि" /><Feedback code={error} language={language} /><LoadState resource={data} language={language} />
    {profile.role === "patient" && !editing ? <Button onPress={() => edit(null)}>{ne ? "औषधि थप्नुहोस्" : "Add medicine"}</Button> : null}
    {editing ? <Card><Field label={ne ? "औषधिको नाम" : "Medicine name"} value={name} onChangeText={setName} maxLength={200} editable={!busy} /><Field label={ne ? "मात्रा (जस्तै ५ mg)" : "Dose (for example 5 mg)"} value={dosage} onChangeText={setDosage} maxLength={200} editable={!busy} /><Field label={ne ? "निर्देशन" : "Instructions"} value={instructions} onChangeText={setInstructions} maxLength={1000} editable={!busy} multiline /><Field label={ne ? "समय (०८:००, २०:००)" : "Times (08:00, 20:00)"} value={times} onChangeText={setTimes} editable={!busy} maxLength={64} />
      <View style={styles.row}>{(ne ? ["आइत", "सोम", "मङ्गल", "बुध", "बिही", "शुक्र", "शनि"] : ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]).map((day, i) => <Button key={i} secondary selected={days.includes(i)} disabled={busy} onPress={() => setDays(values => values.includes(i) ? values.filter(value => value !== i) : [...values, i].sort())}>{day}</Button>)}</View>
      <Button disabled={busy || !name.trim() || !dosage.trim() || !days.length} onPress={() => void perform(() => api.saveMedicine({ id: draft?.id, name, dosage, instructions, times: scheduleTimes(times), days }))}>{ne ? "सुरक्षित गर्नुहोस्" : "Save medicine"}</Button><Button secondary disabled={busy} onPress={() => setEditing(false)}>{ne ? "रद्द" : "Cancel"}</Button>
    </Card> : (data.data ?? []).map(row => <Card key={row.id}><Text style={styles.heading}>{row.name}</Text><Text style={styles.text}>{row.dosage}</Text>{row.instructions ? <Text style={styles.text}>{row.instructions}</Text> : null}<Text style={styles.muted}>{row.medication_schedules?.map(schedule => schedule.scheduled_time.slice(0, 5)).join(", ")}</Text><Words language={language} en={row.active ? "Active" : "Inactive"} ne={row.active ? "सक्रिय" : "निष्क्रिय"} />{profile.role === "patient" ? <View style={styles.row}><Button secondary disabled={busy} onPress={() => edit(row)}>{ne ? "सम्पादन" : "Edit"}</Button><Button secondary disabled={busy} onPress={() => void perform(() => api.setMedicineActive(row.id, !row.active))}>{row.active ? (ne ? "रोक्नुहोस्" : "Deactivate") : (ne ? "सक्रिय पार्नुहोस्" : "Activate")}</Button></View> : null}</Card>)}
    {data.data?.length === 0 ? <Words language={language} en="No medicines saved." ne="कुनै औषधि सुरक्षित छैन।" /> : null}
  </>;
}
export function Appointments({ profile, language, patientId }: Props) {
  const ne = language === "ne", data = useResource(`${profile.id}:${patientId}`, () => api.appointments(profile, patientId));
  const [error, setError] = useState<string | null>(null), [busy, setBusy] = useState(false), [selected, setSelected] = useState<Appointment | null>(null), [slots, setSlots] = useState<Slot[]>([]), [slot, setSlot] = useState<Slot | null>(null), [day, setDay] = useState(careDay());
  const lock = useRef(false);
  async function perform(action: () => Promise<unknown>) {
    if (lock.current) return; lock.current = true; setBusy(true); setError(null);
    try { await action(); } catch (error) { setError((error as api.CareError).code ?? "unavailable"); } finally { lock.current = false; setBusy(false); }
  }
  return <><Words heading language={language} en="Appointments" ne="अपोइन्टमेन्ट" /><LoadState resource={data} language={language} /><Feedback code={error} language={language} />
    {selected ? <Card><Text style={styles.heading}>{selected.doctor?.full_name}</Text><Text style={styles.text}>{selected.facility}</Text><View style={styles.row}>{Array.from({ length: 7 }, (_, i) => careDay(i)).map(value => <Button key={value} secondary disabled={busy} selected={day === value} onPress={() => void perform(async () => { setDay(value); setSlot(null); setSlots(await api.replacementSlots(selected, value)); })}>{value}</Button>)}</View><View style={styles.row}>{slots.map(value => <Button secondary key={value.starts_at} selected={slot === value} disabled={busy} onPress={() => setSlot(value)}>{displayInstant(value.starts_at, language, selected.booking_time_zone ?? "Asia/Kathmandu")}</Button>)}</View><Button disabled={busy || !slot} onPress={() => void perform(async () => { await api.reschedule(selected.id, slot!.starts_at); setSelected(null); data.reload(); })}>{ne ? "नयाँ समय निश्चित गर्नुहोस्" : "Confirm new time"}</Button><Button secondary disabled={busy} onPress={() => setSelected(null)}>{ne ? "पछाडि" : "Back"}</Button></Card> : null}
    {(data.data ?? []).map(row => <Card key={row.id}><Text style={styles.heading}>{profile.role === "doctor" ? row.patient?.full_name : row.doctor?.full_name}</Text><Text style={styles.text}>{row.facility}{"\n"}{displayInstant(row.starts_at, language, row.booking_time_zone ?? "Asia/Kathmandu")}{"\n"}{row.purpose}</Text><Text style={styles.heading}>{statusText(row.status, ne)}</Text>{row.booked_fee_amount !== null ? <Text style={styles.text}>{row.booked_currency} {row.booked_fee_amount}</Text> : null}
      {profile.role !== "doctor" && ["requested", "confirmed"].includes(row.status) && Date.parse(row.starts_at) > Date.now() ? <View style={styles.row}><Button secondary disabled={busy} onPress={() => void perform(async () => { const values = await api.replacementSlots(row, careDay()); setSlots(values); setSlot(null); setSelected(row); setDay(careDay()); })}>{ne ? "समय बदल्नुहोस्" : "Reschedule"}</Button><Button secondary disabled={busy} onPress={() => Alert.alert(ne ? "अपोइन्टमेन्ट रद्द गर्ने?" : "Cancel this appointment?", row.facility, [{ text: ne ? "पछाडि" : "Back", style: "cancel" }, { text: ne ? "रद्द गर्नुहोस्" : "Cancel appointment", style: "destructive", onPress: () => void perform(async () => { await api.cancelAppointment(row.id); data.reload(); }) }])}>{ne ? "रद्द" : "Cancel"}</Button></View> : null}
    </Card>)}{data.data?.length === 0 ? <Words language={language} en="No appointments yet." ne="अहिलेसम्म अपोइन्टमेन्ट छैन।" /> : null}<Button secondary onPress={data.reload}>{ne ? "ताजा गर्नुहोस्" : "Refresh"}</Button>
  </>;
}
export function Family({ profile, language, onPatient }: { profile: Profile; language: Language; onPatient(id: string): void }) {
  const ne = language === "ne", data = useResource(profile.id, async () => {
    const links = await api.links(profile);
    const people = await api.publicNames(links.map(link => profile.role === "patient" ? link.caregiver_id : link.patient_id));
    return { links, people, code: profile.role === "patient" ? await api.linkingCode(profile.id) : null };
  });
  const [code, setCode] = useState(""), [busy, setBusy] = useState(false), lock = useRef(false);
  async function perform(action: () => Promise<unknown>) {
    if (lock.current) return; lock.current = true; setBusy(true);
    try { await action(); data.reload(); } catch (error) { Alert.alert(ne ? "पूरा भएन" : "Couldn’t finish", message((error as api.CareError).code ?? "unavailable", language)); } finally { lock.current = false; setBusy(false); }
  }
  return <><Words heading language={language} en="Family access" ne="परिवारको पहुँच" /><LoadState resource={data} language={language} />{data.data?.code ? <Card><Words language={language} en="Give this code only to a caregiver you trust." ne="यो कोड विश्वासिलो हेरचाहकर्तालाई मात्र दिनुहोस्।" /><Text selectable style={styles.heading}>{data.data.code}</Text></Card> : null}
    {profile.role === "caregiver" ? <Card><Field label={ne ? "बिरामीको कोड" : "Patient code"} value={code} onChangeText={setCode} autoCapitalize="characters" maxLength={13} editable={!busy} /><Button disabled={busy || !code.trim()} onPress={() => void perform(() => api.requestLink(code))}>{ne ? "पहुँच अनुरोध गर्नुहोस्" : "Request access"}</Button></Card> : null}
    {data.data?.links.map(link => <Card key={link.id}><Text style={styles.heading}>{data.data?.people.find(person => person.id === (profile.role === "patient" ? link.caregiver_id : link.patient_id))?.full_name ?? (ne ? "पहुँच अनुरोध" : "Access request")}</Text><Words language={language} en={link.status === "accepted" ? "Approved" : "Awaiting approval"} ne={link.status === "accepted" ? "स्वीकृत" : "स्वीकृति बाँकी"} />{profile.role === "patient" && link.status === "pending" ? <Button disabled={busy} onPress={() => void perform(() => api.approveLink(link.id, profile.id))}>{ne ? "स्वीकार गर्नुहोस्" : "Approve"}</Button> : null}{profile.role === "caregiver" && link.status === "accepted" ? <Button onPress={() => onPatient(link.patient_id)}>{ne ? "हेरचाह खोल्नुहोस्" : "Open patient care"}</Button> : null}<Button secondary disabled={busy} onPress={() => Alert.alert(ne ? "पहुँच हटाउने?" : "Remove access?", "", [{ text: ne ? "पछाडि" : "Back", style: "cancel" }, { text: ne ? "हटाउनुहोस्" : "Remove", style: "destructive", onPress: () => void perform(() => api.removeLink(link.id)) }])}>{ne ? "पहुँच हटाउनुहोस्" : "Remove access"}</Button></Card>)}
  </>;
}
export function Notifications({ profile, language }: { profile: Profile; language: Language }) {
  const ne = language === "ne", data = useResource(profile.id, () => api.notifications(profile.id));
  return <><Words heading language={language} en="Notifications" ne="सूचना" /><LoadState resource={data} language={language} />{data.data?.map(row => <Card key={row.id}><Text style={styles.heading}>{row.title}</Text><Text style={styles.text}>{row.message}</Text><Text style={styles.muted}>{displayInstant(row.created_at, language)}</Text>{!row.read ? <Button secondary onPress={() => { void api.markRead(row.id, profile.id).then(data.reload).catch(() => Alert.alert(ne ? "फेरि प्रयास गर्नुहोस्" : "Please try again")); }}>{ne ? "पढेको चिन्ह" : "Mark as read"}</Button> : null}</Card>)}{data.data?.length === 0 ? <Words language={language} en="No notifications." ne="सूचना छैन।" /> : null}</>;
}
