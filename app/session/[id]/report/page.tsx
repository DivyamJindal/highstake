import Link from "next/link";
import { notFound } from "next/navigation";
import { PinSessionButton } from "@/app/components/pin-session-button";
import { ReportDashboard } from "@/app/components/report-dashboard";
import { ensureSessionArtifacts } from "@/lib/services/reporting";
import { toMinuteBuckets } from "@/lib/services/transcript";
import {
  getSessionWithContext,
  listSessionSuggestions
} from "@/lib/store/repository";

type PageProps = { params: Promise<{ id: string }> };

export default async function ReportPage({ params }: PageProps): Promise<React.ReactNode> {
  const { id } = await params;
  const context = await getSessionWithContext(id);

  if (!context) {
    notFound();
  }

  const { report, analytics, transcriptSegments, progressData } = await ensureSessionArtifacts({
    session: context.session,
    executive: context.executive,
    persona: context.persona
  });
  const transcriptMinutes = toMinuteBuckets(transcriptSegments).map((bucket) => ({
    minute: bucket.minute,
    label: bucket.label,
    summary: bucket.summary,
    startMs: bucket.startMs,
    endMs: bucket.endMs,
    segments: bucket.segments.map((segment) => ({
      speaker: segment.speaker,
      text: segment.text,
      source: segment.source,
      startedAtMs: segment.startedAtMs,
      endedAtMs: segment.endedAtMs
    }))
  }));
  const suggestions = await listSessionSuggestions(id);

  return (
    <main className="page-shell">
      <header className="page-header">
        <div>
          <p className="eyebrow">Session Report</p>
          <h1>
            {context.executive.name} • {context.executive.company}
          </h1>
          <p className="muted">{context.session.contextText}</p>
        </div>
        <div className="actions-inline">
          <PinSessionButton sessionId={id} initialPinned={context.session.isPinned} />
          <Link href={`/executive/${context.executive.id}`} className="ghost-link">
            Executive Profile
          </Link>
          <Link href={`/session/${id}/simulate`} className="ghost-link">
            Run Again
          </Link>
          <Link href="/dashboard" className="ghost-link">
            Dashboard
          </Link>
        </div>
      </header>

      <ReportDashboard
        sessionId={id}
        executiveName={context.executive.name}
        report={report}
        analytics={analytics}
        transcriptMinutes={transcriptMinutes}
        initialSuggestions={suggestions}
        progressData={progressData}
      />
    </main>
  );
}
