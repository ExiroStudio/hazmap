import { VoiceReportPageContent } from "@/components/voice/voice-report-page-content";

export default function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ zona?: string }>;
}) {
  return <VoiceReportPageContent searchParams={searchParams} />;
}
