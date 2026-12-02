import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import less from 'less';
import postcss from 'postcss';

const webRoot = fileURLToPath(new URL('..', import.meta.url));
const { css } = await less.render(readFileSync(resolve(webRoot, 'src/styles/index.less'), 'utf8'));

function check(label, stylesheet) {
  const rules = postcss.parse(stylesheet).nodes.filter((node) => node.type === 'rule');
  const declarations = (selector) => {
    const rule = rules.find((node) => node.selectors.includes(selector));
    assert.ok(rule, `${label}: missing ${selector}`);
    return new Map(rule.nodes.filter((node) => node.type === 'decl').map((node) => [node.prop, node]));
  };
  const value = (declarations, property, expected) => {
    const declaration = declarations.get(property);
    assert.equal(declaration?.value.toLowerCase(), expected, `${label}: ${property}`);
    assert.equal(declaration.important, true, `${label}: ${property} must beat page overrides`);
  };
  const enabled = declarations('.ant-btn-primary');
  value(enabled, 'color', '#fff');
  value(enabled, 'background', 'var(--mtrip-primary)');
  for (const selector of ['.ant-btn-primary:disabled', '.ant-btn-primary[disabled]']) {
    const disabled = declarations(selector);
    value(disabled, 'background', '#f1f5f9');
    value(disabled, 'color', '#94a3b8');
  }
  for (const state of ['hover', 'focus']) {
    const interaction = declarations(`.ant-btn-primary:${state}:not(:disabled):not([disabled])`);
    value(interaction, 'background', 'var(--mtrip-primary-dark)');
  }
  console.log(`PASS ${label}: enabled, disabled, hover and focus primary button colors`);
}

check('source', css);
if (process.argv.includes('--deployed')) {
  const dir = resolve(webRoot, '../deploy/web/merchant');
  const html = readFileSync(resolve(dir, 'index.html'), 'utf8');
  const asset = [...html.matchAll(/<link\b[^>]*href="(\/assets\/[^" ]+\.css)"/g)].at(-1)?.[1];
  assert.ok(asset, 'deployed merchant page must include its stylesheet');
  check('local 8091 asset', readFileSync(resolve(dir, `.${asset}`), 'utf8'));
}
