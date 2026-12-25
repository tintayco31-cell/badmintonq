#!/bin/sh
set -eu

if [ "${CONTEXT:-}" != "production" ]; then
  echo "Not a production deploy; skipping Supabase migrations."
  sh scripts/build-netlify.sh
  exit 0
fi

: "${SUPABASE_ACCESS_TOKEN:?Set SUPABASE_ACCESS_TOKEN in Netlify production environment variables}"
: "${SUPABASE_DB_PASSWORD:?Set SUPABASE_DB_PASSWORD in Netlify production environment variables}"

# Default to the project the app itself uses, so migrations target the same database.
if [ -z "${SUPABASE_PROJECT_REF:-}" ]; then
  SUPABASE_PROJECT_REF=$(sed -n "s|.*const SUPABASE_URL = 'https://\([a-z0-9]*\)\.supabase\.co.*|\1|p" index.html)
fi
: "${SUPABASE_PROJECT_REF:?Could not read it from SUPABASE_URL in index.html; set SUPABASE_PROJECT_REF in Netlify production environment variables}"

# Netlify builds are IPv4-only, so the CLI must look up the project's connection pooler.
# If that lookup is refused it only reports "IPv6 is not supported", so check access first.
# The token goes through stdin to keep it out of the process list.
status=$(printf 'header = "Authorization: Bearer %s"\n' "$SUPABASE_ACCESS_TOKEN" |
  curl -sS --retry 2 --max-time 30 -o /dev/null -w '%{http_code}' -K - \
    "${SUPABASE_API_URL:-https://api.supabase.com}/v1/projects/$SUPABASE_PROJECT_REF/config/database/pooler") || status=000
case "$status" in
  200) ;;
  401) echo "Supabase rejected SUPABASE_ACCESS_TOKEN (HTTP 401): it is invalid, expired or revoked. Create a new one at https://supabase.com/dashboard/account/tokens" >&2; exit 1 ;;
  403|404) echo "SUPABASE_ACCESS_TOKEN cannot access Supabase project $SUPABASE_PROJECT_REF (HTTP $status). Create the token from an account that belongs to that project." >&2; exit 1 ;;
  *) echo "Could not look up the Supabase connection pooler for $SUPABASE_PROJECT_REF (HTTP $status)." >&2; exit 1 ;;
esac

npx --yes supabase@3.8.0 db push --remote="$SUPABASE_PROJECT_REF" --dry-run --yes
npx --yes supabase@3.8.0 db push --remote="$SUPABASE_PROJECT_REF" --yes
sh scripts/build-netlify.sh
