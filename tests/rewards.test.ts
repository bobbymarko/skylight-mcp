import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

function jsonResponse(status: number, body: unknown): Response {
  const headers = new Headers();
  headers.set("content-type", "application/json");
  return new Response(JSON.stringify(body), { status, headers });
}

describe("resetRewardPoints", () => {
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

  it("posts the exact negative offset to zero out a positive balance", async () => {
    const posts: Array<Record<string, unknown>> = [];
    const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      if (method === "GET") {
        // Current balance: 42 points for category 7
        return jsonResponse(200, [
          { category_id: 7, current_point_balance: 42, lifetime_points_earned: 100 },
        ]);
      }
      // POST /reward_points — capture and echo a zeroed balance
      posts.push(JSON.parse((init?.body as string) ?? "{}"));
      return jsonResponse(200, [
        { category_id: 7, current_point_balance: 0, lifetime_points_earned: 100 },
      ]);
    });
    vi.stubGlobal("fetch", fetchMock);

    const { resetRewardPoints } = await import("../src/api/endpoints/rewards.js");
    const result = await resetRewardPoints("7");

    expect(posts).toHaveLength(1);
    expect(posts[0]).toEqual({ category_ids: ["7"], points: -42 });
    expect(result[0].current_point_balance).toBe(0);
    // Lifetime points are untouched by a reset
    expect(result[0].lifetime_points_earned).toBe(100);
  });

  it("makes no POST when the balance is already zero", async () => {
    let postCount = 0;
    const fetchMock = vi.fn(async (_input: string | URL | Request, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      if (method === "GET") {
        return jsonResponse(200, [
          { category_id: 7, current_point_balance: 0, lifetime_points_earned: 100 },
        ]);
      }
      postCount += 1;
      return jsonResponse(200, []);
    });
    vi.stubGlobal("fetch", fetchMock);

    const { resetRewardPoints } = await import("../src/api/endpoints/rewards.js");
    const result = await resetRewardPoints("7");

    expect(postCount).toBe(0);
    expect(result[0].current_point_balance).toBe(0);
  });
});
