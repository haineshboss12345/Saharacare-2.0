import { notFound } from "next/navigation";
import { ServiceDemo } from "@/components/demo/ServiceDemo";

export const dynamic = "force-dynamic";

export default function ServiceDemoPage() {
  // Deliberately local-only: never turns demo approvals into live eligibility.
  if (process.env.NODE_ENV !== "development") notFound();
  return <ServiceDemo />;
}
