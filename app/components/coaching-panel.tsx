"use client";

import type { CoachingHint, HintCategory } from "@/lib/services/coaching";

interface Props {
  hints: CoachingHint[];
  isListening: boolean;
  collapsed: boolean;
  onToggleCollapse: () => void;
}

const CATEGORY_LABELS: Record<HintCategory, string> = {
  gap: "Gap",
  opportunity: "Opportunity",
  priority: "Priority"
};

function CategoryBadge({ category }: { category: HintCategory }): React.ReactNode {
  return (
    <span className={`coaching-category-badge cat-${category}`}>
      {CATEGORY_LABELS[category]}
    </span>
  );
}

function HintCard({ hint }: { hint: CoachingHint }): React.ReactNode {
  return (
    <div className={`coaching-hint-card urgency-${hint.urgency}`}>
      <CategoryBadge category={hint.category} />
      <p className="coaching-hint-text">{hint.text}</p>
      {hint.sourceRef ? (
        <p className="coaching-source-ref">{hint.sourceRef}</p>
      ) : null}
    </div>
  );
}

export function CoachingPanel({
  hints,
  isListening,
  collapsed,
  onToggleCollapse
}: Props): React.ReactNode {
  const sortedHints = [...hints].sort((a, b) => b.generatedAt - a.generatedAt);

  if (collapsed) {
    return (
      <div className="coaching-panel collapsed">
        <button
          type="button"
          className="coaching-panel-toggle coaching-panel-toggle-collapsed"
          onClick={onToggleCollapse}
          aria-label="Expand coaching panel"
        >
          <span className="coaching-collapsed-label">Coach</span>
        </button>
      </div>
    );
  }

  return (
    <div className="coaching-panel">
      <div className="coaching-panel-header">
        <h3>Coach</h3>
        <button
          type="button"
          className="coaching-panel-toggle"
          onClick={onToggleCollapse}
          aria-label="Collapse coaching panel"
        >
          &#x2715;
        </button>
      </div>
      {isListening ? (
        <div className="coaching-listening">
          <span className="coaching-listening-dot" />
          <span className="coaching-listening-text">Listening...</span>
        </div>
      ) : null}
      <div className="coaching-hint-stack">
        {sortedHints.length === 0 && !isListening ? (
          <p className="coaching-empty-text">
            Hints will appear here as the conversation unfolds.
          </p>
        ) : null}
        {sortedHints.map((hint) => (
          <HintCard key={hint.id} hint={hint} />
        ))}
      </div>
    </div>
  );
}
