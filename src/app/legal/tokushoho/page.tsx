import { legalMetadata, LegalPage } from "@/components/legal/legal-page";
import { legalDocuments } from "@/content/legal/documents";

const doc = legalDocuments.tokushoho;

export const metadata = legalMetadata(doc);

export default function TokushohoPage() {
  return <LegalPage doc={doc} />;
}
