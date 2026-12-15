import { VoiceReportPageContent } from "@/components/voice/voice-report-page-content";

export default function RekamPage({
  searchParams,
}: {
  searchParams: Promise<{ zona?: string }>;
}) {
  return <VoiceReportPageContent searchParams={searchParams} />;
}
