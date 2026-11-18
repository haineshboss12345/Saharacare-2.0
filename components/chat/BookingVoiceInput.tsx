"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Mic, Square } from "lucide-react";
import { useApp } from "@/components/providers/AppProvider";
import { Button } from "@/components/ui/Button";
import { encodeHealthWav, inspectHealthWav, MAX_AUDIO_SECONDS } from "@/lib/chat/voice-audio";
import { microphoneErrorKey, microphonePolicyBlocked } from "@/lib/chat/microphone-access";
import type { TranslationKey } from "@/lib/i18n";

export function BookingVoiceInput({ disabled, patientId, onConfirm, onUseOptions }: {
  disabled: boolean; patientId: string | null; onConfirm: (text: string) => void; onUseOptions: () => void;
}) {
  const { t } = useApp();
  const [open, setOpen] = useState(false), [consent, setConsent] = useState(false);
  const [phase, setPhase] = useState<"idle" | "permission" | "recording" | "transcribing">("idle");
  const [seconds, setSeconds] = useState(0), [text, setText] = useState("");
  const [confirmed, setConfirmed] = useState(false), [unclear, setUnclear] = useState(false);
  const [error, setError] = useState<TranslationKey | null>(null);
  const [urgency, setUrgency] = useState<"emergency" | "urgent" | null>(null);
  const captureRef = useRef<MediaRecorder | null>(null), streamRef = useRef<MediaStream | null>(null);
  const controllerRef = useRef<AbortController | null>(null), epoch = useRef(0), busy = useRef(false);
  const timers = useRef<{ interval?: ReturnType<typeof setInterval>; stop?: ReturnType<typeof setTimeout> }>({});
  const textarea = useRef<HTMLTextAreaElement>(null);
  const release = useCallback(() => {
    clearInterval(timers.current.interval); clearTimeout(timers.current.stop); timers.current = {};
    const recorder = captureRef.current; captureRef.current = null;
    if (recorder) { recorder.onstop = null; recorder.ondataavailable = null; recorder.onerror = null; if (recorder.state !== "inactive") recorder.stop(); }
    streamRef.current?.getTracks().forEach(track => track.stop()); streamRef.current = null;
  }, []);
  const cancel = useCallback(() => {
    epoch.current++; controllerRef.current?.abort(); controllerRef.current = null; release(); busy.current = false;
    setPhase("idle"); setSeconds(0);
  }, [release]);
  useEffect(() => {
    const background = () => { if (document.visibilityState === "hidden") cancel(); };
    document.addEventListener("visibilitychange", background);
    return () => { cancel(); document.removeEventListener("visibilitychange", background); };
  }, [cancel, release]);
  useEffect(() => { if (disabled) cancel(); }, [disabled, cancel]);

  async function upload(blob: Blob, version: number) {
    if (version !== epoch.current) return;
    setPhase("transcribing");
    try {
      if (blob.size > 3 * 1024 * 1024) throw Error("invalid_audio");
      const audio = new AudioContext(); let bytes: Uint8Array;
      try { const decoded = await audio.decodeAudioData(await blob.arrayBuffer()); bytes = encodeHealthWav(decoded.getChannelData(0), decoded.sampleRate); }
      finally { await audio.close(); }
      if (version !== epoch.current) return;
      if (inspectHealthWav(bytes).silent) throw Error("silence");
      let binary = "";
      for (let at = 0; at < bytes.length; at += 8192) binary += String.fromCharCode(...bytes.subarray(at, at + 8192));
      const controller = new AbortController(); controllerRef.current = controller;
      const response = await fetch("/api/chat/transcribe", { method: "POST", headers: { "Content-Type": "application/json" }, signal: controller.signal,
        body: JSON.stringify({ audio: btoa(binary), consent: true, patientId }) });
      const result = await response.json();
      if (version !== epoch.current || controller.signal.aborted) return;
      if (!response.ok) throw Error(result.error || "unavailable");
      if (typeof result.transcript !== "string" || result.transcript.length > 1600 || !["speech", "unclear"].includes(result.status)) throw Error("unavailable");
      setText(result.transcript); setConfirmed(false); setUnclear(result.status === "unclear");
      setUrgency(result.urgency === "emergency" || result.urgency === "urgent" ? result.urgency : null);
      setPhase("idle"); busy.current = false; textarea.current?.focus();
    } catch (failure) {
      if (version !== epoch.current) return;
      const code = failure instanceof Error ? failure.message : "unavailable";
      setError(code === "silence" ? "voiceSilence" : code === "rate_limited" ? "voiceRate" : "voiceFailure"); setPhase("idle"); busy.current = false;
    }
  }
  async function record() {
    if (busy.current || disabled || !consent) return;
    setError(null); setConfirmed(false);
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") { setError("voiceUnsupported"); return; }
    if (microphonePolicyBlocked(document)) { setError("voicePolicyBlocked"); return; }
    busy.current = true; const version = ++epoch.current; setPhase("permission");
    let stage: "permission" | "recorder" = "permission";
    try {
      // Invoke directly from this user click; do not query devices/permissions
      // first or demand a particular microphone. Convert the captured audio later.
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      if (version !== epoch.current || document.visibilityState === "hidden") { stream.getTracks().forEach(track => track.stop()); return; }
      streamRef.current = stream;
      stage = "recorder";
      const mime = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus"].find(type => MediaRecorder.isTypeSupported(type));
      const recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined), chunks: Blob[] = [];
      captureRef.current = recorder; let size = 0;
      recorder.ondataavailable = event => { size += event.data.size; if (size > 3 * 1024 * 1024) { cancel(); setError("voiceFailure"); return; } if (event.data.size) chunks.push(event.data); };
      recorder.onstop = () => { const blob = new Blob(chunks, { type: recorder.mimeType }); release(); void upload(blob, version); };
      recorder.onerror = () => { cancel(); setError("voiceFailure"); };
      recorder.start(1000); setSeconds(0); setPhase("recording");
      const start = Date.now(); timers.current.interval = setInterval(() => setSeconds(Math.min(MAX_AUDIO_SECONDS, Math.floor((Date.now() - start) / 1000))), 250);
      timers.current.stop = setTimeout(() => { if (recorder.state === "recording") recorder.stop(); }, MAX_AUDIO_SECONDS * 1000);
    } catch (failure) { if (version === epoch.current) { release(); busy.current = false; setPhase("idle"); setError(microphoneErrorKey(failure, stage)); } }
  }
  const working = phase !== "idle";
  if (!open) return <Button type="button" variant="secondary" disabled={disabled} className="min-h-14 w-full" onClick={() => setOpen(true)}><Mic aria-hidden="true" />{t("voiceChoice")}</Button>;
  return <section data-booking-voice className="min-w-0 space-y-4 rounded-xl border-2 border-primary/30 bg-primary/5 p-3 sm:p-4" aria-label={t("voiceChoice")}>
    <h3 className="text-xl font-bold">{t("voiceChoice")}</h3>
    <p className="text-base">{t("voicePrivacy")}</p>
    <label className="flex min-h-12 cursor-pointer gap-3 py-2 font-bold"><input type="checkbox" checked={consent} disabled={working || disabled} onChange={event => setConsent(event.target.checked)} className="mt-1 h-6 w-6 shrink-0 accent-primary" />{t("voiceConsent")}</label>
    <p className="text-base">{t("voiceInstructions")}</p>
    <div role="status" aria-live="polite" className="font-bold">{phase === "permission" ? t("voicePermission") : phase === "transcribing" ? t("voiceTranscribing") : phase === "recording" ? t("voiceRecording", { seconds }) : text ? t("voiceWaiting") : null}</div>
    {phase === "recording" ? <Button type="button" className="min-h-14 w-full" onClick={() => captureRef.current?.stop()}><Square aria-hidden="true" />{t("voiceStop")}</Button> : <Button type="button" className="min-h-14 w-full" disabled={!consent || working || disabled} onClick={() => void record()}><Mic aria-hidden="true" />{t(text ? "voiceRetry" : "voiceRecord")}</Button>}
    {working ? <Button type="button" variant="secondary" className="min-h-12 w-full" onClick={cancel}>{t("voiceCancel")}</Button> : null}
    {error ? <div role="alert" className="space-y-3 rounded-xl border border-danger p-3 font-bold text-danger"><p>{t(error)}</p>{error === "voiceDenied" || error === "voicePolicyBlocked" ? <Button type="button" variant="secondary" onClick={() => window.location.reload()}>{t("voiceReload")}</Button> : null}</div> : null}
    {urgency ? <p role="alert" className="rounded-xl border-2 border-danger p-3 font-bold">{t(urgency === "emergency" ? "guidanceEmergency" : "guidanceUrgent")}</p> : null}
    {unclear ? <p className="font-bold">{t("voiceUnclear")}</p> : null}
    <form onSubmit={event => { event.preventDefault(); if (!working && !disabled && consent && confirmed && text.trim()) onConfirm(text.trim()); }} className="space-y-3">
      <label className="block space-y-2 font-bold"><span>{t("voiceEdit")}</span><textarea ref={textarea} value={text} onChange={event => { setText(event.target.value); setConfirmed(false); }} maxLength={1600} rows={4} disabled={working || disabled} placeholder={t("voiceEmpty")} className="w-full min-w-0 rounded-xl border-2 bg-card p-3 text-lg" /></label>
      <p className="text-base">{t("voiceCheck")}</p>
      <label className="flex min-h-12 cursor-pointer gap-3 py-2 font-bold"><input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} disabled={working || disabled || !text.trim()} className="mt-1 h-6 w-6 shrink-0 accent-primary" />{t("voiceConfirm")}</label>
      <Button type="submit" disabled={working || disabled || !consent || !confirmed || !text.trim()} className="min-h-14 w-full">{t(disabled ? "thinking" : "voiceFind")}</Button>
    </form>
    <Button type="button" variant="secondary" className="min-h-12 w-full" disabled={disabled} onClick={() => { cancel(); setText(""); setConsent(false); setConfirmed(false); setUrgency(null); setError(null); setOpen(false); onUseOptions(); }}>{t("voiceOptions")}</Button>
    <p className="text-sm text-muted">{t("voicePrivacyShort")}</p>
  </section>;
}
