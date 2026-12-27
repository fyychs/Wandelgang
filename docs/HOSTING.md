# Hosting on a 2–5 EUR/month VPS

Wandelgang runs as a single Node.js container with embedded SQLite and zero external databases. Typical runtime memory usage is 60–120 MB RAM, fitting comfortably on entry-level VPS plans (for example Hetzner CX22 / CAX11 or Netcup VPS Nano).

## Quick start with Docker Compose

1. Copy `.env.example` to `.env` and adjust values if needed; the compose file hands the whole file to the server, which takes Docker Compose 2.24 or later (`PORT`, `TRUST_PROXY=1` behind a reverse proxy, optional `PUBLIC_URL=https://wandelgang.example.org` to pin the canonical origin in Open Graph cards, `robots.txt`, and `sitemap.xml` instead of deriving it from `Host` / `X-Forwarded-Proto`; `ROOMFINDER_ENABLED=false` switches the room search off, with its API, its page and every entry to it).
2. Fill in the imprint (ADR 0007): `IMPRINT_NAME`, `IMPRINT_STREET`, `IMPRINT_CITY` and `IMPRINT_EMAIL`, plus `IMPRINT_CARE_OF` if your address is a "c/o" address and the four `IMPRINT_CONTACT_*` addresses if you run a contact form of a service that accepts and forwards legal mail. The container runs with `NODE_ENV=production` and refuses to start without them. The server shows them at `/imprint.html`, which Settings and the privacy policy link. Keep these values in `.env` on the server only; they never belong in the repository.
3. _(Optional)_ Enable cached DE→EN LLM translations by setting `LLM_API_KEY` in `.env` (defaults to GWDG SAIA at `https://chat-ai.academiccloud.de/v1` with `LLM_MODEL=meta-llama-3.1-8b-instruct`; works with any OpenAI-compatible `/v1/chat/completions` endpoint). Because every translation is stored in SQLite `translation_cache` by SHA-256 hash, recurring Mensa dishes, library notices, sports courses, and news are never sent to the LLM twice. `MACHINE_TRANSLATION=off` switches translation off without removing the key (S54): the server then sends nothing to the model, and its answers drop every English text the model wrote, so English pages show the German originals; the glossary's category names and the catalog's own English notes stay. The cache is kept, so switching back on costs no quota.
4. Start the container:
   ```bash
   docker compose up -d --build
   ```
5. Put a lightweight TLS reverse proxy (such as Caddy or Nginx) in front of `127.0.0.1:3000`:
   ```caddyfile
   wandelgang.example.org {
     reverse_proxy 127.0.0.1:3000
   }
   ```

## A server at home behind a VPS

The public instance runs on a small server at home that the internet reaches only through a VPS. The VPS reads the requested name (TLS SNI) and passes the connection on still encrypted, with the client's address in the PROXY protocol; a Caddy at home holds the certificate and serves several apps. Wandelgang joins that setup without opening anything of its own:

- `deploy/home/compose.yml` (installed as `/opt/wandelgang/compose.yml`) runs the container hardened as in the quick start, without a host port. Caddy reaches it as `wandelgang:3000` over its internal network, named in `EDGE_NETWORK`; the feeds go out through the project's own default network.
- `/opt/wandelgang/.env` (0600) holds `EDGE_NETWORK`, the imprint (`IMPRINT_*`) and the optional `LLM_API_KEY` and `SYNC_ADMIN_TOKEN`. `TRUST_PROXY=1` is set in the compose file: Caddy is the one proxy that adds a forwarded address.
- `deploy/home/wandelgang.caddy.template` is the site block for that Caddy, with a placeholder name. It allows GET and HEAD, and POST only on the admin refresh. It shares the proxy's connections to the app out by client address through the proxy's `bounded` snippet: the container has eight names on the edge network (`deploy/home/compose.yml`), and every client address gets one of them, with at most 25 connections each. A proxy without that snippet does the same with `lb_policy ip_hash` and `transport http { max_conns_per_host 25 }` in the `reverse_proxy` block.
- `node scripts/deploy-home.mjs <ssh-host>` builds the image here with podman or docker from a `git archive` of the current commit, never from the working tree (it refuses uncommitted changes, and the tag `<version>-<commit>` names the commit; the previous tag is the rollback), streams it to the server with `docker load`, installs the compose file, points `WANDELGANG_IMAGE` in the `.env` at it and waits until the container is healthy. Then it removes the older `localhost/wandelgang` images on the server and on the machine that built them, and keeps three versions in each place, the running one included; an older one goes only when the commit in its tag is on the remote, so it can be built again, and no other image is touched. `--no-start` stops before `docker compose up` and removes nothing.

### Backup

The database holds public feeds, the Roomfinder seed and the translation cache. All but the cache refill themselves after a loss; the cache costs quota of the translation service to rebuild. So another machine pulls a copy of the database every night over the tailnet, with a key that may do only that: `deploy/home/wandelgang-backup-export.sh` as `/usr/local/bin/wandelgang-backup-export` (root, 0755), and in `~/.ssh/authorized_keys` of the user that runs the service

```
restrict,from="<tailnet address of the backup machine>",command="/usr/local/bin/wandelgang-backup-export" ssh-ed25519 AAAA... backup
```

- **What it writes:** one tar on stdout and nothing else, holding `wandelgang.db`: a consistent copy taken while the server keeps writing (SQLite's `VACUUM INTO` from a read-only connection), as a single file without a `-wal`, checked with `integrity_check` before it leaves.
- **Where the copy is made:** inside the running container, as its user and with its SQLite, in its `/tmp` (a 64 MB tmpfs, so the database and its WAL may grow to about 60 MB before `compose.yml` needs a larger one). The host takes the copy over, compares its SHA-256 and SQLite header and builds the tar. Both sides remove their temporary files, also after a failure.
- **What it refuses:** whatever command the key sends is ignored, and only one run goes at a time. Exit codes: 0 done, 1 failed (one line on stderr, no tar), 75 another run is still active.
- **What stays out:** the `.env`. Its secrets and the imprint are kept in the password manager, never next to the backups.
- **On the backup machine:** store the stream as it comes, for example `ssh -T <host> | borg import-tar ::wandelgang-{now} -`, and warn when the newest copy grows old rather than on one missed night; a server at home that is switched off loses nothing in the meantime.

Putting a copy back (in the service folder, with the running image named in its `.env`). The copy is written beside the
database and checked first; only a sound copy replaces it, and the database it replaces stays as `wandelgang.db.before-restore`
(with its `-wal`, if there was one) until you remove it. A wrong name in the tar or a damaged file changes nothing and ends
with an error:

```sh
docker compose stop
tar -xOf <backup>.tar wandelgang.db | docker run --rm -i --user 1001:1001 --network none \
  -v wandelgang_wandelgang-data:/app/data --entrypoint node "$(sed -n 's/^WANDELGANG_IMAGE=//p' .env)" -e '
    const fs = require("node:fs");
    const Database = require("better-sqlite3");
    const db = "/app/data/wandelgang.db";
    const next = `${db}.restore`;
    process.stdin.pipe(fs.createWriteStream(next)).on("finish", () => {
      let sound = false;
      try {
        const copy = new Database(next, { readonly: true, fileMustExist: true });
        sound = copy.pragma("integrity_check", { simple: true }) === "ok" &&
          copy.prepare("SELECT 1 FROM sqlite_master WHERE name = ?").get("sync_status") !== undefined;
        copy.close();
      } catch {}
      if (!sound) {
        fs.rmSync(next, { force: true });
        console.error("The copy is no Wandelgang database; nothing was changed.");
        process.exit(1);
      }
      for (const end of ["", "-wal"]) if (fs.existsSync(db + end)) fs.renameSync(db + end, `${db}.before-restore${end}`);
      fs.rmSync(`${db}-shm`, { force: true });
      fs.renameSync(next, db);
      console.log("Restored. The previous database is wandelgang.db.before-restore.");
    });'
docker compose start
```

## Catalog overrides

The image bundles the editable JSON catalog at `/app/data-seed/catalog` (`canteens.json`, `libraries.json`, `links.json`, `benefits.json`, `clubs.json`, `timeline.json`, `roomfinder-aliases.json`). To change catalog content without rebuilding, point `CATALOG_DIR` at a host directory mounted into the container:

1. Create a directory (for example `./catalog` next to `compose.yml`) containing only the files you want to override — every other file keeps coming from the bundled `data-seed/catalog` inside the image.
2. Mount it read-only in `compose.yml` (the container root filesystem is `read_only: true`):
   ```yaml
   volumes:
     - wandelgang_data:/app/data
     - ./catalog:/app/catalog:ro
   ```
3. Set the container-side path in `.env`:
   ```bash
   CATALOG_DIR=/app/catalog
   ```
   `compose.yml` passes the variable through, and the server reads it once at startup (S40). Make sure the host directory is readable by uid `1001` (the `nodejs` container user).

Validate the override directory before a restart, from a repository checkout on the host:

```bash
npm run validate:catalog -- ./catalog
```

An invalid or missing catalog file stops the server at startup with a message naming the file. Alternatively, apply changes without a restart through the admin-only sync endpoint: set `SYNC_ADMIN_TOKEN` in `.env`, then call it from the server or another trusted machine:

```bash
curl -X POST -H "Authorization: Bearer $SYNC_ADMIN_TOKEN" \
  -H "Content-Type: application/json" -d '{}' \
  https://your-host/api/sync/refresh
```

The catalog hot-reloads, and on any error the previous data stays in place. Without `SYNC_ADMIN_TOKEN` the route returns 404; with a missing or wrong bearer token it returns 401. Wrong tokens are limited to four a minute per client address and sixty a minute in total, after which the route returns 429; calls with the right token do not count. The client address is the one `TRUST_PROXY` names, so set it to the number of proxies really in front. `GET /api/health` reports under `catalog` which files are overridden and the loaded entry counts, and under `refreshIntervalMinutes` the server's automatic cadence. The five upstream feeds refresh server-side every `REFRESH_INTERVAL_MINUTES` (360 minutes = 6 hours by default; 0 disables) and once at boot when `FETCH_ON_STARTUP=true`; users cannot trigger a refresh. See `docs/CATALOG.md` for the file shapes.

## Container hardening

- Runs as unprivileged user `nodejs` (uid `1001`).
- `read_only: true` root filesystem; only `/app/data` (SQLite volume) and `/tmp` (64 MB tmpfs) are writable.
- `cap_drop: [ALL]` and `no-new-privileges:true`.
- Bounded memory (`mem_limit: 256m`) and PID limit (`pids_limit: 128`).
- Small socket send buffers (`sysctls: net.ipv4.tcp_wmem`): keep the line when you run the image another way, so that answers waiting for slow clients stay small. The server also limits the answers in flight per client address and in all, and the time an answer may wait.
- A reverse proxy in front, with the container's port bound to `127.0.0.1`: do not let clients talk to the server directly.
- Built-in HTTP healthcheck against `/api/health`.
- No package managers in the runtime image: npm, npx, corepack, yarn and apk are removed, so code that gets in finds fewer tools; only `node` runs.

## Backups and updates

The SQLite database (`/app/data/wandelgang.db`) holds cached upstream campus feeds, the deduplicating `translation_cache`, and the seeded Roomfinder index; user preferences and personal study data stay strictly on each user's device. Backing up `/app/data/wandelgang.db` preserves the accumulated LLM translation cache across rebuilds. Catalog overrides mounted via `CATALOG_DIR` live on the host filesystem, outside the volume, so they survive rebuilds on their own. The server at home has its backup export for this; see "A server at home behind a VPS", "Backup".
