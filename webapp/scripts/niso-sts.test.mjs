import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';

const sourcePath = new URL('../src/modules/nisoSts.ts', import.meta.url);
const source = readFileSync(sourcePath, 'utf8');
const compiled = ts.transpileModule(source, {
    compilerOptions: {
        module: ts.ModuleKind.ESNext,
        target: ts.ScriptTarget.ES2022,
    },
}).outputText;
const dir = mkdtempSync(join(tmpdir(), 'niso-sts-'));
const outfile = join(dir, 'nisoSts.mjs');
writeFileSync(outfile, compiled);
const { readNisoDocument, nisoSectionText } = await import(pathToFileURL(outfile).href);

const example = readFileSync(new URL('../test/resources/804.9040A01.xml', import.meta.url), 'utf8');

test('a NISO STS guideline yields title, scope, sections and embedded rules', () => {
    const document = readNisoDocument(example);
    assert.match(document.title, /804\.9040A01/);
    assert.equal(document.reference, '804.9040A01');
    assert.equal(document.language, 'de');
    assert.match(document.foreword, /Rahmenbauwerke/);
    assert.match(document.scope, /standardisierter Rahmenbauwerke/);
    assert.ok(document.sections.some(section => section.title === 'Mindestbewehrung'));
    assert.ok(document.sections.some(section => section.title === 'Anwendungsbereich'));
    assert.deepEqual(
        document.embedded.map(rule => rule.rule),
        [
            'Expositionsklassen / Betondeckung Halbrahmen',
            'Expositionsklassen / Betondeckung Vollrahmen',
        ],
    );
});

test('a section can be read by title, including a table and its embedded rule', () => {
    const section = nisoSectionText(example, 'Baustoffe und Expositionsklassen');
    assert.equal(section.label, '3');
    assert.match(section.text, /Expositionsklassen/);
    assert.match(section.text, /XC4/);
    assert.equal(section.embedded.length, 2);
    assert.equal(section.embedded[0].data.rule, 'Expositionsklassen / Betondeckung Halbrahmen');
    assert.doesNotMatch(section.text, /"modell_objekte"/);
});

test('an ambiguous section title is rejected and a non-STS file is rejected', () => {
    assert.throws(() => nisoSectionText(example, 'Verweise'), /more than one/);
    assert.throws(() => readNisoDocument('<note>hello</note>'), /<standard>/);
});
