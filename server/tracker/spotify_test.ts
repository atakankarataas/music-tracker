import assert from "node:assert/strict";
import { createSpotify, RateLimited } from "./spotify.ts";

type Reply = [status: number, body?: unknown, headers?: HeadersInit];
function setup(replies: Reply[]) {
  const calls: string[] = [], rotated: string[] = [];
  const get = createSpotify({
    id: "id",
    secret: "secret",
    refresh: "old",
    onRotate: (value) => {
      rotated.push(value);
      return Promise.resolve();
    },
  }, (input) => {
    const url = String(input);
    calls.push(url);
    if (url.includes("accounts.spotify.com")) {
      return Promise.resolve(Response.json({
        access_token: "token" + calls.length,
        expires_in: 3600,
        refresh_token: "new",
      }));
    }
    const [status, body, headers] = replies.shift()!;
    return Promise.resolve(
      new Response(status === 204 ? null : JSON.stringify(body ?? {}), {
        status,
        headers,
      }),
    );
  });
  return { get, calls, rotated };
}

Deno.test("the token is reused and a new refresh token is saved once", async () => {
  const { get, calls, rotated } = setup([[200, { a: 1 }], [204]]);
  assert.deepEqual(await get("https://api.test/1"), { a: 1 });
  assert.equal(await get("https://api.test/2"), null);
  assert.equal(calls.filter((c) => c.includes("accounts")).length, 1);
  assert.deepEqual(rotated, ["new"]);
});
Deno.test("an expired token is renewed once, then reported", async () => {
  const again = setup([[401], [200, { ok: true }]]);
  assert.deepEqual(await again.get("https://api.test/1"), { ok: true });
  const refused = setup([[401], [401]]);
  await assert.rejects(
    refused.get("https://api.test/1"),
    /^Error: SpotifyHttp401$/,
  );
});
Deno.test("rate limits carry the time to wait", async () => {
  const { get } = setup([[429, {}, { "retry-after": "7" }]]);
  await assert.rejects(
    get("https://api.test/1"),
    (e) => e instanceof RateLimited && e.seconds === 7,
  );
});
