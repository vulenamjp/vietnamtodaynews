import { legalMetadata, LegalPage } from "@/components/legal/legal-page";
import { legalDocuments } from "@/content/legal/documents";

const doc = legalDocuments.terms;

export const metadata = legalMetadata(doc);

export default function TermsPage() {
  return <LegalPage doc={doc} />;
}
