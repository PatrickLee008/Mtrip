// Repair the local merchant bundle without publishing unrelated frontend changes.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import less from 'less';
import postcss from 'postcss';

const webRoot = fileURLToPath(new URL('..', import.meta.url));
const dir = resolve(webRoot, '../deploy/web/merchant');
const htmlPath = resolve(dir, 'index.html');
const html = readFileSync(htmlPath, 'utf8');
const asset = [...html.matchAll(/<link\b[^>]*href="(\/assets\/[^" ]+\.css)"/g)].at(-1)?.[1];
assert.ok(asset, 'No local merchant stylesheet found');
const assetPath = resolve(dir, `.${asset}`);
const existing = readFileSync(assetPath, 'utf8');
const { css } = await less.render(readFileSync(resolve(webRoot, 'src/styles/index.less'), 'utf8'));
const primaryRules = (text) => postcss.parse(text).nodes.filter((node) => node.type === 'rule'
  && node.selectors.every((selector) => selector.startsWith('.ant-btn-primary')));
const sourceRules = primaryRules(css).map((rule) => rule.toString());
const replacement = sourceRules.join('\n');
const oldRules = primaryRules(existing);
assert.ok(oldRules.length >= 2, 'Unexpected local primary button styles');
assert.ok(replacement.includes('#fff') && replacement.includes(':disabled'), 'Missing source button color contract');
if (JSON.stringify(oldRules.map((rule) => rule.toString())) === JSON.stringify(sourceRules)) {
  console.log('Local merchant primary button styles already match source');
  process.exit(0);
}
let updated = existing;
for (const [index, rule] of oldRules.map((rule, index) => [index, rule]).reverse()) {
  assert.equal(existing.slice(rule.source.start.offset, rule.source.end.offset), rule.toString());
  updated = updated.slice(0, rule.source.start.offset) + (index === 0 ? replacement : '')
    + updated.slice(rule.source.end.offset);
}
const otherRules = (text) => postcss.parse(text).nodes.filter((node) => node.type !== 'rule'
  || !node.selectors.every((selector) => selector.startsWith('.ant-btn-primary'))).map((node) => node.toString());
assert.deepEqual(otherRules(updated), otherRules(existing), 'Non-button styles must remain unchanged');
if (updated === existing) {
  console.log('Local merchant primary button styles already match source');
  process.exit(0);
}
const hash = createHash('sha256').update(updated).digest('hex').slice(0, 12);
const nextAsset = `/assets/index-button-colors-${hash}.css`;
console.log(`${asset} -> ${nextAsset}: synchronize only primary button rules`);
if (!process.argv.includes('--apply')) {
  console.log('Preview only. Use --apply to back up and update the local 8091 stylesheet.');
  process.exit(0);
}
const backup = `/private/tmp/mtrip-merchant-button-colors-${Date.now()}`;
mkdirSync(backup);
copyFileSync(htmlPath, resolve(backup, 'index.html'));
copyFileSync(assetPath, resolve(backup, basename(asset)));
writeFileSync(resolve(dir, `.${nextAsset}`), updated);
writeFileSync(`${htmlPath}.button-colors.tmp`, html.replace(asset, nextAsset));
renameSync(`${htmlPath}.button-colors.tmp`, htmlPath);
console.log(`Updated local 8091 button styles. Backup: ${backup}`);
