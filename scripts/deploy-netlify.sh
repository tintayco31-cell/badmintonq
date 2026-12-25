#!/bin/sh
set -eu

if [ "${CONTEXT:-}" != "production" ]; then
  echo "Not a production deploy; skipping Supabase migrations."
  sh scripts/build-netlify.sh
  exit 0
fi

: "${SUPABASE_ACCESS_TOKEN:?Set SUPABASE_ACCESS_TOKEN in Netlify production environment variables}"
: "${SUPABASE_DB_PASSWORD:?Set SUPABASE_DB_PASSWORD in Netlify production environment variables}"
: "${SUPABASE_PROJECT_REF:?Set SUPABASE_PROJECT_REF in Netlify production environment variables}"

npx --yes supabase@3.8.0 db push --project-ref "$SUPABASE_PROJECT_REF" --dry-run --yes
npx --yes supabase@3.8.0 db push --project-ref "$SUPABASE_PROJECT_REF" --yes
sh scripts/build-netlify.sh
