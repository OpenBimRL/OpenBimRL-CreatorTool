import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';

const sourcePath = new URL('../src/modules/documentModel.ts', import.meta.url);
const source = readFileSync(sourcePath, 'utf8');
const compiled = ts.transpileModule(source, {
    compilerOptions: {
        module: ts.ModuleKind.ESNext,
        target: ts.ScriptTarget.ES2022,
        verbatimModuleSyntax: false,
    },
}).outputText;
const dir = mkdtempSync(join(tmpdir(), 'document-session-'));
const outfile = join(dir, 'documentModel.mjs');
writeFileSync(outfile, compiled);
const model = await import(pathToFileURL(outfile).href);

const {
    closeInSession,
    createStoredDocument,
    emptyGraph,
    parseStoredSession,
    renameInSession,
    uniqueDocumentName,
    withActiveSnapshot,
} = model;

function graph(name, extra = {}) {
    return {
        elements: [{ id: name }],
        subChecks: [{ name }],
        resultSets: [{ name }],
        ...extra,
    };
}

function note(key, context) {
    return {
        targetKind: 'subCheck',
        targetKey: key,
        targetLabel: key,
        context,
    };
}

test('renaming a file sets the tab name and the rule name', () => {
    const session = {
        version: 1,
        activeId: 'a',
        documents: [
            createStoredDocument('a', 'Untitled', graph('door')),
            createStoredDocument('b', 'Window', graph('window')),
        ],
    };
    const next = renameInSession(session, 'a', '  Door width  ');
    assert.equal(next.documents[0].name, 'Door width');
    assert.equal(next.documents[0].graph.ruleName, 'Door width');
    assert.equal(next.documents[1].name, 'Window');
    assert.equal(renameInSession(session, 'a', '   ').documents[0].name, 'Untitled');
});

test('unique names keep every open file addressable', () => {
    assert.equal(uniqueDocumentName(['Example'], 'Untitled'), 'Untitled');
    assert.equal(uniqueDocumentName(['Untitled'], 'Untitled'), 'Untitled 2');
    assert.equal(uniqueDocumentName(['Untitled', 'Untitled 2'], '  '), 'Untitled 3');
});

test('a snapshot updates only the active file graph and report notes', () => {
    const first = createStoredDocument('a', 'Door', graph('door'), [note('width', 'clear width')]);
    const second = createStoredDocument('b', 'Window', graph('window'), [
        note('sill', 'sill height'),
    ]);
    const session = { version: 1, activeId: 'a', documents: [first, second] };
    const next = withActiveSnapshot(
        session,
        graph('door-edited', { problemDescription: '<standard/>' }),
        [note('width', 'updated note')],
    );

    assert.equal(next.documents[0].graph.elements[0].id, 'door-edited');
    assert.equal(next.documents[0].graph.problemDescription, '<standard/>');
    assert.equal(next.documents[0].reportContexts[0].context, 'updated note');
    assert.equal(next.documents[1].graph.elements[0].id, 'window');
    assert.equal(next.documents[1].reportContexts[0].context, 'sill height');
    assert.equal(first.reportContexts[0].context, 'clear width');
});

test('closing the last file leaves a fresh empty graph', () => {
    const only = createStoredDocument('a', 'Door', graph('door'), [note('width', 'note')]);
    const fresh = createStoredDocument('b', 'Untitled', emptyGraph());
    const next = closeInSession({ version: 1, activeId: 'a', documents: [only] }, 'a', fresh);

    assert.equal(next.activeId, 'b');
    assert.equal(next.documents.length, 1);
    assert.deepEqual(next.documents[0].graph.elements, []);
    assert.deepEqual(next.documents[0].graph.subChecks, []);
    assert.deepEqual(next.documents[0].reportContexts, []);
    assert.equal(only.graph.elements[0].id, 'door');
});

test('closing one file keeps the other file graph and notes', () => {
    const first = createStoredDocument('a', 'Door', graph('door'), [note('width', 'door note')]);
    const second = createStoredDocument('b', 'Window', graph('window'), [
        note('sill', 'window note'),
    ]);
    const session = { version: 1, activeId: 'b', documents: [first, second] };
    const next = closeInSession(session, 'b', createStoredDocument('c', 'Untitled', emptyGraph()));

    assert.equal(next.activeId, 'a');
    assert.equal(next.documents.length, 1);
    assert.equal(next.documents[0].graph.elements[0].id, 'door');
    assert.equal(next.documents[0].reportContexts[0].context, 'door note');
});

test('stored sessions restore the active file and drop invalid notes', () => {
    const raw = JSON.stringify({
        version: 1,
        activeId: 'b',
        documents: [
            {
                id: 'a',
                name: 'Door',
                graph: graph('door', { problemDescription: '<sts/>' }),
                reportContexts: [note('width', 'door')],
            },
            {
                id: 'b',
                name: 'Window',
                headCommitId: 'abc',
                graph: graph('window'),
                reportContexts: [{ targetKind: 'nope' }, note('sill', 'window')],
            },
        ],
    });
    const session = parseStoredSession(raw);
    assert.equal(session.activeId, 'b');
    assert.equal(session.documents[1].headCommitId, 'abc');
    assert.equal(session.documents[1].reportContexts.length, 1);
    assert.equal(session.documents[0].graph.problemDescription, '<sts/>');
    assert.equal(parseStoredSession('not json'), null);
    assert.equal(parseStoredSession(JSON.stringify({ version: 1, documents: [] })), null);
});
