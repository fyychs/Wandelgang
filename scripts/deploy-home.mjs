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
 * 6. Then removes the older Wandelgang images on the server and on this machine, where they were built, and keeps three
 *    versions in each place, the running one included (S46). An older one goes only when the commit in its tag is on
 *    the remote, so that it can be built again; an image a container still uses stays. No other image is touched, and
 *    nothing is pruned.
 */
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { olderImages, parseImageList } from './older-images.mjs';

const REMOTE_DIR = '/opt/wandelgang';
const REPOSITORY = 'localhost/wandelgang';
const CONTAINER = 'wandelgang-wandelgang-1';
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

let remoteFetched;
/** Fetches the remote once per deploy, so that the check below sees its branches as they are; false if unreachable. */
function fetchRemote() {
  if (remoteFetched === undefined) {
    try {
      run('git', ['fetch', '--quiet', '--prune', 'origin']);
      remoteFetched = true;
    } catch {
      remoteFetched = false;
    }
  }
  return remoteFetched;
}

/** Whether git can bring the commit back: it is on a branch of the remote, fetched just before. */
function onRemote(commit) {
  try {
    return run('git', ['branch', '-r', '--contains', commit], { stdio: ['ignore', 'pipe', 'ignore'] }).length > 0;
  } catch {
    return false; // a commit unknown here is not known to be on the remote
  }
}

/** The tag of an image reference in this repository, or '' for any other image. */
function tagOf(reference) {
  return reference.startsWith(`${REPOSITORY}:`) ? reference.slice(REPOSITORY.length + 1) : '';
}

/**
 * Removes the images of one place beyond the three kept versions whose commit is on the remote (S46). `shell` runs a
 * command there, `cli` is that place's container tool, and the tags in `running` always stay.
 */
function removeOlderImages(place, cli, shell, running) {
  const older = olderImages(parseImageList(shell(`${cli} image ls ${REPOSITORY} --format '{{.Tag}}\\t{{.CreatedAt}}'`)), running);
  if (older.length === 0) return;
  if (!fetchRemote()) {
    console.log(`The remote could not be reached; ${older.length} older images on ${place} stay until the next deploy.`);
    return;
  }
  const removable = older.filter((old) => onRemote(old.commit));
  for (const old of older.filter((candidate) => !removable.includes(candidate))) {
    console.log(`${REPOSITORY}:${old.tag} stays on ${place}: its commit is not on the remote.`);
  }
  if (removable.length === 0) return;
  // Every tag passed the tag pattern (digits, dots, one hyphen, hex), so the list is safe in the shell
  const tags = removable.map((old) => old.tag).join(' ');
  console.log(`On ${place}:`);
  console.log(
    shell(`for tag in ${tags}; do ${cli} image rm "${REPOSITORY}:$tag" >/dev/null && echo "removed $tag" || echo "$tag stays"; done`)
  );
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
const image = `${REPOSITORY}:${version}-${commit}`;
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
{
  const saveArgs = tool === 'podman' ? ['save', '--format', 'docker-archive', image] : ['save', image];
  const save = spawn(tool, saveArgs, { stdio: ['ignore', 'pipe', 'inherit'] });
  const load = spawn('ssh', ['-o', 'BatchMode=yes', host, 'docker load'], { stdio: ['pipe', 'inherit', 'inherit'] });
  save.stdout.pipe(load.stdin);
  /** Resolves when the process ended with 0; both ends must succeed, not only the loading one. */
  const ended = (child, name) =>
    new Promise((resolve, reject) => {
      child.on('error', reject);
      child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`${name} exited with ${code}`))));
    });
  await Promise.all([ended(save, `${tool} save`), ended(load, `docker load on ${host}`)]);
}

ssh(`test -f ${REMOTE_DIR}/.env || { echo "${REMOTE_DIR}/.env is missing (see .env.example)" >&2; exit 1; }`);
ssh(`cat > ${REMOTE_DIR}/compose.yml`, fs.readFileSync(path.join(root, 'deploy/home/compose.yml'), 'utf8'));
// Rewrites only the WANDELGANG_IMAGE line; the rest of the .env (imprint, secrets) is left alone and never shown
ssh(
  // umask first: the new file holds the secrets from its first byte, not only after the chmod
  `cd ${REMOTE_DIR} && umask 077 && { grep -v '^WANDELGANG_IMAGE=' .env; echo 'WANDELGANG_IMAGE=${image}'; } > .env.next && ` +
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
  health = ssh(`docker inspect --format '{{.State.Health.Status}}' ${CONTAINER} 2>/dev/null || true`);
  if (health === 'healthy') break;
  await new Promise((resolve) => setTimeout(resolve, 2000));
}
if (health !== 'healthy') {
  console.error(`The container did not become healthy (last state: ${health || 'unknown'}). Logs: ssh ${host} 'docker logs ${CONTAINER}'`);
  process.exit(1);
}
console.log(`${image} runs healthy on ${host}.`);
const running = ssh(`docker inspect --format '{{.Config.Image}}' ${CONTAINER} 2>/dev/null || true`);
removeOlderImages(host, 'docker', ssh, [tagOf(image), tagOf(running)]);
removeOlderImages('this machine', tool, (command) => run('sh', ['-c', command]), [tagOf(image)]);
