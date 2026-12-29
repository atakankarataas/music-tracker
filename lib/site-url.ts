/** An address on this site. Behind the own server's proxy the app only sees its
 * internal address, so the public one comes from SITE_URL when it is set. */
export function siteUrl(path: string, request: { url: string }) {
  return new URL(path, process.env.SITE_URL ?? request.url);
}
