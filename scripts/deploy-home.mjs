#!/usr/bin/env node
/**
 * Builds the Wandelgang image on this machine and deploys it to a server reached over SSH that holds no source
 * (docs/HOSTING.md, "A server at home behind a VPS"):
 *
 *   node scripts/deploy-home.mjs <ssh-host> [--no-start]
 *
 * 1. Refuses a working tree with uncommitted changes, so every image names the commit it was built from.
 * 2. Builds `localhost/wandelgang:<VERSION>-<commit>` with podman or docker from a `git archive` of that commit, never
 *    from the working tree, so no ignored local file can reach the image (shared rule S46). The previous tag is the
 *    rollback.
 * 3. Streams the image to the server (`save | ssh <host> docker load`).
 * 4. Installs deploy/home/compose.yml as /opt/wandelgang/compose.yml and points WANDELGANG_IMAGE in its .env at the
 *    new image. The .env (IMPRINT_*, EDGE_NETWORK, optional secrets) must exist there already; it is never printed.
 * 5. Unless --no-start: `docker compose up -d` and waits until the container reports healthy.
 */
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const REMOTE_DIR = '/opt/wandelgang';
const HEALTH_TIMEOUT_MS = 120_000;
const root = path.resolve(import.meta.dirname, '..');

const args = process.argv.slice(2);
const host = args.find((arg) => !arg.startsWith('--'));
const noStart = args.includes('--no-start');
if (!host) {
  console.error('Usage: node scripts/deploy-home.mjs <ssh-host> [--no-start]');
  process.exit(64);
}

function run(command, commandArgs, options = {}) {
  return execFileSync(command, commandArgs, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], ...options }).trim();
}

function ssh(remoteCommand, input) {
  return execFileSync('ssh', ['-o', 'BatchMode=yes', host, remoteCommand], {
    encoding: 'utf8',
    input,
    stdio: ['pipe', 'pipe', 'inherit'],
  }).trim();
}

function containerTool() {
  for (const tool of ['podman', 'docker']) {
    try {
      run(tool, ['--version']);
      return tool;
    } catch {
      // Not installed; try the next one.
    }
  }
  throw new Error('Neither podman nor docker is installed on this machine.');
}

if (run('git', ['status', '--porcelain']).length > 0) {
  console.error('Uncommitted changes: commit first, so the image names the commit it was built from.');
  process.exit(1);
}

const version = fs.readFileSync(path.join(root, 'VERSION'), 'utf8').trim();
const fullCommit = run('git', ['rev-parse', 'HEAD']);
const commit = run('git', ['rev-parse', '--short', fullCommit]);
const image = `localhost/wandelgang:${version}-${commit}`;
const tool = containerTool();

console.log(`Building ${image} with ${tool} from commit ${commit} ...`);
const context = fs.mkdtempSync(path.join(os.tmpdir(), 'wandelgang-build-'));
try {
  execFileSync('sh', ['-c', 'git archive --format=tar "$1" | tar -x -C "$2"', 'sh', fullCommit, context], { cwd: root, stdio: 'inherit' });
  const buildArgs = ['build', '-t', image, context];
  // podman writes OCI images by default, which drop the Dockerfile's HEALTHCHECK; the docker format keeps it
  if (tool === 'podman') buildArgs.splice(1, 0, '--format', 'docker');
  execFileSync(tool, buildArgs, { stdio: 'inherit' });
} finally {
  fs.rmSync(context, { recursive: true, force: true });
}

console.log(`Sending ${image} to ${host} ...`);
await new Promise((resolve, reject) => {
  const saveArgs = tool === 'podman' ? ['save', '--format', 'docker-archive', image] : ['save', image];
  const save = spawn(tool, saveArgs, { stdio: ['ignore', 'pipe', 'inherit'] });
  const load = spawn('ssh', ['-o', 'BatchMode=yes', host, 'docker load'], { stdio: ['pipe', 'inherit', 'inherit'] });
  save.stdout.pipe(load.stdin);
  save.on('error', reject);
  load.on('error', reject);
  load.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`docker load on ${host} exited with ${code}`))));
});

ssh(`test -f ${REMOTE_DIR}/.env || { echo "${REMOTE_DIR}/.env is missing (see .env.example)" >&2; exit 1; }`);
ssh(`cat > ${REMOTE_DIR}/compose.yml`, fs.readFileSync(path.join(root, 'deploy/home/compose.yml'), 'utf8'));
// Rewrites only the WANDELGANG_IMAGE line; the rest of the .env (imprint, secrets) is left alone and never shown
ssh(
  `cd ${REMOTE_DIR} && { grep -v '^WANDELGANG_IMAGE=' .env; echo 'WANDELGANG_IMAGE=${image}'; } > .env.next && ` +
    `chmod 600 .env.next && mv .env.next .env`
);
console.log(`${REMOTE_DIR} on ${host} now points at ${image}.`);

if (noStart) {
  console.log(`Not started (--no-start). Start with: ssh ${host} 'cd ${REMOTE_DIR} && docker compose up -d'`);
  process.exit(0);
}

ssh(`cd ${REMOTE_DIR} && docker compose up -d --remove-orphans`);
const deadline = Date.now() + HEALTH_TIMEOUT_MS;
let health = '';
while (Date.now() < deadline) {
  health = ssh(`docker inspect --format '{{.State.Health.Status}}' wandelgang-wandelgang-1 2>/dev/null || true`);
  if (health === 'healthy') break;
  await new Promise((resolve) => setTimeout(resolve, 2000));
}
if (health !== 'healthy') {
  console.error(
    `The container did not become healthy (last state: ${health || 'unknown'}). Logs: ssh ${host} 'docker logs wandelgang-wandelgang-1'`
  );
  process.exit(1);
}
console.log(`${image} runs healthy on ${host}.`);
