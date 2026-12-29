/** Read-only Spotify calls with one cached access token. Errors carry only our
 * own labels, so a token or response body can never reach a log. */
export type Credentials = {
  id: string;
  secret: string;
  refresh: string;
  /** Called when Spotify hands out a new refresh token. */
  onRotate: (refresh: string) => Promise<void>;
};

export class RateLimited extends Error {
  constructor(readonly seconds: number) {
    super("SpotifyRateLimit");
  }
}

export function createSpotify(
  credentials: Credentials,
  request: typeof fetch = fetch,
): (url: string) => Promise<unknown> {
  let cached: { value: string; expires: number } | undefined;

  async function token(): Promise<string> {
    if (cached && cached.expires > Date.now() + 60_000) return cached.value;
    const result = await request("https://accounts.spotify.com/api/token", {
      method: "POST",
      headers: {
        Authorization: "Basic " +
          btoa(credentials.id + ":" + credentials.secret),
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        grant_type: "refresh_token",
        refresh_token: credentials.refresh,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!result.ok) {
      await result.body?.cancel();
      throw new Error("SpotifyToken" + result.status);
    }
    const value = await result.json();
    if (
      typeof value.access_token !== "string" ||
      !Number.isFinite(value.expires_in)
    ) throw new Error("SpotifyTokenResponse");
    if (
      typeof value.refresh_token === "string" &&
      value.refresh_token !== credentials.refresh
    ) {
      credentials.refresh = value.refresh_token;
      await credentials.onRotate(value.refresh_token);
    }
    cached = {
      value: value.access_token,
      expires: Date.now() + value.expires_in * 1000,
    };
    return cached.value;
  }

  return async function get(url) {
    for (let attempt = 0;; attempt++) {
      const response = await request(url, {
        headers: { Authorization: "Bearer " + await token() },
        signal: AbortSignal.timeout(10_000),
      });
      if (response.status === 204) return null;
      if (response.ok) return await response.json();
      await response.body?.cancel();
      if (response.status === 401 && attempt === 0) {
        cached = undefined;
        continue;
      }
      if (response.status === 429) {
        const seconds = Number(response.headers.get("retry-after"));
        throw new RateLimited(
          Number.isFinite(seconds) && seconds > 0 ? seconds : 30,
        );
      }
      throw new Error("SpotifyHttp" + response.status);
    }
  };
}
