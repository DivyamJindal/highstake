import Link from "next/link";
import { SessionSetupWizard } from "@/app/components/session-setup-wizard";

export default function NewSessionPage(): React.ReactNode {
  return (
    <main className="page-shell">
      <header className="page-header">
        <div>
          <p className="eyebrow">New Session</p>
          <h1>Build Executive Persona</h1>
          <p className="muted" style={{ marginTop: "0.25rem" }}>
            Enter executive identity and pitch context. Highstakes discovers sources, synthesizes
            behavior, and prepares a live simulation.
          </p>
        </div>
        <Link href="/dashboard" className="ghost-link">
          Back to Dashboard
        </Link>
      </header>

      <SessionSetupWizard />
    </main>
  );
}
