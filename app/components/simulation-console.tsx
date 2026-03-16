"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CoachingPanel } from "./coaching-panel";
import type { CoachingHint } from "@/lib/services/coaching";

function stripCitations(value: string): string {
  return value.replace(/\[S\d+(?:,\s*S\d+)*\]/g, "").trim();
}

interface Message {
  id: string;
  role: "user" | "assistant" | "interrupt";
  text: string;
  avatarClipUrl?: string;
  deliveryMode?: "avatar_clip" | "text_voice_fallback";
  coachingHint?: string;
}

interface Props {
  sessionId: string;
  openingPrompt: string;
  initialPressure: number;
  executiveName: string;
  company: string;
  personaSummary?: string;
  topObjections: string[];
  evidenceExpectations: string[];
  strategicPriorities: string[];
  emotionalTriggers?: {
    positiveReactions: string[];
    negativeReactions: string[];
  };
  sessionDifficulty?: "easy" | "medium" | "hard";
  personaConfidence?: number;
}

type MeetingPhase = "opening" | "substantive" | "challenge" | "closing";

const PHASE_LABELS: Record<MeetingPhase, { label: string; description: string }> = {
  opening: { label: "Opening", description: "Walk the executive through your proposal." },
  substantive: { label: "Substantive", description: "Deep dive — specific follow-ups on your claims." },
  challenge: { label: "Challenge", description: "Pressure phase — assumptions under active scrutiny." },
  closing: { label: "Closing", description: "Decision time — prepare to commit." }
};

const DIFFICULTY_OPTIONS = [
  { value: "easy" as const, label: "Friendly Intro", description: "Slow pressure ramp, supportive signals, patient responses" },
  { value: "medium" as const, label: "Standard Meeting", description: "Balanced push, moderate pressure, professional challenge" },
  { value: "hard" as const, label: "Tough Room", description: "Fast ramp, maintains skepticism, demanding follow-ups" }
] as const;

function DifficultySelector({
  selected,
  onChange
}: {
  selected: "easy" | "medium" | "hard";
  onChange: (value: "easy" | "medium" | "hard") => void;
}): React.ReactNode {
  return (
    <div className="difficulty-selector">
      {DIFFICULTY_OPTIONS.map((option) => (
        <button
          key={option.value}
          type="button"
          className={`difficulty-card${selected === option.value ? " selected" : ""}`}
          onClick={() => onChange(option.value)}
        >
          <p style={{ margin: 0, fontWeight: 600, fontSize: "0.88rem", color: "var(--ink)" }}>
            {option.label}
          </p>
          <p style={{ margin: "0.25rem 0 0", fontSize: "0.76rem", color: "var(--muted)" }}>
            {option.description}
          </p>
        </button>
      ))}
    </div>
  );
}

function deriveTalkingPoints(
  strategicPriorities: string[],
  evidenceExpectations: string[],
  topObjections: string[]
): string[] {
  const points: string[] = [];
  strategicPriorities.slice(0, 2).forEach((p) => {
    points.push(`Lead with how your proposal addresses: ${stripCitations(p)}`);
  });
  evidenceExpectations.slice(0, 2).forEach((e) => {
    points.push(`Prepare specific data on: ${stripCitations(e)}`);
  });
  if (topObjections.length > 0) {
    points.push(`Proactively address their concern about: ${stripCitations(topObjections[0])}`);
  }
  return points;
}

function PreMeetingBrief({
  executiveName,
  topObjections,
  evidenceExpectations,
  strategicPriorities,
  emotionalTriggers,
  personaConfidence,
  difficulty,
  onDifficultyChange,
  onStart
}: {
  executiveName: string;
  topObjections: string[];
  evidenceExpectations: string[];
  strategicPriorities: string[];
  emotionalTriggers?: {
    positiveReactions: string[];
    negativeReactions: string[];
  };
  personaConfidence?: number;
  difficulty: "easy" | "medium" | "hard";
  onDifficultyChange: (value: "easy" | "medium" | "hard") => void;
  onStart: () => void;
}): React.ReactNode {
  const talkingPoints = deriveTalkingPoints(strategicPriorities, evidenceExpectations, topObjections);

  return (
    <div className="pre-meeting-brief">
      <div className="pre-meeting-brief-header">
        <h3>Pre-Call Briefing</h3>
        <p className="muted">Prepare for your call with {executiveName}</p>
      </div>
      {personaConfidence !== undefined ? (
        <div
          className="brief-confidence-badge"
          style={{
            padding: "0.35rem 0.6rem",
            borderRadius: "var(--radius)",
            fontSize: "0.78rem",
            fontWeight: 600,
            border: "1px solid",
            justifySelf: "start",
            ...(personaConfidence >= 0.6
              ? {
                  color: "var(--success)",
                  background: "var(--success-dim)",
                  borderColor: "rgba(34, 197, 94, 0.25)"
                }
              : {
                  color: "var(--warning)",
                  background: "var(--warning-dim)",
                  borderColor: "rgba(245, 158, 11, 0.25)"
                })
          }}
        >
          {personaConfidence >= 0.6
            ? `Persona confidence: ${Math.round(personaConfidence * 100)}%`
            : `Limited data — confidence: ${Math.round(personaConfidence * 100)}%`}
        </div>
      ) : null}
      {strategicPriorities.length > 0 ? (
        <div className="brief-section">
          <p className="brief-label">What they care about</p>
          <ul>
            {strategicPriorities.slice(0, 4).map((priority) => (
              <li key={priority}>{stripCitations(priority)}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {topObjections.length > 0 ? (
        <div className="brief-section">
          <p className="brief-label">Expect pushback on</p>
          <ul>
            {topObjections.slice(0, 3).map((obj) => (
              <li key={obj}>{stripCitations(obj)}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {emotionalTriggers && emotionalTriggers.positiveReactions.length > 0 ? (
        <div className="brief-section">
          <p className="brief-label">What will land well</p>
          <ul>
            {emotionalTriggers.positiveReactions.slice(0, 3).map((reaction) => (
              <li key={reaction}>{stripCitations(reaction)}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {talkingPoints.length > 0 ? (
        <div className="brief-section">
          <p className="brief-label">Recommended talking points</p>
          <ul>
            {talkingPoints.map((point) => (
              <li key={point}>{point}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {evidenceExpectations.length > 0 ? (
        <div className="brief-section">
          <p className="brief-label">Evidence to prepare</p>
          <ul>
            {evidenceExpectations.slice(0, 3).map((e) => (
              <li key={e}>{stripCitations(e)}</li>
            ))}
          </ul>
        </div>
      ) : null}
      <div className="brief-section">
        <p className="brief-label">Difficulty</p>
        <DifficultySelector selected={difficulty} onChange={onDifficultyChange} />
      </div>
      <button type="button" className="primary-button" onClick={onStart}>
        I&apos;m ready — start simulation
      </button>
    </div>
  );
}

type LiveMode = "loading" | "ready" | "manual";
type LiveProvider = "tavus" | "simli" | "none";

interface MediaReadiness {
  secureContext: boolean;
  hasMediaDevices: boolean;
  cameraPermission: string;
  microphonePermission: string;
  audioInputCount: number;
  videoInputCount: number;
}

interface TavusByokInput {
  tavusApiKey: string;
}

const DEFAULT_MEDIA_READINESS: MediaReadiness = {
  secureContext: false,
  hasMediaDevices: false,
  cameraPermission: "unknown",
  microphonePermission: "unknown",
  audioInputCount: 0,
  videoInputCount: 0
};

const DEFAULT_BYOK: TavusByokInput = {
  tavusApiKey: ""
};

function normalizePermission(state: unknown): string {
  if (typeof state !== "string") return "unknown";
  if (state === "granted" || state === "denied" || state === "prompt") {
    return state;
  }
  return "unknown";
}

function parseSseFrame(
  frame: string
): { event: string; payload: Record<string, unknown> } | null {
  const lines = frame.split("\n").map((line) => line.trim());
  const eventLine = lines.find((line) => line.startsWith("event:"));
  const dataLine = lines.find((line) => line.startsWith("data:"));

  if (!eventLine || !dataLine) return null;

  const event = eventLine.slice("event:".length).trim();
  const rawData = dataLine.slice("data:".length).trim();

  try {
    return {
      event,
      payload: JSON.parse(rawData) as Record<string, unknown>
    };
  } catch {
    return null;
  }
}

function speakText(text: string): void {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;

  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.rate = 1.02;
  utterance.pitch = 0.95;
  utterance.lang = "en-US";
  window.speechSynthesis.speak(utterance);
}

function shouldEnableByok(reasonCode: string | null): boolean {
  if (!reasonCode) return true;
  return [
    "tavus_credits_exhausted",
    "tavus_auth_failed",
    "tavus_not_configured",
    "tavus_start_failed",
    "live_call_bootstrap_error",
    "live_call_start_failed"
  ].includes(reasonCode);
}

function computeEngagement(pressureLevel: number): number {
  const inverted = (5 - Math.min(5, Math.max(0, pressureLevel))) / 5;
  return Math.round(inverted * 100);
}

function engagementClass(level: number): string {
  if (level > 70) return "engaged";
  if (level < 40) return "hostile";
  return "";
}

// ---------------------------------------------------------------------------
// Browser Speech Capture — Web Speech API
// ---------------------------------------------------------------------------

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function createSpeechRecognition(): any {
  if (typeof window === "undefined") return null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const w = window as any;
  const SpeechRecognition = w.SpeechRecognition ?? w.webkitSpeechRecognition;
  if (!SpeechRecognition) return null;

  const recognition = new SpeechRecognition();
  recognition.continuous = true;
  recognition.interimResults = false;
  recognition.lang = "en-US";
  recognition.maxAlternatives = 1;
  return recognition;
}

export function SimulationConsole({
  sessionId,
  openingPrompt,
  initialPressure,
  executiveName,
  company,
  personaSummary,
  topObjections,
  evidenceExpectations,
  strategicPriorities,
  emotionalTriggers,
  sessionDifficulty,
  personaConfidence
}: Props): React.ReactNode {
  const router = useRouter();

  const [messages, setMessages] = useState<Message[]>([
    {
      id: "opening",
      role: "assistant",
      text: openingPrompt,
      deliveryMode: "text_voice_fallback"
    }
  ]);
  const [draft, setDraft] = useState("");
  const [streamingAssistant, setStreamingAssistant] = useState("");
  const [pressureLevel, setPressureLevel] = useState(initialPressure);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [voiceFallbackEnabled, setVoiceFallbackEnabled] = useState(true);
  const [callNotes, setCallNotes] = useState("");
  const [liveMode, setLiveMode] = useState<LiveMode>("loading");
  const [liveBootBusy, setLiveBootBusy] = useState(false);
  const [liveProvider, setLiveProvider] = useState<LiveProvider>("none");
  const [callConversationId, setCallConversationId] = useState<string | null>(null);
  const [callUrl, setCallUrl] = useState<string | null>(null);
  const [simliSessionToken, setSimliSessionToken] = useState<string | null>(null);
  const [, setSimliFaceName] = useState<string | null>(null);
  const [liveReason, setLiveReason] = useState<string | null>(null);
  const [liveReasonCode, setLiveReasonCode] = useState<string | null>(null);
  const [liveReasonDetails, setLiveReasonDetails] = useState<string | null>(null);
  const [panelMode, setPanelMode] = useState<"live" | "manual">("live");
  const [mediaReadiness, setMediaReadiness] = useState<MediaReadiness>(
    DEFAULT_MEDIA_READINESS
  );
  const [mediaBusy, setMediaBusy] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [byok, setByok] = useState<TavusByokInput>(DEFAULT_BYOK);
  const [showBrief, setShowBrief] = useState(true);
  const [difficulty, setDifficulty] = useState<"easy" | "medium" | "hard">(
    sessionDifficulty ?? "medium"
  );
  const [showTranscript, setShowTranscript] = useState(false);
  const [coachingHints, setCoachingHints] = useState<CoachingHint[]>([]);
  const [coachingCollapsed, setCoachingCollapsed] = useState(false);
  const [coachingListening, setCoachingListening] = useState(false);
  const [lastHintAt, setLastHintAt] = useState(0);
  const lastCoachingNotesRef = useRef("");
  const coachingNotesTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [liveTranscriptLines, setLiveTranscriptLines] = useState<string[]>([]);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const recognitionRef = useRef<any>(null);
  const pendingSpeechRef = useRef<string[]>([]);
  const speechFlushTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const userTurnCount = useMemo(
    () => messages.filter((m) => m.role === "user").length,
    [messages]
  );

  const meetingPhase = useMemo((): MeetingPhase => {
    if (userTurnCount <= 1) return "opening";
    if (userTurnCount <= 4) return "substantive";
    if (userTurnCount <= 8) return "challenge";
    return "closing";
  }, [userTurnCount]);

  const pressureWidth = useMemo(
    () => `${Math.max(1, Math.min(5, pressureLevel)) * 20}%`,
    [pressureLevel]
  );

  const byokEnabled = useMemo(() => shouldEnableByok(liveReasonCode), [liveReasonCode]);

  const engagementLevel = useMemo(() => computeEngagement(pressureLevel), [pressureLevel]);

  const refreshMediaReadiness = useCallback(async (
    options?: { requestPermissions?: boolean }
  ): Promise<void> => {
    if (typeof window === "undefined") return;

    setMediaBusy(true);
    setMediaError(null);

    try {
      const secureContext = window.isSecureContext;
      const hasMediaDevices = Boolean(
        navigator.mediaDevices && navigator.mediaDevices.getUserMedia
      );

      if (options?.requestPermissions && hasMediaDevices) {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: true,
          video: true
        });
        stream.getTracks().forEach((track) => track.stop());
      }

      let cameraPermission = "unknown";
      let microphonePermission = "unknown";

      if ("permissions" in navigator && navigator.permissions?.query) {
        try {
          const [camera, microphone] = await Promise.all([
            navigator.permissions.query({
              name: "camera" as PermissionName
            }),
            navigator.permissions.query({
              name: "microphone" as PermissionName
            })
          ]);

          cameraPermission = normalizePermission(camera.state);
          microphonePermission = normalizePermission(microphone.state);
        } catch {
          // Permission query is not uniformly supported.
        }
      }

      let audioInputCount = 0;
      let videoInputCount = 0;

      if (hasMediaDevices && navigator.mediaDevices.enumerateDevices) {
        const devices = await navigator.mediaDevices.enumerateDevices();
        audioInputCount = devices.filter((d) => d.kind === "audioinput").length;
        videoInputCount = devices.filter((d) => d.kind === "videoinput").length;
      }

      setMediaReadiness({
        secureContext,
        hasMediaDevices,
        cameraPermission,
        microphonePermission,
        audioInputCount,
        videoInputCount
      });
    } catch (caught) {
      setMediaError(
        caught instanceof Error ? caught.message : "Failed to inspect media readiness"
      );
    } finally {
      setMediaBusy(false);
    }
  }, []);

  const startLiveCall = useCallback(async (overrides?: Partial<TavusByokInput>): Promise<void> => {
    setLiveBootBusy(true);
    setLiveMode("loading");

    try {
      const payload = {
        tavusApiKey: overrides?.tavusApiKey?.trim() || undefined,
        difficulty
      };

      const response = await fetch(`/api/sessions/${sessionId}/call/start`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload)
      });

      if (!response.ok) {
        setLiveMode("manual");
        setPanelMode("manual");
        setLiveReason("Live call setup failed. Manual coach mode is active.");
        setLiveReasonCode("live_call_start_failed");
        setLiveReasonDetails(null);
        return;
      }

      const responsePayload = (await response.json()) as {
        mode?: string;
        conversationUrl?: string;
        conversationId?: string;
        sessionToken?: string;
        faceName?: string;
        reasonCode?: string;
        reason?: string;
        reasonDetails?: string;
      };

      // Simli live path
      if (
        responsePayload.mode === "simli_live" &&
        responsePayload.sessionToken
      ) {
        setLiveMode("ready");
        setLiveProvider("simli");
        setPanelMode("live");
        setSimliSessionToken(responsePayload.sessionToken);
        setSimliFaceName(responsePayload.faceName ?? null);
        setLiveReason(null);
        setLiveReasonCode(null);
        setLiveReasonDetails(null);
        // Fetch persona-primed coaching hints for live mode
        setCoachingListening(true);
        fetch(`/api/sessions/${sessionId}/coaching`)
          .then((res) => parseCoachingSseStream(res))
          .catch(() => setCoachingListening(false));
        return;
      }

      // Tavus live path
      if (
        responsePayload.mode === "tavus_live" &&
        responsePayload.conversationUrl &&
        responsePayload.conversationId
      ) {
        setLiveMode("ready");
        setLiveProvider("tavus");
        setPanelMode("live");
        setCallUrl(responsePayload.conversationUrl);
        setCallConversationId(responsePayload.conversationId);
        setLiveReason(null);
        setLiveReasonCode(null);
        setLiveReasonDetails(null);
        // Fetch persona-primed coaching hints for live mode
        setCoachingListening(true);
        fetch(`/api/sessions/${sessionId}/coaching`)
          .then((res) => parseCoachingSseStream(res))
          .catch(() => setCoachingListening(false));
        return;
      }

      setLiveMode("manual");
      setPanelMode("manual");
      setLiveReason(responsePayload.reason ?? "Live call unavailable. Manual coach mode is active.");
      setLiveReasonCode(responsePayload.reasonCode ?? "live_call_unavailable");
      setLiveReasonDetails(responsePayload.reasonDetails ?? null);
    } catch {
      setLiveMode("manual");
      setPanelMode("manual");
      setLiveReason("Live call bootstrap failed. Manual coach mode is active.");
      setLiveReasonCode("live_call_bootstrap_error");
      setLiveReasonDetails(null);
    } finally {
      setLiveBootBusy(false);
    }
  }, [sessionId, difficulty]);

  useEffect(() => {
    refreshMediaReadiness().catch(() => {
      // Diagnostic only.
    });

    fetch(`/api/sessions/${sessionId}/start`, { method: "POST" }).catch(() => {
      // Session can continue via /live.
    });

    // Auto-collapse coaching panel on smaller screens
    if (typeof window !== "undefined" && window.innerWidth < 1024) {
      setCoachingCollapsed(true);
    }
  }, [sessionId, refreshMediaReadiness]);

  // Debounced notes-based coaching hints for live avatar mode
  useEffect(() => {
    if (liveMode !== "ready" || !callNotes.trim()) return;

    const newChars = callNotes.length - lastCoachingNotesRef.current.length;
    if (newChars < 50) return;

    if (coachingNotesTimerRef.current) {
      clearTimeout(coachingNotesTimerRef.current);
    }

    coachingNotesTimerRef.current = setTimeout(() => {
      lastCoachingNotesRef.current = callNotes;
      setCoachingListening(true);
      fetch(`/api/sessions/${sessionId}/coaching?notes=${encodeURIComponent(callNotes)}`)
        .then((res) => parseCoachingSseStream(res))
        .catch(() => setCoachingListening(false));
    }, 20_000);

    return () => {
      if (coachingNotesTimerRef.current) {
        clearTimeout(coachingNotesTimerRef.current);
      }
    };
  }, [callNotes, liveMode, sessionId]);

  // Flush pending speech segments to backend
  const flushSpeech = useCallback(() => {
    const segments = pendingSpeechRef.current;
    if (segments.length === 0) return;
    pendingSpeechRef.current = [];

    const payload = {
      segments: segments.map((text) => ({
        speaker: "user" as const,
        text,
        startedAtMs: Date.now() - 3000,
        endedAtMs: Date.now()
      }))
    };

    fetch(`/api/sessions/${sessionId}/transcript`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload)
    }).catch(() => {
      // Best-effort transcript save
    });
  }, [sessionId]);

  // Start/stop speech recognition when live call starts/ends
  useEffect(() => {
    if (liveMode !== "ready" || panelMode !== "live") {
      // Stop recognition when not in live mode
      if (recognitionRef.current) {
        try { recognitionRef.current.stop(); } catch { /* ignore */ }
        recognitionRef.current = null;
      }
      return;
    }

    const recognition = createSpeechRecognition();
    if (!recognition) return;

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    recognition.onresult = (event: any) => {
      for (let i = event.resultIndex; i < event.results.length; i++) {
        if (event.results[i].isFinal) {
          const text = event.results[i][0].transcript.trim();
          if (text.length < 3) continue;

          setLiveTranscriptLines((prev) => [...prev.slice(-49), text]);
          pendingSpeechRef.current.push(text);

          // Debounce flush: send batch every 8 seconds
          if (speechFlushTimerRef.current) clearTimeout(speechFlushTimerRef.current);
          speechFlushTimerRef.current = setTimeout(() => flushSpeech(), 8000);
        }
      }
    };

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    recognition.onerror = (event: any) => {
      if (event.error === "no-speech" || event.error === "aborted") return;
      console.warn("[speech] recognition error:", event.error);
    };

    // Auto-restart on unexpected end
    recognition.onend = () => {
      if (liveMode === "ready" && panelMode === "live" && recognitionRef.current === recognition) {
        try { recognition.start(); } catch { /* ignore */ }
      }
    };

    try {
      recognition.start();
      recognitionRef.current = recognition;
    } catch {
      // Browser may block without user gesture
    }

    return () => {
      try { recognition.stop(); } catch { /* ignore */ }
      recognitionRef.current = null;
      // Flush any remaining speech on cleanup
      flushSpeech();
    };
  }, [liveMode, panelMode, flushSpeech]);

  async function parseCoachingSseStream(response: Response): Promise<void> {
    if (!response.ok || !response.body) return;

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const frames = buffer.split("\n\n");
      buffer = frames.pop() ?? "";

      for (const frame of frames) {
        const parsed = parseSseFrame(frame);
        if (!parsed) continue;

        if (parsed.event === "coaching_status") {
          setCoachingListening(parsed.payload.status === "listening");
        }

        if (parsed.event === "coaching_hint") {
          const hint: CoachingHint = {
            id: String(parsed.payload.id ?? `hint-${Date.now()}-${Math.random()}`),
            category: (parsed.payload.category as CoachingHint["category"]) ?? "gap",
            urgency: (parsed.payload.urgency as CoachingHint["urgency"]) ?? "tip",
            text: String(parsed.payload.text ?? ""),
            sourceRef: typeof parsed.payload.sourceRef === "string" ? parsed.payload.sourceRef : undefined,
            generatedAt: Date.now()
          };
          setCoachingHints((prev) => [hint, ...prev]);
          setLastHintAt(Date.now());
          setCoachingListening(false);
        }
      }
    }
  }

  function handleBriefStart(): void {
    setShowBrief(false);
    startLiveCall().catch(() => {
      setLiveMode("manual");
      setPanelMode("manual");
      setLiveReason("Live call bootstrap failed. Manual coach mode is active.");
      setLiveReasonCode("live_call_bootstrap_error");
      setLiveReasonDetails(null);
    });
  }

  async function retryLiveWithByok(): Promise<void> {
    setError(null);

    if (!byok.tavusApiKey.trim()) {
      setError("Enter a Tavus API key to start a live avatar room.");
      return;
    }

    await startLiveCall(byok);
  }

  async function sendMessage(): Promise<void> {
    if (!draft.trim() || busy) return;

    setBusy(true);
    setError(null);

    const userText = draft.trim();
    setDraft("");

    setMessages((previous) => [
      ...previous,
      {
        id: `user-${Date.now()}`,
        role: "user",
        text: userText
      }
    ]);

    try {
      const response = await fetch(`/api/sessions/${sessionId}/live`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-last-hint-at": String(lastHintAt)
        },
        body: JSON.stringify({ text: userText })
      });

      if (!response.ok || !response.body) {
        throw new Error("Simulation stream failed");
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let assistantAggregate = "";

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const frames = buffer.split("\n\n");
        buffer = frames.pop() ?? "";

        for (const frame of frames) {
          const parsed = parseSseFrame(frame);
          if (!parsed) continue;

          if (parsed.event === "interrupt") {
            setMessages((previous) => [
              ...previous,
              {
                id: `interrupt-${Date.now()}-${Math.random()}`,
                role: "interrupt",
                text: String(parsed.payload.text ?? "Interrupt")
              }
            ]);
          }

          if (parsed.event === "pressure") {
            const nextLevel = Number(parsed.payload.level ?? pressureLevel);
            if (!Number.isNaN(nextLevel)) {
              setPressureLevel(nextLevel);
            }
          }

          if (parsed.event === "assistant_chunk") {
            assistantAggregate = `${assistantAggregate} ${String(
              parsed.payload.text ?? ""
            )}`.trim();
            setStreamingAssistant(assistantAggregate);
          }

          if (parsed.event === "assistant_done") {
            const finalText = String(
              parsed.payload.text ?? assistantAggregate
            ).trim();
            const deliveryMode =
              (parsed.payload.deliveryMode as Message["deliveryMode"]) ??
              "text_voice_fallback";
            const avatarClipUrl =
              typeof parsed.payload.avatarClipUrl === "string"
                ? parsed.payload.avatarClipUrl
                : undefined;
            const coachingHintText =
              typeof parsed.payload.coachingHint === "string" && parsed.payload.coachingHint
                ? parsed.payload.coachingHint
                : undefined;

            setMessages((previous) => [
              ...previous,
              {
                id: `assistant-${Date.now()}`,
                role: "assistant",
                text: finalText,
                avatarClipUrl,
                deliveryMode,
                coachingHint: coachingHintText
              }
            ]);
            setStreamingAssistant("");
            setCoachingListening(true);

            const level = Number(
              parsed.payload.pressureLevel ?? pressureLevel
            );
            if (!Number.isNaN(level)) {
              setPressureLevel(level);
            }

            if (
              voiceFallbackEnabled &&
              (!avatarClipUrl || deliveryMode !== "avatar_clip")
            ) {
              speakText(finalText);
            }
          }

          if (parsed.event === "coaching_status") {
            setCoachingListening(parsed.payload.status === "listening");
          }

          if (parsed.event === "coaching_hint") {
            const hint: CoachingHint = {
              id: String(parsed.payload.id ?? `hint-${Date.now()}-${Math.random()}`),
              category: (parsed.payload.category as CoachingHint["category"]) ?? "gap",
              urgency: (parsed.payload.urgency as CoachingHint["urgency"]) ?? "tip",
              text: String(parsed.payload.text ?? ""),
              sourceRef: typeof parsed.payload.sourceRef === "string" ? parsed.payload.sourceRef : undefined,
              generatedAt: Date.now()
            };
            setCoachingHints((prev) => [hint, ...prev]);
            setLastHintAt(Date.now());
            setCoachingListening(false);
          }
        }
      }
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Unexpected simulation error"
      );
    } finally {
      setBusy(false);
    }
  }

  async function endAndGenerateReport(): Promise<void> {
    setBusy(true);
    setError(null);

    // Stop speech recognition and flush remaining captured speech
    if (recognitionRef.current) {
      try { recognitionRef.current.stop(); } catch { /* ignore */ }
      recognitionRef.current = null;
    }
    if (speechFlushTimerRef.current) {
      clearTimeout(speechFlushTimerRef.current);
      speechFlushTimerRef.current = null;
    }
    // Synchronously flush any pending speech before ending call
    if (pendingSpeechRef.current.length > 0) {
      const segments = pendingSpeechRef.current;
      pendingSpeechRef.current = [];
      try {
        await fetch(`/api/sessions/${sessionId}/transcript`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            segments: segments.map((text) => ({
              speaker: "user" as const,
              text,
              startedAtMs: Date.now() - 3000,
              endedAtMs: Date.now()
            }))
          })
        });
      } catch { /* best-effort */ }
    }

    try {
      // Always call call/end to import transcript (Simli, Tavus, or manual with notes)
      const closeResponse = await fetch(`/api/sessions/${sessionId}/call/end`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          conversationId: callConversationId ?? undefined,
          notes: callNotes.trim() || undefined
        })
      });

      if (!closeResponse.ok) {
        throw new Error("Call close step failed");
      }

      const response = await fetch(`/api/sessions/${sessionId}/report/generate`, {
        method: "POST"
      });

      if (!response.ok) {
        throw new Error("Report generation failed");
      }

      router.push(`/session/${sessionId}/report`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unexpected report error");
      setBusy(false);
    }
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLTextAreaElement>): void {
    if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
      event.preventDefault();
      sendMessage();
    }
  }

  if (showBrief) {
    return (
      <section className="meet-shell" style={{ gridTemplateColumns: "1fr" }}>
        <div className="panel glass-card" style={{ maxWidth: "48rem", margin: "0 auto", width: "100%" }}>
          <PreMeetingBrief
            executiveName={executiveName}
            topObjections={topObjections}
            evidenceExpectations={evidenceExpectations}
            strategicPriorities={strategicPriorities}
            emotionalTriggers={emotionalTriggers}
            personaConfidence={personaConfidence}
            difficulty={difficulty}
            onDifficultyChange={setDifficulty}
            onStart={handleBriefStart}
          />
        </div>
      </section>
    );
  }

  return (
    <section className={panelMode === "live" && liveMode === "ready" ? "coaching-layout-wrapper" : "meet-shell-with-coaching"}>
      {panelMode === "live" && liveMode === "ready" ? (
        <>
          <div className="sim-split-layout">
            <div className={`sim-avatar-panel engagement-ring ${engagementClass(engagementLevel)}`}>
              {liveProvider === "simli" && simliSessionToken ? (
                <iframe
                  src={simliSessionToken}
                  title="Live executive simulation call"
                  allow="camera; microphone; fullscreen; autoplay"
                />
              ) : liveProvider === "tavus" && callUrl ? (
                <iframe
                  src={callUrl}
                  title="Live executive simulation call"
                  allow="camera; microphone; fullscreen; autoplay"
                />
              ) : null}
            </div>
            <aside className="sim-side-panel">
              <div className="meet-stage-header">
                <div>
                  <p className="eyebrow" style={{ marginTop: 0 }}>
                    Executive Simulation Call
                  </p>
                  <p className="muted">
                    {executiveName} {"\u00b7"} {company}
                  </p>
                </div>
                <span className="chip">
                  {liveProvider === "simli" ? "Simli avatar" : "Live avatar"}
                </span>
              </div>

              <div>
                <p className="muted" style={{ marginBottom: "0.35rem" }}>
                  Pressure: {pressureLevel}/5
                  {pressureLevel >= 4 ? <span className="pressure-badge" style={{ marginLeft: "0.5rem" }}>High</span> : null}
                </p>
                <div className="pressure-meter" aria-hidden>
                  <div className="pressure-fill" style={{ width: pressureWidth }} />
                </div>
              </div>

              <button
                type="button"
                className={`transcript-toggle-btn secondary-button`}
                onClick={() => setShowTranscript((prev) => !prev)}
              >
                {showTranscript ? "Hide Transcript" : "Show Transcript"}
              </button>
              {showTranscript ? (
                <div className="live-transcript-panel">
                  {liveTranscriptLines.length > 0 ? (
                    <div style={{ maxHeight: "10rem", overflowY: "auto", fontSize: "0.82rem", lineHeight: 1.5 }}>
                      {liveTranscriptLines.map((line, i) => (
                        <p key={i} style={{ margin: "0.2rem 0", color: "var(--ink)" }}>
                          <span style={{ color: "var(--accent)", fontWeight: 600 }}>You: </span>{line}
                        </p>
                      ))}
                    </div>
                  ) : (
                    <p className="muted tiny">Speech capture active — your words will appear here as you speak.</p>
                  )}
                  <textarea
                    value={callNotes}
                    onChange={(event) => setCallNotes(event.target.value)}
                    placeholder="Additional notes (optional)"
                    style={{ minHeight: "3rem", marginTop: "0.5rem" }}
                  />
                </div>
              ) : null}

              <button
                type="button"
                className="primary-button"
                onClick={endAndGenerateReport}
                disabled={busy}
                style={{ marginTop: "auto" }}
              >
                {busy ? "Finalizing..." : "End Call + Generate Report"}
              </button>

              {error ? (
                <p style={{ color: "var(--danger)", margin: 0 }}>{error}</p>
              ) : null}
            </aside>
          </div>
          <CoachingPanel
            hints={coachingHints}
            isListening={coachingListening}
            collapsed={coachingCollapsed}
            onToggleCollapse={() => setCoachingCollapsed((prev) => !prev)}
          />
        </>
      ) : (
        <>
          <div className="panel glass-card meet-stage">
            <div className="meet-stage-header">
              <div>
                <p className="eyebrow" style={{ marginTop: 0 }}>
                  Executive Simulation Call
                </p>
                <p className="muted">
                  {executiveName} {"\u00b7"} {company}
                </p>
              </div>
              <span className="chip">
                {liveMode === "loading" ? "Connecting" : "Manual coach"}
              </span>
            </div>

            <div className="meet-video-frame">
              <div className="meet-placeholder">
                <p style={{ margin: 0 }}>
                  {liveMode === "loading"
                    ? "Connecting live avatar..."
                    : "Live avatar unavailable. Manual coach mode is active."}
                </p>
                {liveReason ? (
                  <p className="muted" style={{ marginTop: "0.55rem" }}>
                    {liveReason}
                  </p>
                ) : null}
                {liveReasonDetails &&
                liveReasonCode &&
                liveReasonCode !== "tavus_credits_exhausted" ? (
                  <p className="muted tiny" style={{ marginTop: "0.35rem" }}>
                    Details: {liveReasonDetails}
                  </p>
                ) : null}
              </div>
              <div className="meet-self-tile">
                <p style={{ margin: 0 }}>You</p>
                <p className="muted" style={{ marginTop: "0.25rem" }}>
                  Presenter view
                </p>
              </div>
            </div>

            {liveMode !== "ready" && byokEnabled ? (
              <section className="meet-byok-box">
                <div className="section-title-row">
                  <h3 style={{ margin: 0 }}>Use Your Tavus Key</h3>
                  <span className="chip">BYOK</span>
                </div>
                <p className="muted tiny" style={{ marginTop: "0.3rem" }}>
                  Your key is used only for this call-start request and is not persisted.
                  Replica, persona, and Tavus base URL are auto-filled from server defaults.
                </p>
                <div className="form-grid" style={{ marginTop: "0.45rem" }}>
                  <label>
                    Tavus API Key
                    <input
                      type="password"
                      value={byok.tavusApiKey}
                      onChange={(event) =>
                        setByok((current) => ({ ...current, tavusApiKey: event.target.value }))
                      }
                      placeholder="tvs_..."
                    />
                  </label>
                </div>
                <div className="chat-actions" style={{ marginTop: "0.45rem" }}>
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={retryLiveWithByok}
                    disabled={liveBootBusy}
                  >
                    {liveBootBusy ? "Retrying..." : "Retry Live With BYOK"}
                  </button>
                </div>
              </section>
            ) : null}

            <div className="meet-controls">
              <button
                type="button"
                className="secondary-button"
                onClick={() => setPanelMode("live")}
                disabled={liveMode !== "ready"}
              >
                Live Panel
              </button>
              <button
                type="button"
                className="secondary-button"
                onClick={() => setPanelMode("manual")}
              >
                Manual Coach
              </button>
              <button
                type="button"
                className="primary-button"
                onClick={endAndGenerateReport}
                disabled={busy}
              >
                {busy ? "Finalizing..." : "End Call + Generate Report"}
              </button>
            </div>
          </div>

          <aside className="panel glass-card meet-sidebar">
            <div>
              <h2 style={{ marginTop: 0, marginBottom: "0.4rem" }}>Agent Brief</h2>
              <p className="muted">
                Behavioral simulation only. This is not voice or identity impersonation.
              </p>
              {personaSummary ? <p className="muted">{stripCitations(personaSummary)}</p> : null}
              {topObjections.length > 0 ? (
                <>
                  <p style={{ marginBottom: "0.35rem" }}>Likely executive pushback</p>
                  <ul className="status-log" style={{ marginTop: 0 }}>
                    {topObjections.slice(0, 3).map((item) => (
                      <li key={item}>{stripCitations(item)}</li>
                    ))}
                  </ul>
                </>
              ) : null}
            </div>

            <div className="meet-media-check">
              <p style={{ marginTop: 0, marginBottom: "0.3rem" }}>Media Readiness</p>
              <div className="meet-media-grid">
                <p className="muted">
                  Secure context: <strong>{mediaReadiness.secureContext ? "Yes" : "No"}</strong>
                </p>
                <p className="muted">
                  Media API: <strong>{mediaReadiness.hasMediaDevices ? "Available" : "Missing"}</strong>
                </p>
                <p className="muted">
                  Camera permission: <strong>{mediaReadiness.cameraPermission}</strong>
                </p>
                <p className="muted">
                  Mic permission: <strong>{mediaReadiness.microphonePermission}</strong>
                </p>
                <p className="muted">
                  Audio devices: <strong>{mediaReadiness.audioInputCount}</strong>
                </p>
                <p className="muted">
                  Video devices: <strong>{mediaReadiness.videoInputCount}</strong>
                </p>
              </div>
              <div className="chat-actions" style={{ marginTop: "0.45rem" }}>
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => refreshMediaReadiness()}
                  disabled={mediaBusy}
                >
                  {mediaBusy ? "Checking..." : "Refresh Check"}
                </button>
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => refreshMediaReadiness({ requestPermissions: true })}
                  disabled={mediaBusy || !mediaReadiness.hasMediaDevices}
                >
                  Enable Camera + Mic
                </button>
              </div>
              {mediaError ? (
                <p className="muted" style={{ color: "var(--danger)", marginTop: "0.4rem" }}>
                  {mediaError}
                </p>
              ) : null}
            </div>

            <div>
              <p className="muted" style={{ marginBottom: "0.35rem" }}>
                Pressure: {pressureLevel}/5
                {pressureLevel >= 4 ? <span className="pressure-badge" style={{ marginLeft: "0.5rem" }}>High</span> : null}
              </p>
              <div className="pressure-meter" aria-hidden>
                <div className="pressure-fill" style={{ width: pressureWidth }} />
              </div>
            </div>

            <div className="manual-shell">
              <div className={`meeting-phase-banner phase-${meetingPhase}`}>
                <span className="phase-label">{PHASE_LABELS[meetingPhase].label}</span>
                <span className="muted" style={{ fontSize: "0.8rem" }}>{PHASE_LABELS[meetingPhase].description}</span>
              </div>
              <div className="chat-log manual-log">
                {messages.map((message) => (
                  <article className={`message ${message.role}`} key={message.id}>
                    <p style={{ margin: 0 }}>{message.text}</p>
                    {message.role === "assistant" && message.coachingHint ? (
                      <p className="coaching-hint">{message.coachingHint}</p>
                    ) : null}
                    {message.role === "assistant" && message.avatarClipUrl ? (
                      <video
                        className="assistant-clip"
                        src={message.avatarClipUrl}
                        controls
                        preload="metadata"
                      />
                    ) : null}
                  </article>
                ))}
                {streamingAssistant ? (
                  <article className="message assistant">{streamingAssistant}</article>
                ) : null}
              </div>

              <div className="chat-input">
                <textarea
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder="Type your pitch response... (Cmd+Enter to send)"
                />
                {busy ? (
                  <p className="muted" style={{ margin: 0 }}>
                    Thinking under pressure...
                  </p>
                ) : null}
                {error ? (
                  <p style={{ color: "var(--danger)", margin: 0 }}>{error}</p>
                ) : null}
                <div className="chat-actions">
                  <button
                    type="button"
                    className="primary-button"
                    onClick={sendMessage}
                    disabled={busy || !draft.trim()}
                  >
                    {busy ? "Running..." : "Send Turn"}
                  </button>
                  <label
                    style={{
                      marginLeft: "auto",
                      display: "flex",
                      alignItems: "center",
                      gap: "0.4rem"
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={voiceFallbackEnabled}
                      onChange={(event) =>
                        setVoiceFallbackEnabled(event.target.checked)
                      }
                    />
                    Voice fallback
                  </label>
                </div>
              </div>
            </div>

            {error && panelMode === "live" ? (
              <p style={{ color: "var(--danger)", margin: 0 }}>{error}</p>
            ) : null}
          </aside>
          <CoachingPanel
            hints={coachingHints}
            isListening={coachingListening}
            collapsed={coachingCollapsed}
            onToggleCollapse={() => setCoachingCollapsed((prev) => !prev)}
          />
        </>
      )}
    </section>
  );
}
