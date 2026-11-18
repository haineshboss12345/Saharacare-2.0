import type { MedicalKyc, MedicalSummarySection, ThreeStateAnswer } from "@/lib/medical-kyc/types";
import type { Language } from "@/types";
import { formatDate, localizeDigits, validAD } from "@/lib/i18n/format";

const conditions: Record<string, string> = { Diabetes: "मधुमेह", "High blood pressure": "उच्च रक्तचाप", "Heart condition": "मुटुको समस्या", Asthma: "दम", "Kidney condition": "मिर्गौलाको समस्या", "Thyroid condition": "थाइराइडको समस्या", "Mental health condition": "मानसिक स्वास्थ्य समस्या", Cancer: "क्यान्सर", Other: "अन्य" };
export function buildMedicalSummarySections(kyc: MedicalKyc, language: Language = "en"): MedicalSummarySection[] {
  const tr = (en: string, ne: string) => language === "ne" ? ne : en;
  const provided = (value: string) => value.trim() || tr("Not provided", "दिइएको छैन");
  const field = (en: string, ne: string, value: string) => tr(en, ne) + ": " + provided(value);
  const index = (value: number) => localizeDigits(value + 1, language) + ". ";
  const condition = (value: string) => language === "ne" ? conditions[value] ?? value : value;
  const listed = (answer: ThreeStateAnswer, lines: string[]) => answer === "no" ? [tr("No", "छैन")] : answer === "not_sure" ? [tr("Unknown / not sure", "थाहा छैन / निश्चित छैन")] : lines.length ? lines : [tr("Yes - details not provided", "छ - विवरण दिइएको छैन")];
  const title = (number: number, en: string, ne: string) => localizeDigits(number, language) + ". " + tr(en, ne);
  const basics = kyc.patientBasics;
  return [
    { title: title(1, "Patient basics", "बिरामीको सामान्य विवरण"), lines: [
      field("Full name", "पूरा नाम", basics.fullName),
      field("Date of birth", "जन्म मिति", language === "ne" && validAD(basics.dateOfBirth) ? formatDate(basics.dateOfBirth, language) : basics.dateOfBirth),
      field("Blood group", "रक्त समूह", basics.bloodGroup), field("Emergency contact", "आपत्कालीन सम्पर्क", basics.emergencyContactName),
      field("Relationship", "नाता", basics.emergencyContactRelationship), field("Emergency phone", "आपत्कालीन फोन", basics.emergencyContactPhone),
    ] },
    { title: title(2, "Allergies", "एलर्जी"), lines: listed(kyc.allergies.answer, kyc.allergies.entries.map((entry, i) => index(i) + [provided(entry.name), field("type", "प्रकार", entry.type), field("reaction", "प्रतिक्रिया", entry.reaction), field("severity", "गम्भीरता", entry.severity)].join("; "))) },
    { title: title(3, "Current conditions", "हालका स्वास्थ्य समस्या"), lines: listed(kyc.currentConditions.answer, kyc.currentConditions.entries.map((entry, i) => index(i) + (entry.name === "Other" ? provided(entry.other) : provided(condition(entry.name))))) },
    { title: title(4, "Current medications", "हाल खाइरहेको औषधि"), lines: listed(kyc.currentMedications.answer, kyc.currentMedications.entries.map((entry, i) => index(i) + [provided(entry.name), field("dosage", "मात्रा", entry.dosage), field("frequency", "खाने तालिका", entry.frequency), field("reason", "कारण", entry.reason), field("note", "थप जानकारी", entry.note)].join("; "))) },
    { title: title(5, "Medical history", "स्वास्थ्य इतिहास"), lines: listed(kyc.medicalHistory.answer, kyc.medicalHistory.entries.map((entry, i) => index(i) + [provided(entry.condition), field("date", "मिति", entry.date), field("treatment", "उपचार", entry.treatment), field("details", "विवरण", entry.details)].join("; "))) },
    { title: title(6, "Surgeries and procedures", "शल्यक्रिया र अन्य उपचार"), lines: listed(kyc.surgeries.answer, kyc.surgeries.entries.map((entry, i) => index(i) + [provided(entry.procedure), field("date", "मिति", entry.date), field("hospital", "अस्पताल", entry.hospital), field("details", "विवरण", entry.details)].join("; "))) },
    { title: title(7, "Hospital and clinic history", "अस्पताल र क्लिनिकमा गएको इतिहास"), lines: listed(kyc.facilityHistory.answer, kyc.facilityHistory.entries.map((entry, i) => index(i) + [provided(entry.facility), field("date", "मिति", entry.date), field("reason", "कारण", entry.reason), field("doctor", "डाक्टर", entry.doctor), field("note", "थप जानकारी", entry.note)].join("; "))) },
    { title: title(8, "Family history", "परिवारको स्वास्थ्य इतिहास"), lines: kyc.familyHistory.answer === "unknown" ? [tr("Unknown", "थाहा छैन")] : kyc.familyHistory.answer === "prefer_not_to_answer" ? [tr("Prefer not to answer", "जवाफ दिन चाहन्नँ")] : [
      ...(kyc.familyHistory.conditions.length ? kyc.familyHistory.conditions.map(condition) : [tr("No listed family conditions provided", "परिवारको स्वास्थ्य समस्याबारे जानकारी दिइएको छैन")]),
      ...(kyc.familyHistory.other.trim() ? [field("Other", "अन्य", kyc.familyHistory.other)] : []),
    ] },
    { title: title(9, "Other information", "अन्य जानकारी"), lines: [provided(kyc.otherInformation)] },
    { title: tr("Patient confirmation", "बिरामीको पुष्टि"), lines: [
      tr("This summary was created from information entered and reviewed by the patient.", "यो विवरण बिरामीले राखेर जाँच गरेको जानकारीबाट तयार गरिएको हो।"),
      tr("It is not a diagnosis and does not replace professional medical advice.", "यो रोगको निदान होइन र चिकित्सकको सल्लाहको विकल्प होइन।"),
      tr("Questionnaire completion status: Patient reviewed", "विवरणको अवस्था: बिरामीले जाँच गरेको"),
    ] },
  ];
}
