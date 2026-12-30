import "server-only";

/** Read-only catalogue access with the app's own key; no listener is signed in. */
export type CatalogTrack = { id: string; name: string; is_playable?: boolean; artists: { id: string; name: string }[]; album?: { images?: { url: string }[] } };
let token: { value: string; until: number } | undefined;
let tokenRequest: Promise<string> | undefined;
let rateLimitedUntil = 0;
async function accessToken() {
  if (token && token.until > Date.now()) return token.value;
  if (tokenRequest) return tokenRequest;
  tokenRequest = (async () => {
    const id = process.env.SPOTIPY_CLIENT_ID, secret = process.env.SPOTIPY_CLIENT_SECRET;
    if (!id || !secret) throw new Error("Catalogue connection unavailable");
    const response = await fetch("https://accounts.spotify.com/api/token", {
      method: "POST", headers: { Authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString("base64")}`, "Content-Type": "application/x-www-form-urlencoded" },
      body: "grant_type=client_credentials", signal: AbortSignal.timeout(5000), cache: "no-store",
    });
    if (!response.ok) throw new Error(`Catalogue authorization ${response.status}`);
    const data = await response.json();
    token = { value: data.access_token, until: Date.now() + (data.expires_in - 60) * 1000 };
    return token.value;
  })();
  try { return await tokenRequest; } finally { tokenRequest = undefined; }
}
export async function catalog(path: string) {
  if (Date.now() < rateLimitedUntil) throw new Error("Catalogue rate limited");
  const response = await fetch(`https://api.spotify.com/v1/${path}`, {
    headers: { Authorization: `Bearer ${await accessToken()}` }, signal: AbortSignal.timeout(5000), cache: "no-store",
  });
  if (response.status === 429) rateLimitedUntil = Date.now() + Math.max(60, Number(response.headers.get("retry-after")) || 60) * 1000;
  if (!response.ok) throw new Error(`Catalogue request ${response.status}`);
  return response.json();
}
