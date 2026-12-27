#!/bin/bash
# The one thing the backup key may do on the server at home (docs/HOSTING.md, "Backup"). Installed as
# /usr/local/bin/wandelgang-backup-export (root, 0755); in ~/.ssh/authorized_keys of the user that runs the service:
#
#   restrict,from="<tailnet address of the backup machine>",command="/usr/local/bin/wandelgang-backup-export" ssh-ed25519 ...
#
# Writes one tar to stdout and nothing else: wandelgang.db, a consistent copy of the server's database (SQLite's
# VACUUM INTO reads one snapshot while the server keeps writing), as a single file and checked with integrity_check
# before it leaves. Copy and check run inside the running container, as its user, with its SQLite and in its /tmp
# (tmpfs); the host takes the copy over, verifies its SHA-256 and SQLite header and builds the tar. The .env stays out:
# its secrets are kept in the password manager, never next to the backups. Whatever command the key sends is ignored.
#
# Exit codes: 0 done; 1 failed, with one line on stderr and no tar; 75 another run is still active.
set -euo pipefail
umask 077

fail() {
  echo "wandelgang-backup-export: $*" >&2
  exit 1
}

# The script locks itself, so a second run stops at once instead of doubling the work
exec 9<"$0"
flock -n 9 || {
  echo "wandelgang-backup-export: a backup is already running" >&2
  exit 75
}

cid=$(docker ps -q --filter label=com.docker.compose.project=wandelgang --filter label=com.docker.compose.service=wandelgang)
[ -n "$cid" ] || fail "the wandelgang container is not running"
[ "$(wc -l <<<"$cid")" -eq 1 ] || fail "more than one wandelgang container is running"

work=$(mktemp -d "${TMPDIR:-/var/tmp}/wandelgang-backup.XXXXXX")
copy="/tmp/backup-${work##*.}.db"
cleanup() {
  docker exec "$cid" node -e 'require("node:fs").rmSync(process.argv[1], { force: true })' "$copy" >/dev/null 2>&1 || true
  rm -rf "$work"
}
trap cleanup EXIT
trap 'exit 129' HUP
trap 'exit 130' INT
trap 'exit 143' TERM

# Inside the container: copy, single-file journal, integrity check; prints the copy's SHA-256 or exits 1 with the reason.
# The ${...} are JavaScript's, not the shell's.
# shellcheck disable=SC2016
MAKE_COPY='
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const [source, copy] = process.argv.slice(1);
try {
  if (!fs.existsSync(source)) throw new Error(`no database at ${source}`);
  const size = (file) => (fs.existsSync(file) ? fs.statSync(file).size : 0);
  const { bavail, bsize } = fs.statfsSync(path.dirname(copy));
  if (bavail * bsize < size(source) + size(`${source}-wal`) + 1048576) throw new Error(`not enough space in ${path.dirname(copy)}`);
  const Database = require("better-sqlite3");
  const db = new Database(source, { readonly: true, fileMustExist: true });
  try {
    db.prepare("VACUUM INTO ?").run(copy);
  } finally {
    db.close();
  }
  const out = new Database(copy, { fileMustExist: true });
  let check;
  try {
    out.pragma("journal_mode = DELETE");
    check = out.pragma("integrity_check", { simple: true });
  } finally {
    out.close();
  }
  if (check !== "ok") throw new Error(`integrity_check: ${check}`);
  process.stdout.write(crypto.createHash("sha256").update(fs.readFileSync(copy)).digest("hex") + "\n");
} catch (error) {
  process.stderr.write(String(error.message) + "\n");
  process.exit(1);
}
'
STREAM_COPY='require("node:fs").createReadStream(process.argv[1]).pipe(process.stdout)'

hash=$(docker exec -w /app "$cid" node -e "$MAKE_COPY" /app/data/wandelgang.db "$copy" 2>"$work/error") ||
  fail "the copy failed: $(tr '\n' ' ' <"$work/error")"
docker exec -w /app "$cid" node -e "$STREAM_COPY" "$copy" >"$work/wandelgang.db" 2>"$work/error" ||
  fail "taking the copy out failed: $(tr '\n' ' ' <"$work/error")"
[ "$(sha256sum <"$work/wandelgang.db" | cut -d ' ' -f 1)" = "$hash" ] || fail "the copy changed on its way out of the container"
[ "$(head -c 15 "$work/wandelgang.db")" = "SQLite format 3" ] || fail "the copy is no SQLite database"

tar -C "$work" -cf - wandelgang.db
