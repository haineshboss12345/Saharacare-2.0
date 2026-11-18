import type { MedicalKyc } from "@/lib/medical-kyc/types";
import { buildMedicalSummarySections } from "@/lib/medical-kyc/summary";
import { formatDateTime, formatNumber } from "@/lib/i18n/format";
import type { Language } from "@/types";

type SummaryPdfOptions = {
  generatedAt?: Date;
  language?: Language;
};

type DrawableLine = {
  kind: "heading" | "body" | "spacer";
  text: string;
};

const PAGE_WIDTH = 1240;
const PAGE_HEIGHT = 1754;
const MARGIN_X = 92;
const CONTENT_TOP = 255;
const CONTENT_BOTTOM = 120;
const BODY_LINE_HEIGHT = 37;

function summaryFont(weight: number, size: number) {
  return `${weight} ${size}px ${getComputedStyle(document.body).fontFamily}`;
}

function kathmanduDate(date: Date) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kathmandu",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export function medicalSummaryFilename(date = new Date()) {
  return `SaharaCare_Medical_Summary_${kathmanduDate(date)}.pdf`;
}

function canvasToPng(canvas: HTMLCanvasElement) {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("The medical summary page could not be encoded."));
    }, "image/png");
  });
}

function wrapText(context: CanvasRenderingContext2D, text: string, maxWidth: number) {
  const words = text.split(/\s+/u);
  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (context.measureText(candidate).width <= maxWidth || !current) {
      current = candidate;
    } else {
      lines.push(current);
      current = word;
    }
  }

  if (current) lines.push(current);
  return lines.length > 0 ? lines : [""];
}

function drawHeader(
  context: CanvasRenderingContext2D,
  patientName: string,
  generatedDate: string,
  pageNumber: number,
  language: Language,
) {
  context.fillStyle = "#f8fafc";
  context.fillRect(0, 0, PAGE_WIDTH, PAGE_HEIGHT);
  context.fillStyle = "#1d4ed8";
  context.fillRect(0, 0, PAGE_WIDTH, 36);
  context.fillStyle = "#0f172a";
  context.font = summaryFont(700, 46);
  context.fillText(language === "ne" ? "सहाराकेयर स्वास्थ्य विवरण" : "SaharaCare Medical Summary", MARGIN_X, 108);
  context.font = summaryFont(600, 25);
  context.fillStyle = "#475569";
  context.fillText(`${language === "ne" ? "बिरामी" : "Patient"}: ${patientName.trim() || (language === "ne" ? "दिइएको छैन" : "Not provided")}`, MARGIN_X, 158);
  context.fillText(`${language === "ne" ? "तयार मिति" : "Generated"}: ${generatedDate}`, MARGIN_X, 198);
  context.textAlign = "right";
  context.fillText(language === "ne" ? `पृष्ठ ${formatNumber(pageNumber, language)}` : `Page ${pageNumber}`, PAGE_WIDTH - MARGIN_X, 158);
  context.textAlign = "left";
  context.strokeStyle = "#cbd5e1";
  context.lineWidth = 2;
  context.beginPath();
  context.moveTo(MARGIN_X, 221);
  context.lineTo(PAGE_WIDTH - MARGIN_X, 221);
  context.stroke();
}

function expandDrawableLines(context: CanvasRenderingContext2D, kyc: MedicalKyc, language: Language) {
  const output: DrawableLine[] = [];
  for (const section of buildMedicalSummarySections(kyc, language)) {
    output.push({ kind: "heading", text: section.title });
    context.font = summaryFont(500, 25);
    for (const line of section.lines) {
      for (const wrapped of wrapText(context, line, PAGE_WIDTH - (MARGIN_X * 2) - 20)) {
        output.push({ kind: "body", text: wrapped });
      }
    }
    output.push({ kind: "spacer", text: "" });
  }
  return output;
}

export async function generateMedicalSummaryPdf(
  kyc: MedicalKyc,
  options: SummaryPdfOptions = {},
) {
  if (typeof document === "undefined") {
    throw new Error("Medical summaries can only be generated in the browser.");
  }

  await document.fonts.ready;
  const language = options.language ?? "en";
  const generatedAt = options.generatedAt ?? new Date();
  const generatedDate = formatDateTime(generatedAt, language);
  const { PDFDocument } = await import("pdf-lib");
  const pdf = await PDFDocument.create();
  pdf.setTitle(language === "ne" ? "सहाराकेयर स्वास्थ्य विवरण" : "SaharaCare Medical Summary");
  pdf.setSubject(language === "ne" ? "बिरामीको आफ्नै स्वास्थ्य विवरण" : "Patient-owned medical information summary");
  pdf.setAuthor("SaharaCare");
  pdf.setCreator(language === "ne" ? "सहाराकेयर कागजात निर्माण" : "SaharaCare local PDF generator");
  pdf.setProducer("SaharaCare");
  pdf.setCreationDate(generatedAt);
  pdf.setModificationDate(generatedAt);

  const measuringCanvas = document.createElement("canvas");
  const measuringContext = measuringCanvas.getContext("2d");
  if (!measuringContext) throw new Error("PDF text layout is not available in this browser.");
  const drawableLines = expandDrawableLines(measuringContext, kyc, language);

  const pages: DrawableLine[][] = [];
  let currentPage: DrawableLine[] = [];
  let usedHeight = 0;
  const availableHeight = PAGE_HEIGHT - CONTENT_TOP - CONTENT_BOTTOM;

  for (const line of drawableLines) {
    const height = line.kind === "heading" ? 54 : line.kind === "spacer" ? 22 : BODY_LINE_HEIGHT;
    if (line.kind === "spacer" && (!currentPage.length || usedHeight + height > availableHeight)) continue;
    const requiredHeight = height + (line.kind === "heading" ? BODY_LINE_HEIGHT : 0);
    if (usedHeight + requiredHeight > availableHeight && currentPage.length > 0) {
      pages.push(currentPage);
      currentPage = [];
      usedHeight = 0;
    }
    currentPage.push(line);
    usedHeight += height;
  }
  if (currentPage.length > 0) pages.push(currentPage);

  for (let pageIndex = 0; pageIndex < pages.length; pageIndex += 1) {
    const canvas = document.createElement("canvas");
    canvas.width = PAGE_WIDTH;
    canvas.height = PAGE_HEIGHT;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("PDF page rendering is not available in this browser.");
    drawHeader(context, kyc.patientBasics.fullName, generatedDate, pageIndex + 1, language);
    let y = CONTENT_TOP;

    for (const line of pages[pageIndex]) {
      if (line.kind === "heading") {
        context.fillStyle = "#1e3a8a";
        context.font = summaryFont(700, 29);
        context.fillText(line.text, MARGIN_X, y + 28);
        y += 54;
      } else if (line.kind === "spacer") {
        y += 22;
      } else {
        context.fillStyle = "#1e293b";
        context.font = summaryFont(500, 25);
        context.fillText(line.text, MARGIN_X + 10, y + 26);
        y += BODY_LINE_HEIGHT;
      }
    }

    context.font = summaryFont(500, 21);
    context.fillStyle = "#64748b";
    context.fillText(language === "ne" ? "बिरामीको निजी कागजात" : "Private patient-owned document", MARGIN_X, PAGE_HEIGHT - 58);
    context.textAlign = "right";
    context.fillText(language === "ne" ? "आफूले रोजेको स्वास्थ्यकर्मीसँग मात्र साझा गर्नुहोस्।" : "Share only with a healthcare professional you choose.", PAGE_WIDTH - MARGIN_X, PAGE_HEIGHT - 58);
    const pngBytes = new Uint8Array(await (await canvasToPng(canvas)).arrayBuffer());
    const png = await pdf.embedPng(pngBytes);
    const page = pdf.addPage([595.28, 841.89]);
    page.drawImage(png, { x: 0, y: 0, width: 595.28, height: 841.89 });
  }

  const bytes = await pdf.save({ useObjectStreams: false, addDefaultPage: false });
  const blob = new Blob([bytes as BlobPart], { type: "application/pdf" });
  return new File([blob], medicalSummaryFilename(generatedAt), {
    type: "application/pdf",
    lastModified: generatedAt.getTime(),
  });
}
