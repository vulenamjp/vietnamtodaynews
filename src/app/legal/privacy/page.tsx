import { legalMetadata, LegalPage } from "@/components/legal/legal-page";
import { legalDocuments } from "@/content/legal/documents";

const doc = legalDocuments.privacy;

export const metadata = legalMetadata(doc);

export default function PrivacyPage() {
  return <LegalPage doc={doc} />;
}
