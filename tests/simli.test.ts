import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  hasSimliConfigured,
  pickDefaultFace,
  resolveSessionToken,
  resolveSessionId,
  createSimliSession
} from "@/lib/services/simli";

// ─── resolveSessionToken ────────────────────────────────────────────

describe("resolveSessionToken", () => {
  it("extracts snake_case session_token", () => {
    expect(resolveSessionToken({ session_token: "tok_abc" })).toBe("tok_abc");
  });

  it("extracts camelCase sessionToken", () => {
    expect(resolveSessionToken({ sessionToken: "tok_camel" })).toBe("tok_camel");
  });

  it("extracts nested data.session_token", () => {
    expect(
      resolveSessionToken({ data: { session_token: "tok_nested" } })
    ).toBe("tok_nested");
  });

  it("extracts nested data.sessionToken", () => {
    expect(
      resolveSessionToken({ data: { sessionToken: "tok_nested_camel" } })
    ).toBe("tok_nested_camel");
  });

  it("extracts roomUrl (newer API format)", () => {
    expect(resolveSessionToken({ roomUrl: "https://room.simli.ai/abc" })).toBe(
      "https://room.simli.ai/abc"
    );
  });

  it("extracts room_url (snake_case variant)", () => {
    expect(resolveSessionToken({ room_url: "https://room.simli.ai/def" })).toBe(
      "https://room.simli.ai/def"
    );
  });

  it("extracts token field as last resort", () => {
    expect(resolveSessionToken({ token: "tok_last" })).toBe("tok_last");
  });

  it("returns null when no token field exists", () => {
    expect(resolveSessionToken({ id: "abc" })).toBeNull();
  });

  it("returns null for empty string token", () => {
    expect(resolveSessionToken({ session_token: "" })).toBeNull();
  });

  it("prefers session_token over sessionToken", () => {
    expect(
      resolveSessionToken({ session_token: "snake", sessionToken: "camel" })
    ).toBe("snake");
  });
});

// ─── resolveSessionId ───────────────────────────────────────────────

describe("resolveSessionId", () => {
  it("extracts snake_case session_id", () => {
    expect(resolveSessionId({ session_id: "sid_1" }, "fb")).toBe("sid_1");
  });

  it("extracts camelCase sessionId", () => {
    expect(resolveSessionId({ sessionId: "sid_2" }, "fb")).toBe("sid_2");
  });

  it("returns fallback when missing", () => {
    expect(resolveSessionId({ foo: "bar" }, "fallback_id")).toBe("fallback_id");
  });

  it("extracts nested data.session_id", () => {
    expect(
      resolveSessionId({ data: { session_id: "nested_sid" } }, "fb")
    ).toBe("nested_sid");
  });
});

// ─── pickDefaultFace ────────────────────────────────────────────────

describe("pickDefaultFace", () => {
  it("is deterministic for the same sessionId", () => {
    const a = pickDefaultFace("session_42");
    const b = pickDefaultFace("session_42");
    expect(a).toEqual(b);
  });

  it("varies for different sessionIds", () => {
    const faces = new Set<string>();
    for (let i = 0; i < 20; i++) {
      faces.add(pickDefaultFace(`session_${i}`).id);
    }
    expect(faces.size).toBeGreaterThan(1);
  });

  it("always returns a valid face with id and name", () => {
    const face = pickDefaultFace("any_session");
    expect(face.id).toBeTruthy();
    expect(face.name).toBeTruthy();
  });
});

// ─── hasSimliConfigured ─────────────────────────────────────────────

describe("hasSimliConfigured", () => {
  const originalEnv = process.env;

  beforeEach(() => {
    vi.stubEnv("SIMLI_API_KEY", "");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("returns true when SIMLI_API_KEY is set", () => {
    vi.stubEnv("SIMLI_API_KEY", "sk_test_123");
    expect(hasSimliConfigured()).toBe(true);
  });

  it("returns false when SIMLI_API_KEY is empty", () => {
    vi.stubEnv("SIMLI_API_KEY", "");
    expect(hasSimliConfigured()).toBe(false);
  });

  it("returns false when SIMLI_API_KEY is whitespace", () => {
    vi.stubEnv("SIMLI_API_KEY", "   ");
    expect(hasSimliConfigured()).toBe(false);
  });
});

// ─── createSimliSession ─────────────────────────────────────────────

describe("createSimliSession", () => {
  beforeEach(() => {
    vi.stubEnv("SIMLI_API_KEY", "sk_test_key");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  const baseInput = {
    sessionId: "sess_100",
    systemPrompt: "You are an executive.",
    firstMessage: "Hello"
  };

  it("succeeds with snake_case response", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({ session_token: "tok_snake", session_id: "sid_1" }),
        { status: 200 }
      )
    );

    const result = await createSimliSession(baseInput);
    expect(result.sessionToken).toBe("tok_snake");
    expect(result.sessionId).toBe("sid_1");
    expect(result.provider).toBe("simli");
  });

  it("succeeds with camelCase response", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({ sessionToken: "tok_camel", sessionId: "sid_2" }),
        { status: 200 }
      )
    );

    const result = await createSimliSession(baseInput);
    expect(result.sessionToken).toBe("tok_camel");
    expect(result.sessionId).toBe("sid_2");
  });

  it("succeeds with roomUrl response (newer API format)", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({ roomUrl: "https://room.simli.ai/xyz", sessionId: "sid_3" }),
        { status: 200 }
      )
    );

    const result = await createSimliSession(baseInput);
    expect(result.sessionToken).toBe("https://room.simli.ai/xyz");
    expect(result.sessionId).toBe("sid_3");
  });

  it("throws when SIMLI_API_KEY is missing", async () => {
    vi.stubEnv("SIMLI_API_KEY", "");
    await expect(createSimliSession(baseInput)).rejects.toThrow(
      "Simli is not configured"
    );
  });

  it("throws descriptive error when no token in response", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ id: "abc", status: "ok" }), {
        status: 200
      })
    );

    await expect(createSimliSession(baseInput)).rejects.toThrow(
      /keys present.*id.*status/
    );
  });

  it("throws on HTTP error", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response("rate limited", { status: 429 })
    );

    await expect(createSimliSession(baseInput)).rejects.toThrow(
      /Simli API error 429/
    );
  });

  it("sends correct request body", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({ session_token: "tok", session_id: "sid" }),
        { status: 200 }
      )
    );

    await createSimliSession(baseInput);

    const call = fetchSpy.mock.calls[0];
    const body = JSON.parse(call[1]!.body as string);
    expect(body.apiKey).toBe("sk_test_key");
    expect(body.systemPrompt).toBe("You are an executive.");
    expect(body.firstMessage).toBe("Hello");
    expect(body.metadata.sessionId).toBe("sess_100");
  });

  it("truncates long systemPrompt and firstMessage", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({ session_token: "tok", session_id: "sid" }),
        { status: 200 }
      )
    );

    await createSimliSession({
      sessionId: "sess_long",
      systemPrompt: "x".repeat(5000),
      firstMessage: "y".repeat(1000)
    });

    const body = JSON.parse(fetchSpy.mock.calls[0][1]!.body as string);
    expect(body.systemPrompt.length).toBeLessThanOrEqual(2000);
    expect(body.firstMessage.length).toBeLessThanOrEqual(300);
  });
});
