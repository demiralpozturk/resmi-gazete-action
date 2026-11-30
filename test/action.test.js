import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { parseDocument } from 'yaml';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

const doc = parseDocument(read('action.yml'), { prettyErrors: true, uniqueKeys: true });
const manifest = doc.toJS();
const sources = ['src/inputs.js', 'src/main.js'].map(read).join('\n');

describe('action.yml', () => {
  it('is valid YAML', () => {
    assert.deepEqual(doc.errors.map(String), []);
    assert.deepEqual(doc.warnings.map(String), []);
  });

  it('is a Node 24 JavaScript action with Marketplace metadata', () => {
    assert.equal(manifest.runs.using, 'node24');
    assert.equal(manifest.runs.main, 'dist/index.js');
    assert.ok(manifest.name && manifest.description && manifest.author);
    assert.ok(manifest.description.length <= 125, 'Marketplace shows short descriptions best');
    assert.equal(manifest.branding.icon, 'bell');
    assert.ok(['white', 'black', 'yellow', 'blue', 'green', 'orange', 'red', 'purple', 'gray-dark'].includes(manifest.branding.color));
  });

  it('declares every input the code reads, and nothing else', () => {
    const read = new Set([...sources.matchAll(/get\('([a-z-]+)'\)/g)].map((m) => m[1]));
    const secret = /SECRET_INPUTS = \[([^\]]+)\]/.exec(sources)[1].match(/'([a-z-]+)'/g).map((s) => s.slice(1, -1));
    for (const name of secret) read.add(name);
    assert.deepEqual([...read].sort(), Object.keys(manifest.inputs).sort());
    for (const [name, input] of Object.entries(manifest.inputs)) {
      assert.ok(input.description, `${name} needs a description`);
      assert.equal(input.required, false, `${name} should be optional`);
    }
  });

  it('declares every output the code sets', () => {
    const set = new Set([...sources.matchAll(/setOutput\('([a-z-]+)'/g)].map((m) => m[1]));
    assert.deepEqual([...set].sort(), Object.keys(manifest.outputs).sort());
  });
});
