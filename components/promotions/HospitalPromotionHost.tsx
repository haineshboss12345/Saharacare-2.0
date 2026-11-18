"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { Building2 } from "lucide-react";
import { useReducedMotion } from "framer-motion";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { useApp } from "@/components/providers/AppProvider";
import { presentLaunchPromotion } from "@/lib/promotions/launch";
import type { HospitalPromotion } from "@/lib/promotions/policy";

function Artwork({ src, alt }: { src: string; alt: string }) {
  const [failed, setFailed] = useState(false);
  return <div className="relative aspect-[4/3] w-full rounded-xl bg-surface-mint">
    {failed ? <div className="absolute inset-0 flex items-center justify-center p-6 text-center text-xl font-bold text-primary">SaharaCare<br />{alt}</div>
      : <Image src={src} alt={alt} fill unoptimized sizes="(max-width: 640px) 90vw, 480px" referrerPolicy="no-referrer" className="object-contain" onError={() => setFailed(true)} />}
  </div>;
}
export function HospitalPromotionHost({ promotions }: { promotions: HospitalPromotion[] }) {
  const path = usePathname();
  const clinicalConversation = path.startsWith("/patient/appointments") || path.startsWith("/patient/assistant") || path.startsWith("/caregiver/patient/") || path.startsWith("/caregiver/assistant");
  const { t, reducedMotion } = useApp();
  const systemReducedMotion = useReducedMotion();
  const [selected, setSelected] = useState<HospitalPromotion | null>(null);
  const [open, setOpen] = useState(false);
  const [visible, setVisible] = useState(false);
  const [gallery, setGallery] = useState(0);
  const appeared = useRef<() => void>(() => {});
  const returnFocus = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (clinicalConversation) return;
    return presentLaunchPromotion(document, async () => promotions, (promotion, onAppeared) => {
    returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    appeared.current = onAppeared; setSelected(promotion); setVisible(true);
    });
  }, [promotions, clinicalConversation]);
  useEffect(() => { if (visible) appeared.current(); }, [visible]);
  if (clinicalConversation || !selected || !visible) return null;
  const images = [{ imageUrl: selected.imageUrl, alt: selected.imageAlt }, ...(selected.galleryImages ?? [])];
  return <>
    <aside aria-label={t("hospitalPromotionLabel")} data-promotion-banner className="fixed bottom-[max(6.5rem,env(safe-area-inset-bottom))] end-3 z-40 w-[calc(100%-1.5rem)] max-w-sm rounded-xl border bg-card p-3 shadow-soft sm:bottom-6 sm:end-6">
      <div className="flex min-w-0 items-start gap-3">
        <Building2 aria-hidden="true" className="mt-1 h-6 w-6 shrink-0 text-primary" />
        <div className="min-w-0 flex-1 break-words [overflow-wrap:anywhere]">
          <p className="text-sm text-muted">{t("hospitalPromotionLabel")}</p>
          <p className="font-bold">{selected.hospitalName}</p>
          <Image src={selected.imageUrl} alt={selected.imageAlt ?? selected.hospitalName} width={90} height={60} unoptimized className="mt-2 h-14 w-24 rounded bg-white object-contain" />
        </div>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <Button variant="secondary" className="px-2 text-sm" onClick={event => { returnFocus.current = event.currentTarget; setOpen(true); }}>{t("hospitalPromotionView")}</Button>
        <Button className="px-2 text-sm" onClick={() => setVisible(false)}>{t("hospitalPromotionDismiss")}</Button>
      </div>
    </aside>
    <Modal open={open} onOpenChange={setOpen} title={selected.hospitalName} description={t("hospitalPromotionLabel")}
    reduceMotion={reducedMotion || !!systemReducedMotion} onPresented={() => appeared.current()} onRestoreFocus={() => {
      const target = returnFocus.current?.isConnected && returnFocus.current !== document.body ? returnFocus.current : document.getElementById("main-content");
      if (target) { if (!target.hasAttribute("tabindex")) target.setAttribute("tabindex", "-1"); target.focus(); }
    }} className="max-w-lg">
    <div className="space-y-4 text-lg leading-relaxed [overflow-wrap:anywhere]">
      <a href={selected.destinationUrl} target="_blank" rel="noopener noreferrer" aria-label={t("hospitalPromotionVisit", { name: selected.hospitalName })}>
        <Artwork key={images[gallery].imageUrl + gallery} src={images[gallery].imageUrl} alt={images[gallery].alt ?? selected.hospitalName} />
      </a>
      {images.length > 1 ? <div className="flex flex-wrap items-center justify-between gap-2">
        <Button variant="secondary" type="button" onClick={() => setGallery(index => (index + images.length - 1) % images.length)}>{t("hospitalPromotionPrevious")}</Button>
        <span aria-live="polite">{t("hospitalPromotionImage", { current: gallery + 1, total: images.length })}</span>
        <Button variant="secondary" type="button" onClick={() => setGallery(index => (index + 1) % images.length)}>{t("hospitalPromotionNext")}</Button>
      </div> : null}
      {selected.description ? <p>{selected.description}</p> : null}
      {selected.promotionalMessage ? <p className="rounded-xl bg-blue-50 p-3 font-bold dark:bg-blue-950">{selected.promotionalMessage}</p> : null}
      {selected.location ? <p>{selected.location}</p> : null}
      <Button asChild className="w-full min-h-14"><a href={selected.destinationUrl} target="_blank" rel="noopener noreferrer">{t("hospitalPromotionVisit", { name: selected.hospitalName })}</a></Button>
    </div>
  </Modal></>;
}
