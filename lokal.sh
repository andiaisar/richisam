#!/usr/bin/env bash
# Jalankan dari Linux dengan "bash lokal.sh". Ctrl+C menghentikan layanan yang dimulai skrip ini.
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
mode_file="${PGDATA%/*}/mode-lokal"
mode=asli
if [[ -f "$mode_file" ]]; then mode=$(<"$mode_file"); fi
case "${1:-}" in
  --simulasi) mode=simulasi ;;
  --asli) mode=asli ;;
  '') ;;
  *) echo "Gunakan bash lokal.sh [--asli|--simulasi]" >&2; exit 1 ;;
esac
case "$mode" in
  simulasi) export PGDATABASE=richisam_simulasi ;;
  asli) ;;
  *) echo "Mode lokal tidak dikenal. Pilih --asli atau --simulasi." >&2; exit 1 ;;
esac
if [[ "$mode" == simulasi && ! -f "$PGDATA/PG_VERSION" ]]; then
  echo "Database simulasi belum tersedia di laptop ini." >&2
  exit 1
fi
if [[ ! -f "$PGDATA/PG_VERSION" ]]; then
  initdb -D "$PGDATA" --auth-local=peer --auth-host=reject --encoding=UTF8 --locale=C >/dev/null
fi

web_url=http://127.0.0.1:5174
api_url=http://127.0.0.1:5001
pg_started=false

app_running() {
  node - "$api_url/health" "$web_url" <<'NODE'
const [api, web] = process.argv.slice(2);
async function check() {
  const options = { signal: AbortSignal.timeout(2500), redirect: 'error' };
  const [backend, frontend] = await Promise.all([fetch(api, options), fetch(web, options)]);
  if (!backend.ok || !frontend.ok) return false;
  const health = await backend.json();
  return health.status === 'ok' && health.message?.includes('Richisam') &&
    (await frontend.text()).includes('RichiStock');
}
check().then(ok => process.exit(ok ? 0 : 1)).catch(() => process.exit(1));
NODE
}

cleanup() {
  if [[ -n ${web_pid:-} ]]; then kill "$web_pid" 2>/dev/null || true; fi
  if [[ -n ${api_pid:-} ]]; then kill "$api_pid" 2>/dev/null || true; fi
  if [[ "$pg_started" == true ]]; then
    pg_ctl -D "$PGDATA" -m fast -w stop
  fi
}
if pg_ctl -D "$PGDATA" status >/dev/null; then
  if app_running; then
    active=asli
    if [[ -f "$mode_file" ]]; then active=$(<"$mode_file"); fi
    if [[ "$active" != "$mode" ]]; then
      echo "Mode $active sedang berjalan. Tekan Ctrl+C di terminal sebelumnya, lalu jalankan bash lokal.sh --$mode."
      exit 1
    fi
    echo "Richisam sudah berjalan (mode $mode). Buka $web_url"
    exit 0
  fi
  echo "Menggunakan PostgreSQL Richisam yang sudah aktif."
else
  pg_ctl -D "$PGDATA" -l "$PGDATA/server.log" -o "-h '' -k . -p $PGPORT" -w start
  pg_started=true
fi
trap cleanup EXIT
trap 'exit 130' INT TERM

# Lewati bagian DROP pada skema. Isi contoh hanya pada database kosong.
if [[ "$mode" == asli && "$(psql -XAt -c "SELECT count(*) FROM pg_tables WHERE schemaname = 'public'")" == 0 ]]; then
  sed -n '/^CREATE TYPE outlet_tipe_enum/,$p' backend-richisam/db/supabase_complete_schema.sql |
    psql -Xq -v ON_ERROR_STOP=1 --single-transaction -f -
fi
psql -Xq -v ON_ERROR_STOP=1 -c 'SELECT id FROM users LIMIT 0' >/dev/null
printf '%s\n' "$mode" > "$mode_file"
echo "Richisam lokal menggunakan mode $mode ($PGDATABASE)."

# DATABASE_URL kosong mencegah dotenv memilih koneksi cloud dari .env.
(
  cd backend-richisam
  export DATABASE_URL='' DB_SSL=false DB_HOST="$PGHOST" DB_PORT="$PGPORT"
  export DB_USER="$PGUSER" DB_NAME="$PGDATABASE" DB_PASSWORD=''
  export NODE_ENV=development VERCEL='' PORT=5001 LOCAL_ONLY=1
  export FRONTEND_URL="$web_url"
  JWT_SECRET="$(node -p "require('node:crypto').randomBytes(32).toString('hex')")"
  export JWT_SECRET
  exec node server.js
) &
api_pid=$!
(
  cd frontend-richisam
  export VITE_API_URL="$api_url/api"
  export VITE_MODE_LOKAL="$mode"
  exec node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 5174 --strictPort
) &
web_pid=$!
wait -n "$api_pid" "$web_pid"
