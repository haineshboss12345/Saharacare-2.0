import type { Contact } from "@/types";

// Fictional contact fixtures for the emergency-contact demo, not patient contacts.
export const contacts: Contact[] = [
  { id: "caregiver", name: "सुमन शर्मा", role: "Son & caregiver", phone: "+977-9800000001", type: "caregiver" },
  { id: "doctor", name: "डा. अनिता श्रेष्ठ", role: "Family doctor", phone: "+977-9800000002", type: "doctor" },
  { id: "hospital", name: "Sahara Community Hospital", role: "Hospital", phone: "+977-01-5550100", type: "hospital" },
  { id: "emergency", name: "Local emergency service", role: "Emergency", phone: "102", type: "emergency" },
];
