"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

interface Props {
  sessionId: string;
  initialPinned: boolean;
}

export function PinSessionButton({ sessionId, initialPinned }: Props): React.ReactNode {
  const router = useRouter();
  const [pinned, setPinned] = useState(initialPinned);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  async function togglePin(): Promise<void> {
    setError(null);

    try {
      const response = await fetch(`/api/sessions/${sessionId}/pin`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ pinned: !pinned })
      });

      if (!response.ok) {
        throw new Error("Failed to update pin state");
      }

      setPinned((current) => !current);
      startTransition(() => {
        router.refresh();
      });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Failed to toggle pin");
    }
  }

  return (
    <div style={{ display: "inline-flex", alignItems: "center", gap: "0.35rem" }}>
      <button
        type="button"
        className="ghost-link"
        onClick={togglePin}
        disabled={isPending}
        style={{ gap: "0.3rem" }}
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill={pinned ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 17v5M9 2h6l-1 7h4l-7 8 1-5H8l1-10z" />
        </svg>
        {pinned ? "Unpin" : "Pin"}
      </button>
      {error ? <span style={{ color: "var(--danger)", fontSize: "0.76rem" }}>{error}</span> : null}
    </div>
  );
}
