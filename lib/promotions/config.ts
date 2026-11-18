import "server-only";
import { eligiblePromotions, type HospitalPromotion } from "./policy";

// Authorized repository maintainers manage approved factual content via review.
// Do not add real advertisements without hospital approval and legal review.
const approvedPromotions: HospitalPromotion[] = [];
export function getHospitalPromotions() {
  const demo = process.env.HOSPITAL_PROMOTIONS_DEMO === "true" && (process.env.NODE_ENV === "development"
    || process.env.HOSPITAL_PROMOTIONS_ALLOW_PRODUCTION_DEMO === "true");
  return eligiblePromotions(demo ? ["insurance"].map((id, index) => ({
    id: `demo-${id}`, hospitalName: "Nepal Insurance Company — DEMO advertisement",
    description: "Demonstration only; no SaharaCare partnership or coverage is implied. Explore insurance information directly with the insurer. Confirm policy terms, eligibility and exclusions with them. No quote, policy purchase or payment is provided here. / नमुना मात्र; साझेदारी वा बीमा सुविधा भएको दाबी होइन। विवरण र सर्त बीमा कम्पनीसँग पुष्टि गर्नुहोस्।",
    imageUrl: "/promotions/insurance-reference.png", imageAlt: "User-supplied Nepal Insurance Company logo, demo advertisement only",
    destinationUrl: "https://en.nepalinsurance.com/company-info", isActive: true, priority: 3 - index,
    galleryImages: [],
  })) : approvedPromotions);
}
