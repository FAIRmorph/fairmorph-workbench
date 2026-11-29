/**
 * The bundled example comes unchanged from the CS-PHOC example kit in
 * fairmorph-validations, which checks its result against the authors' published
 * archive. This script copies the kit's files from one pinned Validations commit
 * and records their SHA-256 in examples/cs-phoc/example.json.
 *
 *   node scripts/sync-example.mjs --validations <checkout> [--revision <commit>]
 *       copy the files from that commit of a local Validations checkout
 *   node scripts/sync-example.mjs --check [--validations <checkout>]
 *       verify the bundled files against example.json, and, with a checkout,
 *       against the pinned commit
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const example = join(process.cwd(), 'examples', 'cs-phoc');
const manifestPath = join(example, 'example.json');
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
const args = process.argv.slice(2);
const option = name => {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : undefined;
};
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const checkout = option('--validations');
const fromCommit = (revision, path) =>
  execFileSync('git', ['-C', checkout, 'show', `${revision}:${path}`], { maxBuffer: 64 * 1024 * 1024 });

if (args.includes('--check')) {
  for (const [file, expected] of Object.entries(manifest.sha256)) {
    assert.equal(sha256(readFileSync(join(example, file))), expected, `${file} differs from example.json`);
    if (checkout) {
      const source = manifest.source.files[file];
      assert.equal(sha256(fromCommit(manifest.source.revision, source)), expected,
        `${file} differs from ${source} at ${manifest.source.revision}`);
    }
  }
  console.log(`Example files match example.json${checkout ? ` and Validations ${manifest.source.revision.slice(0, 7)}` : ''}`);
} else {
  assert.ok(checkout, 'Pass --validations <path to a fairmorph-validations checkout>');
  const revision = execFileSync('git', ['-C', checkout, 'rev-parse', option('--revision') ?? 'origin/main'],
    { encoding: 'utf8' }).trim();
  const hashes = {};
  for (const [file, source] of Object.entries(manifest.source.files)) {
    const bytes = fromCommit(revision, source);
    writeFileSync(join(example, file), bytes);
    hashes[file] = sha256(bytes);
  }
  manifest.source.revision = revision;
  manifest.sha256 = hashes;
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
  console.log(`Copied ${Object.keys(hashes).length} files from Validations ${revision.slice(0, 7)}`);
}
