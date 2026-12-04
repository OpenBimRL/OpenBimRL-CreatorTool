import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';

const sourcePath = new URL('../src/modules/aiChat/checkEdits.ts', import.meta.url);
const source = readFileSync(sourcePath, 'utf8');
const compiled = ts.transpileModule(source, {
    compilerOptions: {
        module: ts.ModuleKind.ESNext,
        target: ts.ScriptTarget.ES2022,
    },
}).outputText;
const dir = mkdtempSync(join(tmpdir(), 'check-edits-'));
const outfile = join(dir, 'checkEdits.mjs');
writeFileSync(outfile, compiled);
const edits = await import(pathToFileURL(outfile).href);

const {
    CheckEditError,
    removeRuleSet,
    removeSubCheck,
    resultSetWarnings,
    ruleLabels,
    upsertResultSet,
    upsertRule,
    upsertRuleSet,
    upsertSubCheck,
} = edits;

function ids() {
    let n = 0;
    return () => `id-${++n}`;
}

test('a sub check can gain a nested rule and a result set that filters on it', () => {
    const checks = [];
    const sets = [];
    const createId = ids();
    const { subCheck } = upsertSubCheck(checks, { name: 'Walls' }, createId);
    const { ruleSet } = upsertRuleSet(
        checks,
        { subCheck: 'Walls', operator: 'or', label: 'group' },
        createId,
    );
    const { created, rule } = upsertRule(checks, {
        subCheck: subCheck.label,
        parent: ruleSet.label,
        label: 'check01',
        operand1: 'propertyValue',
        operand2: 'true',
    });
    const { resultSet } = upsertResultSet(
        sets,
        { name: 'Bearing walls', elements: 'ifcWallEntities', filter: 'check01 AND check02' },
        createId,
    );

    assert.equal(created, true);
    assert.equal(rule.quantifier, 'exists');
    assert.equal(rule.operator, 'equals');
    assert.deepEqual(ruleLabels(checks), ['check01']);
    assert.deepEqual(subCheck.rulesOrRuleSets[0].rulesOrRuleSets[0], rule);
    assert.deepEqual(resultSetWarnings(resultSet, ['ifcWallEntities'], ruleLabels(checks)), [
        "filter refers to 'check02', which is not a rule label.",
    ]);
});

test('updating a rule keeps its place and rejects an unknown operator before changing it', () => {
    const checks = [];
    const createId = ids();
    upsertSubCheck(checks, { name: 'Walls' }, createId);
    upsertRule(checks, {
        subCheck: 'Walls',
        label: 'check01',
        operand1: 'propertyValue',
        operand2: 'true',
    });
    upsertRule(checks, { label: 'check01', operand2: 'false', quantifier: 'all' });
    assert.equal(checks[0].rulesOrRuleSets[0].operand2, 'false');
    assert.equal(checks[0].rulesOrRuleSets[0].quantifier, 'all');
    assert.throws(
        () => upsertRule(checks, { label: 'check01', operator: 'contains', operand2: 'nope' }),
        CheckEditError,
    );
    assert.equal(checks[0].rulesOrRuleSets[0].operand2, 'false');
});

test('a missing parent rule set is rejected and removing a set removes its rules', () => {
    const checks = [];
    const createId = ids();
    upsertSubCheck(checks, { name: 'Walls' }, createId);
    upsertRuleSet(checks, { subCheck: 'Walls', label: 'group', operator: 'and' }, createId);
    upsertRule(checks, {
        subCheck: 'Walls',
        parent: 'group',
        label: 'check01',
        operand1: 'ifcTypes',
        operand2: 'IfcWall',
    });
    assert.throws(
        () =>
            upsertRule(checks, {
                subCheck: 'Walls',
                parent: 'missing',
                label: 'check02',
                operand1: 'ifcTypes',
                operand2: 'IfcDoor',
            }),
        CheckEditError,
    );
    removeRuleSet(checks, 'group');
    assert.deepEqual(ruleLabels(checks), []);
    removeSubCheck(checks, 'Walls');
    assert.equal(checks.length, 0);
});

test('duplicate names and unknown result-set elements are reported', () => {
    const checks = [];
    const sets = [];
    const createId = ids();
    upsertSubCheck(checks, { name: 'Walls' }, createId);
    assert.throws(() => upsertSubCheck(checks, { name: 'Walls' }, createId), /already exists/);
    const { resultSet } = upsertResultSet(
        sets,
        { name: 'Openings', elements: 'doors', filter: '' },
        createId,
    );
    assert.deepEqual(resultSetWarnings(resultSet, ['ifcWallEntities'], []), [
        "elements 'doors' is not a rule identifier (ifcWallEntities).",
    ]);
});
