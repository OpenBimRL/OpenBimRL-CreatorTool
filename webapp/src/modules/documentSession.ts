import type { GraphInject, GraphJSON } from '@/components/graph/Types';
import { getLiveGraphEditor } from '@/modules/graphEditorBridge';
import {
    defaultExampleGraph,
    isGraphDifferentFromDefault,
    loadStoredGraph,
    toPersistedGraph,
} from '@/modules/graphStorage';
import {
    bindReportContextPersistence,
    readLegacyReportContexts,
    replaceReportContexts,
    reportContexts,
} from '@/modules/reportContext';
import { computed, nextTick, shallowRef, watch } from 'vue';
import {
    cloneData,
    closeInSession,
    createStoredDocument,
    emptyGraph,
    parseStoredSession,
    renameInSession,
    uniqueDocumentName,
    withActiveSnapshot,
    type StoredDocument,
    type StoredSession,
} from './documentModel';

const SESSION_KEY = 'openbimrl.documents';
const LEGACY_GRAPH_KEY = 'openbimrl.graph';
const LEGACY_CONTEXT_KEY = 'openbimrl.reportContexts';
const SAVE_DEBOUNCE_MS = 400;

const session = shallowRef<StoredSession>({
    version: 1,
    activeId: '',
    documents: [],
});

let graphInject: GraphInject | null = null;
let persistenceReady = false;
let switching = false;
let saveTimeout: ReturnType<typeof setTimeout> | undefined;
let allowSwitch = () => true;

export const documentSession = session;

export const activeDocumentId = computed(() => session.value.activeId);

export function setDocumentSwitchGuard(guard: () => boolean) {
    allowSwitch = guard;
}

function canSwitch() {
    return allowSwitch();
}

function newDocumentId(): string {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
        return crypto.randomUUID();
    }
    return `doc-${Date.now().toString(16)}-${Math.random().toString(16).slice(2)}`;
}

export function labelForDocument(doc: StoredDocument): string {
    if (doc.id === session.value.activeId) {
        const liveName = graphInject?.graph.value.ruleName?.trim();
        if (liveName) return liveName;
        return doc.name || 'Untitled';
    }
    return doc.graph.ruleName?.trim() || doc.name || 'Untitled';
}

export const activeDocumentLabel = computed(() => {
    const doc = session.value.documents.find(item => item.id === session.value.activeId);
    if (!doc) return 'Example';
    return labelForDocument(doc);
});

function currentGraphSnapshot(): GraphJSON {
    if (!graphInject) return emptyGraph();
    const graph = graphInject.graph.value;
    const live = getLiveGraphEditor();
    if (!live) return cloneData(toPersistedGraph(graph));
    return cloneData(
        toPersistedGraph({
            ...graph,
            elements: [...live.nodes.value, ...live.edges.value] as GraphJSON['elements'],
        }),
    );
}

/** Copies the canvas into the injected graph before XML export or download. */
export function flushActiveGraph() {
    const live = getLiveGraphEditor();
    if (!live || !graphInject) return;
    graphInject.updateGraph(
        live.nodes.value as Parameters<GraphInject['updateGraph']>[0],
        live.edges.value,
    );
}

function readStorage(key: string): string | null {
    if (typeof window === 'undefined') return null;
    try {
        return window.localStorage.getItem(key);
    } catch {
        return null;
    }
}

function writeSession(value: StoredSession) {
    if (typeof window === 'undefined') return;
    try {
        window.localStorage.setItem(SESSION_KEY, JSON.stringify(value));
        window.localStorage.removeItem(LEGACY_GRAPH_KEY);
        window.localStorage.removeItem(LEGACY_CONTEXT_KEY);
    } catch {
        /* storage may be unavailable */
    }
}

function schedulePersist() {
    if (!persistenceReady || typeof window === 'undefined') return;
    if (saveTimeout) clearTimeout(saveTimeout);
    saveTimeout = setTimeout(writeFromLive, SAVE_DEBOUNCE_MS);
}

function writeFromLive() {
    if (!persistenceReady || !graphInject) return;
    if (switching) {
        schedulePersist();
        return;
    }
    session.value = withActiveSnapshot(
        session.value,
        currentGraphSnapshot(),
        cloneData(reportContexts.value),
    );
    writeSession(session.value);
}

function activeDocument(value: StoredSession): StoredDocument {
    return value.documents.find(doc => doc.id === value.activeId) ?? value.documents[0];
}

function readInitialSession(): { session: StoredSession; restored: boolean } {
    const stored = readStorage(SESSION_KEY);
    if (stored) {
        const parsed = parseStoredSession(stored);
        if (parsed) return { session: parsed, restored: true };
    }

    const legacyGraph = loadStoredGraph();
    const legacyContexts = readLegacyReportContexts();
    const id = newDocumentId();
    if (legacyGraph) {
        const name =
            legacyGraph.ruleName?.trim() ||
            (isGraphDifferentFromDefault(legacyGraph) ? 'Untitled' : 'Example');
        return {
            restored: true,
            session: {
                version: 1,
                activeId: id,
                documents: [createStoredDocument(id, name, legacyGraph, legacyContexts)],
            },
        };
    }

    return {
        restored: legacyContexts.length > 0,
        session: {
            version: 1,
            activeId: id,
            documents: [createStoredDocument(id, 'Example', defaultExampleGraph, legacyContexts)],
        },
    };
}

async function settleEditor() {
    await nextTick();
    await nextTick();
}

export function bindDocumentSession(inject: GraphInject) {
    graphInject = inject;
    const initial = readInitialSession();
    session.value = initial.session;
    const active = activeDocument(initial.session);
    if (initial.restored) {
        replaceReportContexts(cloneData(active.reportContexts));
        inject.resetGraph(cloneData(active.graph));
    } else if (active.reportContexts.length) {
        replaceReportContexts(cloneData(active.reportContexts));
    }

    if (typeof window === 'undefined') return;
    writeSession(session.value);
    watch(inject.graph, () => schedulePersist(), { deep: true });
    watch(reportContexts, () => schedulePersist(), { deep: true });
    bindReportContextPersistence(() => schedulePersist());
    persistenceReady = true;
}

export async function activateDocument(id: string): Promise<boolean> {
    if (!graphInject) return false;
    if (id === session.value.activeId) return true;
    if (!canSwitch()) return false;
    const target = session.value.documents.find(doc => doc.id === id);
    if (!target) return false;

    switching = true;
    try {
        const snap = withActiveSnapshot(
            session.value,
            currentGraphSnapshot(),
            cloneData(reportContexts.value),
        );
        session.value = { ...snap, activeId: id };
        const next = activeDocument(session.value);
        replaceReportContexts(cloneData(next.reportContexts));
        graphInject.resetGraph(cloneData(next.graph));
        await settleEditor();
    } finally {
        switching = false;
        schedulePersist();
    }
    return true;
}

/** New file tab. The current file stays open. An empty graph matches resetGraph(). */
export async function createDocument(name?: string, graph?: GraphJSON): Promise<boolean> {
    if (!graphInject || !canSwitch()) return false;

    switching = true;
    try {
        const snap = withActiveSnapshot(
            session.value,
            currentGraphSnapshot(),
            cloneData(reportContexts.value),
        );
        const unique = uniqueDocumentName(
            snap.documents.map(doc => doc.name),
            name?.trim() || 'Untitled',
        );
        const source = graph ?? emptyGraph();
        const normalized: GraphJSON = {
            ...source,
            elements: source.elements ?? [],
            subChecks: source.subChecks ?? [],
            resultSets: source.resultSets ?? [],
        };
        const doc = createStoredDocument(newDocumentId(), unique, normalized);
        session.value = {
            version: 1,
            activeId: doc.id,
            documents: [...snap.documents, doc],
        };
        replaceReportContexts([]);
        graphInject.resetGraph(cloneData(doc.graph));
        await settleEditor();
    } finally {
        switching = false;
        schedulePersist();
    }
    return true;
}

export async function closeDocument(id: string): Promise<boolean> {
    if (!graphInject) return false;
    if (!session.value.documents.some(doc => doc.id === id)) return false;
    if (!canSwitch()) return false;

    switching = true;
    try {
        let current = session.value;
        const closingActive = current.activeId === id;
        if (!closingActive) {
            current = withActiveSnapshot(
                current,
                currentGraphSnapshot(),
                cloneData(reportContexts.value),
            );
        }
        const fresh = createStoredDocument(
            newDocumentId(),
            uniqueDocumentName([], 'Untitled'),
            emptyGraph(),
        );
        const previousActive = current.activeId;
        const next = closeInSession(current, id, fresh);
        session.value = next;
        if (next.activeId !== previousActive || closingActive) {
            const active = activeDocument(next);
            replaceReportContexts(cloneData(active.reportContexts));
            graphInject.resetGraph(cloneData(active.graph));
        }
        await settleEditor();
    } finally {
        switching = false;
        schedulePersist();
    }
    return true;
}

/** Renames the active file. The tab, the run bar, and the saved rule name all use this text. */
export function renameActiveDocument(name: string) {
    if (!graphInject) return;
    const trimmed = name.trim() || 'Untitled';
    graphInject.graph.value.ruleName = trimmed;
    const snap = withActiveSnapshot(
        session.value,
        currentGraphSnapshot(),
        cloneData(reportContexts.value),
    );
    session.value = renameInSession(snap, session.value.activeId, trimmed);
    schedulePersist();
}

/**
 * Opens a document the API already stored. An existing tab with the same id is
 * replaced with that saved graph; report notes on that tab stay.
 */
export async function openSavedDocument(
    id: string,
    name: string,
    graph: GraphJSON,
    commitId?: string,
): Promise<boolean> {
    if (!graphInject || !canSwitch()) return false;
    const trimmed = name.trim() || graph.ruleName?.trim() || 'Untitled';
    const normalized: GraphJSON = {
        ...graph,
        ruleName: trimmed,
        elements: graph.elements ?? [],
        subChecks: graph.subChecks ?? [],
        resultSets: graph.resultSets ?? [],
    };

    switching = true;
    try {
        const snap = withActiveSnapshot(
            session.value,
            currentGraphSnapshot(),
            cloneData(reportContexts.value),
        );
        const existing = snap.documents.some(doc => doc.id === id);
        const stored = createStoredDocument(
            id,
            trimmed,
            normalized,
            existing ? snap.documents.find(doc => doc.id === id)?.reportContexts ?? [] : [],
        );
        if (commitId?.trim()) stored.headCommitId = commitId.trim();
        session.value = {
            version: 1,
            activeId: id,
            documents: existing
                ? snap.documents.map(doc => (doc.id === id ? stored : doc))
                : [...snap.documents, stored],
        };
        const active = activeDocument(session.value);
        replaceReportContexts(cloneData(active.reportContexts));
        graphInject.resetGraph(cloneData(active.graph));
        await settleEditor();
    } finally {
        switching = false;
        schedulePersist();
    }
    return true;
}

export function setActiveHeadCommit(commitId: string) {
    const trimmed = commitId.trim();
    if (!trimmed) return;
    session.value = {
        ...session.value,
        documents: session.value.documents.map(doc =>
            doc.id === session.value.activeId ? { ...doc, headCommitId: trimmed } : doc,
        ),
    };
    schedulePersist();
}
