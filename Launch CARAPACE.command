#!/usr/bin/env bash
set -e
cd "$(dirname "$0")"

PORT="${PORT:-4321}"
URL="http://127.0.0.1:${PORT}"

echo "✦ Starting CARAPACE Engine & Live Nest Server at ${URL} ..."
node --disable-warning=ExperimentalWarning server/index.mjs &
SERVER_PID=$!

trap "kill $SERVER_PID 2>/dev/null || true" EXIT

for i in $(seq 1 30); do
  if curl -sf "${URL}/api/health" >/dev/null 2>&1; then
    break
  fi
  sleep 0.2
done

open "${URL}"
echo "✦ CARAPACE is alive! Close this window when you're done playing."
wait "$SERVER_PID"
