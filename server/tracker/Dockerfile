FROM denoland/deno:debian-2.9.9
WORKDIR /app
COPY supabase/functions/spotify-sync/core.ts supabase/functions/spotify-sync/
COPY server/tracker/ server/tracker/
RUN deno cache server/tracker/main.ts && mkdir /state && chown deno:deno /state
USER deno
HEALTHCHECK --interval=60s --timeout=5s --start-period=60s --retries=3 \
  CMD ["sh", "-c", "test -n \"$(find /tmp/alive -mmin -4 2>/dev/null)\""]
CMD ["run", "--cached-only", "--allow-env", "--allow-net=db:5432,api.spotify.com,accounts.spotify.com", "--allow-read=/state", "--allow-write=/state,/tmp/alive", "server/tracker/main.ts"]
