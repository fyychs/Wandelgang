/**
 * Which images of the server a deploy removes afterwards (shared rule S46): it keeps three versions, the running one
 * included, and removes an older one only when the commit in its tag is on the remote, so that it can be built again.
 * Only tags of the form scripts/deploy-home.mjs writes (`<version>-<commit>`) count; any other tag is left alone.
 */
export const VERSIONS_KEPT = 3;
const TAG_RE = /^(\d+)\.(\d+)\.(\d+)-([0-9a-f]{7,40})$/;

/**
 * Reads the lines of `docker image ls <repository> --format '{{.Tag}}\t{{.CreatedAt}}'`. The date ("2026-12-26
 * 01:50:02 +0100 CET") only orders two builds of the same version; one that cannot be read counts as the oldest.
 */
export function parseImageList(text) {
  return text.split('\n').flatMap((line) => {
    const [tag = '', createdAt = ''] = line.trim().split('\t');
    const match = TAG_RE.exec(tag);
    if (!match) return [];
    const created = Date.parse(createdAt.split(' ').slice(0, 3).join(' '));
    return [{ tag, version: match.slice(1, 4).map(Number), commit: match[4], created: Number.isNaN(created) ? 0 : created }];
  });
}

function newerFirst(a, b) {
  for (let part = 0; part < 3; part += 1) {
    if (a.version[part] !== b.version[part]) return b.version[part] - a.version[part];
  }
  return b.created - a.created;
}

/**
 * The images beyond the three kept versions: the tags in `running` always stay (the image just deployed and the one
 * the container runs, normally the same), and the newest of the others fill the remaining places.
 */
export function olderImages(images, running, kept = VERSIONS_KEPT) {
  const keep = new Set(running.filter(Boolean));
  for (const image of [...images].sort(newerFirst)) {
    if (keep.size >= kept) break;
    keep.add(image.tag);
  }
  return images.filter((image) => !keep.has(image.tag));
}
