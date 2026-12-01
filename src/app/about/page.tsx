import { legalMetadata, LegalPage } from "@/components/legal/legal-page";
import { legalDocuments } from "@/content/legal/documents";

const doc = legalDocuments.about;

export const metadata = legalMetadata(doc);

export default function AboutPage() {
  return <LegalPage doc={doc} />;
}
