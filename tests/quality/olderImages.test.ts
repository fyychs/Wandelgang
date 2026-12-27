/**
 * Which server images a deploy removes (scripts/older-images.mjs, shared rule S46): three versions stay, the running
 * one included; only tags of the deploy's own form count, and two builds of one version are ordered by their date.
 */
import { describe, expect, it } from 'vitest';

interface Image {
  tag: string;
  version: number[];
  commit: string;
  created: number;
}

// A plain module path keeps TypeScript from asking for declarations of the .mjs script; the shape is asserted here
const scriptPath = '../../scripts/older-images.mjs';
const { parseImageList, olderImages, VERSIONS_KEPT } = (await import(scriptPath)) as {
  parseImageList: (text: string) => Image[];
  olderImages: (images: Image[], running: string[], kept?: number) => Image[];
  VERSIONS_KEPT: number;
};

const LIST = [
  '0.1.32-0a15b53\t2026-12-26 01:50:02 +0100 CET',
  '0.1.31-c963543\t2026-12-26 01:33:23 +0100 CET',
  '0.1.30-5708754\t2026-12-23 20:17:39 +0100 CET',
  '0.1.9-38229a4\t2026-12-01 20:59:20 +0100 CET',
  '0.1.29-9216fb6\t2026-12-23 17:41:12 +0100 CET',
  'latest\t2026-12-26 01:50:02 +0100 CET',
  '<none>\t2026-11-30 10:00:00 +0100 CET',
  '',
].join('\n');
const tags = (images: Image[]) => images.map((image) => image.tag);

describe('older-images.mjs', () => {
  it("reads the deploy's own tags with version, commit and date, and nothing else", () => {
    const images = parseImageList(LIST);
    expect(tags(images)).toEqual(['0.1.32-0a15b53', '0.1.31-c963543', '0.1.30-5708754', '0.1.9-38229a4', '0.1.29-9216fb6']);
    expect(images[0]).toEqual({
      tag: '0.1.32-0a15b53',
      version: [0, 1, 32],
      commit: '0a15b53',
      created: Date.parse('2026-12-26T00:50:02Z'),
    });
    expect(parseImageList('0.1.32-0a15b53\tnot a date')[0]?.created).toBe(0);
  });

  it('keeps three versions, the running one included, ordered by version and not by text', () => {
    expect(VERSIONS_KEPT).toBe(3);
    expect(tags(olderImages(parseImageList(LIST), ['0.1.32-0a15b53']))).toEqual(['0.1.9-38229a4', '0.1.29-9216fb6']);
  });

  it('keeps the running image even when it is not among the newest, and then only two others', () => {
    const older = olderImages(parseImageList(LIST), ['0.1.29-9216fb6', '']);
    expect(tags(older)).toEqual(['0.1.30-5708754', '0.1.9-38229a4']);
  });

  it('orders two builds of one version by their date', () => {
    const list = [
      '0.1.13-aaaaaaa\t2026-11-20 10:00:00 +0100 CET',
      '0.1.13-bbbbbbb\t2026-11-21 10:00:00 +0100 CET',
      '0.1.13-ccccccc\t2026-11-19 10:00:00 +0100 CET',
      '0.1.14-ddddddd\t2026-11-22 10:00:00 +0100 CET',
    ].join('\n');
    expect(tags(olderImages(parseImageList(list), ['0.1.14-ddddddd']))).toEqual(['0.1.13-ccccccc']);
  });

  it('removes nothing while three versions or fewer are there', () => {
    const three = parseImageList(LIST).slice(0, 3);
    expect(olderImages(three, ['0.1.32-0a15b53'])).toEqual([]);
    expect(olderImages([], ['0.1.32-0a15b53'])).toEqual([]);
  });
});
