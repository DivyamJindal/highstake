import Link from "next/link";

const features = [
  {
    title: "Persona Discovery",
    description:
      "Automatically discovers public talks, interviews, articles, and posts to build a behavioral model of any executive.",
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="feature-pillar-icon">
        <circle cx="11" cy="11" r="8" />
        <path d="m21 21-4.3-4.3" />
        <path d="M11 8v6M8 11h6" />
      </svg>
    )
  },
  {
    title: "Live Simulation",
    description:
      "Run a live boardroom simulation with escalating pressure, interruptions, and context-aware objections tailored to your scenario.",
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="feature-pillar-icon">
        <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
        <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
        <line x1="12" x2="12" y1="19" y2="22" />
      </svg>
    )
  },
  {
    title: "Readiness Report",
    description:
      "Get scored feedback on clarity, persuasion, evidence depth, and objection handling with AI-powered coaching suggestions.",
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="feature-pillar-icon">
        <path d="M3 3v18h18" />
        <path d="m7 16 4-8 4 5 4-7" />
      </svg>
    )
  }
];

export default function HomePage(): React.ReactNode {
  return (
    <main className="hero-shell">
      <div className="hero-grid" aria-hidden>
        <span />
        <span />
        <span />
      </div>
      <header className="top-nav">
        <p className="brand">HIGHSTAKES</p>
        <Link href="/dashboard" className="ghost-link">
          Dashboard
        </Link>
      </header>

      <section className="hero-content">
        <p className="eyebrow">Executive Readiness Platform</p>
        <h1>Stress-test your pitch before the real boardroom.</h1>
        <p className="hero-copy">
          Highstakes models how a specific executive thinks and challenges your argument in
          real-time, then scores where you are strong and where you are exposed.
        </p>

        <div className="hero-actions">
          <Link href="/session/new" className="primary-button">
            Start New Simulation
          </Link>
          <Link href="/dashboard" className="secondary-button">
            View Session History
          </Link>
        </div>
      </section>

      <section className="feature-pillars">
        {features.map((feature) => (
          <article key={feature.title} className="feature-pillar">
            {feature.icon}
            <h3>{feature.title}</h3>
            <p>{feature.description}</p>
          </article>
        ))}
      </section>
    </main>
  );
}
