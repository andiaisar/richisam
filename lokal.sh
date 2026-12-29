#!/usr/bin/env bash
# Jalankan dari Linux dengan "bash lokal.sh". Ctrl+C menghentikan ketiga layanan.
set -euo pipefail
cd "$(dirname "$0")"
umask 077

for cmd in node initdb pg_ctl psql; do
  command -v "$cmd" >/dev/null || { echo "Perintah $cmd belum terpasang." >&2; exit 1; }
done

# Klaster pribadi tanpa port TCP. Hanya pengguna Linux ini yang dapat masuk.
export PGDATA="${XDG_DATA_HOME:-$HOME/.local/share}/richisam/pgdata"
export PGHOST="$PGDATA" PGPORT=5432 PGUSER="$(id -un)" PGDATABASE=postgres
unset PGSERVICE PGHOSTADDR
if [[ ! -f "$PGDATA/PG_VERSION" ]]; then
  initdb -D "$PGDATA" --auth-local=peer --auth-host=reject --encoding=UTF8 --locale=C >/dev/null
fi

cleanup() {
  if [[ -n ${web_pid:-} ]]; then kill "$web_pid" 2>/dev/null || true; fi
  if [[ -n ${api_pid:-} ]]; then kill "$api_pid" 2>/dev/null || true; fi
  pg_ctl -D "$PGDATA" -m fast -w stop
}
if pg_ctl -D "$PGDATA" status >/dev/null; then
  echo "PostgreSQL Richisam sudah aktif. Periksa terminal lokal sebelumnya." >&2
  exit 1
fi
pg_ctl -D "$PGDATA" -l "$PGDATA/server.log" -o "-h '' -k . -p $PGPORT" -w start
trap cleanup EXIT
trap 'exit 130' INT TERM

# Lewati bagian DROP pada skema. Isi contoh hanya pada database kosong.
if [[ "$(psql -XAt -c "SELECT count(*) FROM pg_tables WHERE schemaname = 'public'")" == 0 ]]; then
  sed -n '/^CREATE TYPE outlet_tipe_enum/,$p' backend-richisam/db/supabase_complete_schema.sql |
    psql -Xq -v ON_ERROR_STOP=1 --single-transaction -f -
fi
psql -Xq -v ON_ERROR_STOP=1 -c 'SELECT id FROM users LIMIT 0' >/dev/null

# DATABASE_URL kosong mencegah dotenv memilih koneksi cloud dari .env.
(
  cd backend-richisam
  export DATABASE_URL='' DB_SSL=false DB_HOST="$PGHOST" DB_PORT="$PGPORT"
  export DB_USER="$PGUSER" DB_NAME="$PGDATABASE" DB_PASSWORD=''
  export NODE_ENV=development VERCEL='' PORT=5001 LOCAL_ONLY=1
  export FRONTEND_URL=http://127.0.0.1:5174
  JWT_SECRET="$(node -p "require('node:crypto').randomBytes(32).toString('hex')")"
  export JWT_SECRET
  exec node server.js
) &
api_pid=$!
(
  cd frontend-richisam
  export VITE_API_URL=http://127.0.0.1:5001/api
  exec node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 5174 --strictPort
) &
web_pid=$!
wait -n "$api_pid" "$web_pid"
