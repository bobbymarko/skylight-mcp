import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

function jsonResponse(status: number, body: unknown): Response {
  const headers = new Headers();
  headers.set("content-type", "application/json");
  return new Response(JSON.stringify(body), { status, headers });
}

describe("updateChore", () => {
  beforeEach(() => {
    process.env.SKYLIGHT_TOKEN = "test-token";
    process.env.SKYLIGHT_FRAME_ID = "4392120";
    vi.resetModules();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    delete process.env.SKYLIGHT_TOKEN;
    delete process.env.SKYLIGHT_FRAME_ID;
  });

  it("sends a flat PUT body and maps status 'completed' -> 'complete'", async () => {
    let capturedMethod = "";
    let capturedBody: Record<string, unknown> = {};

    const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      expect(url).toContain("/api/frames/4392120/chores/123");
      capturedMethod = init?.method ?? "GET";
      capturedBody = JSON.parse((init?.body as string) ?? "{}");
      return jsonResponse(200, {
        data: { id: "123", type: "chore", attributes: { status: "complete", completed_on: "2026-06-24" } },
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    const { updateChore } = await import("../src/api/endpoints/chores.js");
    const result = await updateChore("123", { status: "completed" });

    expect(capturedMethod).toBe("PUT");
    // Flat body, not JSON:API nested { data: { attributes } }
    expect(capturedBody).toEqual({ status: "complete" });
    expect("data" in capturedBody).toBe(false);
    expect(result.attributes.status).toBe("complete");
  });

  it("passes through a literal 'pending' status unchanged", async () => {
    let capturedBody: Record<string, unknown> = {};
    const fetchMock = vi.fn(async (_input: string | URL | Request, init?: RequestInit) => {
      capturedBody = JSON.parse((init?.body as string) ?? "{}");
      return jsonResponse(200, {
        data: { id: "123", type: "chore", attributes: { status: "pending" } },
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    const { updateChore } = await import("../src/api/endpoints/chores.js");
    await updateChore("123", { status: "pending" });

    expect(capturedBody).toEqual({ status: "pending" });
  });

  it("sends routine and track_habit flags when provided", async () => {
    let capturedBody: Record<string, unknown> = {};
    const fetchMock = vi.fn(async (_input: string | URL | Request, init?: RequestInit) => {
      capturedBody = JSON.parse((init?.body as string) ?? "{}");
      return jsonResponse(200, {
        data: { id: "123", type: "chore", attributes: { summary: "x", routine: true } },
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    const { updateChore } = await import("../src/api/endpoints/chores.js");
    await updateChore("123", { routine: true, trackHabit: true });

    expect(capturedBody.routine).toBe(true);
    expect(capturedBody.track_habit).toBe(true);
  });

  it("sends category_ids array for multiple assignees and nulls the singular field", async () => {
    let capturedBody: Record<string, unknown> = {};
    const fetchMock = vi.fn(async (_input: string | URL | Request, init?: RequestInit) => {
      capturedBody = JSON.parse((init?.body as string) ?? "{}");
      return jsonResponse(200, {
        data: { id: "123", type: "chore", attributes: { summary: "x" } },
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    const { updateChore } = await import("../src/api/endpoints/chores.js");
    await updateChore("123", { categoryIds: ["a", "b"] });

    expect(capturedBody.category_ids).toEqual(["a", "b"]);
    expect(capturedBody.category_id).toBeNull();
  });
});

describe("createChore", () => {
  beforeEach(() => {
    process.env.SKYLIGHT_TOKEN = "test-token";
    process.env.SKYLIGHT_FRAME_ID = "4392120";
    vi.resetModules();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    delete process.env.SKYLIGHT_TOKEN;
    delete process.env.SKYLIGHT_FRAME_ID;
  });

  function stubCreate(): { body: () => Record<string, unknown>; url: () => string } {
    const captured: { body: Record<string, unknown>; url: string } = { body: {}, url: "" };
    const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      captured.url =
        typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      captured.body = JSON.parse((init?.body as string) ?? "{}");
      return jsonResponse(200, {
        data: [{ id: "999", type: "chore", attributes: { summary: "x", start: "2026-06-25" } }],
      });
    });
    vi.stubGlobal("fetch", fetchMock);
    return { body: () => captured.body, url: () => captured.url };
  }

  it("POSTs to create_multiple with a flat body and category_ids array", async () => {
    const cap = stubCreate();
    const { createChore } = await import("../src/api/endpoints/chores.js");
    await createChore({ summary: "Dishes", start: "2026-06-25", categoryIds: ["a", "b"] });

    expect(cap.url()).toContain("/api/frames/4392120/chores/create_multiple");
    expect(cap.body().category_ids).toEqual(["a", "b"]);
    // legacy singular field only set for a single assignee
    expect("category_id" in cap.body()).toBe(false);
    expect(cap.body().routine).toBe(false);
  });

  it("keeps the legacy category_id for a single assignee", async () => {
    const cap = stubCreate();
    const { createChore } = await import("../src/api/endpoints/chores.js");
    await createChore({ summary: "Dishes", start: "2026-06-25", categoryIds: ["solo"] });

    expect(cap.body().category_ids).toEqual(["solo"]);
    expect(cap.body().category_id).toBe("solo");
  });

  it("sets up_for_grabs and omits any category when upForGrabs is true", async () => {
    const cap = stubCreate();
    const { createChore } = await import("../src/api/endpoints/chores.js");
    await createChore({ summary: "Trash", start: "2026-06-25", upForGrabs: true });

    expect(cap.body().up_for_grabs).toBe(true);
    expect("category_ids" in cap.body()).toBe(false);
    expect("category_id" in cap.body()).toBe(false);
  });

  it("sets track_habit only when routine is also true", async () => {
    const cap = stubCreate();
    const { createChore } = await import("../src/api/endpoints/chores.js");

    await createChore({ summary: "Brush teeth", start: "2026-06-25", routine: true, trackHabit: true });
    expect(cap.body().routine).toBe(true);
    expect(cap.body().track_habit).toBe(true);

    // trackHabit without routine must NOT leak the flag
    const cap2 = stubCreate();
    await createChore({ summary: "Brush teeth", start: "2026-06-25", routine: false, trackHabit: true });
    expect(cap2.body().routine).toBe(false);
    expect("track_habit" in cap2.body()).toBe(false);
  });
});
