#!/bin/sh
# Runs when the nginx container starts (official nginx image runs /docker-entrypoint.d/*.sh).
# Injects Supabase configuration from container environment variables into index.html.
#   SUPABASE_URL                 e.g. https://<project-ref>.supabase.co
#   SUPABASE_PUBLISHABLE_KEY     publishable key only (never service_role or sb_secret_)
# Idempotent: restarting the container replaces the previous injection instead of stacking it.
set -eu

HTML=/usr/share/nginx/html/index.html
URL="${SUPABASE_URL:-}"
KEY="${SUPABASE_PUBLISHABLE_KEY:-}"

# Strip any earlier injection (container restarts reuse the filesystem).
sed -i 's#<script>window.__APP_CONFIG__=[^<]*</script>##' "$HTML"

case "$KEY" in
  *service_role*|*sb_secret_*)
    echo "FATAL: SUPABASE_PUBLISHABLE_KEY looks privileged. Use the publishable key only." >&2
    exit 1 ;;
esac

if [ -z "$URL" ] || [ -z "$KEY" ]; then
  echo "WARNING: SUPABASE_URL or SUPABASE_PUBLISHABLE_KEY is not set. The app will show the setup screen." >&2
  exit 0
fi

# Accept only values that cannot break out of the inline script or the sed expression.
printf '%s' "$URL" | grep -Eq '^https://[a-z0-9-]+\.supabase\.co$' || {
  echo "FATAL: SUPABASE_URL must look like https://<project-ref>.supabase.co" >&2; exit 1; }
printf '%s' "$KEY" | grep -Eq '^[A-Za-z0-9_.-]+$' || {
  echo "FATAL: SUPABASE_PUBLISHABLE_KEY contains unexpected characters." >&2; exit 1; }

sed -i "s#<head>#<head><script>window.__APP_CONFIG__={\"supabaseUrl\":\"${URL}\",\"supabasePublishableKey\":\"${KEY}\"};</script>#" "$HTML"
echo "Runtime configuration injected for Supabase project host ${URL#https://}."
