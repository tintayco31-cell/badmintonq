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

npx --yes supabase@3.8.0 db push --project-ref "$SUPABASE_PROJECT_REF" --dry-run --yes
npx --yes supabase@3.8.0 db push --project-ref "$SUPABASE_PROJECT_REF" --yes
sh scripts/build-netlify.sh
