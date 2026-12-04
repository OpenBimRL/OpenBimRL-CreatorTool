import type { GraphJSON } from '@/components/graph/Types';
import type { ReportContextEntry } from '@/modules/reportContext';

export interface StoredDocument {
    id: string;
    name: string;
    headCommitId?: string;
    graph: GraphJSON;
    reportContexts: ReportContextEntry[];
}

export interface StoredSession {
    version: 1;
    activeId: string;
    documents: StoredDocument[];
}

const CONTEXT_KINDS = new Set(['ruleIdentifier', 'ruleSet', 'subCheck']);

export function emptyGraph(): GraphJSON {
    return { elements: [], subChecks: [], resultSets: [] };
}

export function cloneData<T>(value: T): T {
    return JSON.parse(JSON.stringify(value)) as T;
}

export function uniqueDocumentName(names: string[], base: string): string {
    const trimmed = base.trim() || 'Untitled';
    const taken = new Set(names);
    if (!taken.has(trimmed)) return trimmed;
    let index = 2;
    while (taken.has(`${trimmed} ${index}`)) index += 1;
    return `${trimmed} ${index}`;
}

export function createStoredDocument(
    id: string,
    name: string,
    graph: GraphJSON,
    reportContexts: ReportContextEntry[] = [],
): StoredDocument {
    return {
        id,
        name: name.trim() || 'Untitled',
        graph: cloneData(graph),
        reportContexts: cloneData(reportContexts).filter(isContext),
    };
}

function isContext(value: unknown): value is ReportContextEntry {
    if (!value || typeof value !== 'object') return false;
    const entry = value as Partial<ReportContextEntry>;
    return (
        typeof entry.targetKind === 'string' &&
        CONTEXT_KINDS.has(entry.targetKind) &&
        typeof entry.targetKey === 'string' &&
        entry.targetKey.length > 0 &&
        typeof entry.targetLabel === 'string' &&
        typeof entry.context === 'string'
    );
}

function isGraph(value: unknown): value is GraphJSON {
    if (!value || typeof value !== 'object') return false;
    const graph = value as Partial<GraphJSON>;
    return (
        Array.isArray(graph.elements) &&
        Array.isArray(graph.subChecks) &&
        Array.isArray(graph.resultSets)
    );
}

function isDocument(value: unknown): value is StoredDocument {
    if (!value || typeof value !== 'object') return false;
    const doc = value as Partial<StoredDocument>;
    return (
        typeof doc.id === 'string' &&
        doc.id.length > 0 &&
        typeof doc.name === 'string' &&
        isGraph(doc.graph) &&
        Array.isArray(doc.reportContexts)
    );
}

export function parseStoredSession(raw: string): StoredSession | null {
    try {
        const parsed = JSON.parse(raw) as Partial<StoredSession>;
        if (parsed.version !== 1 || !Array.isArray(parsed.documents)) return null;
        const documents = parsed.documents.filter(isDocument).map(doc => ({
            id: doc.id,
            name: doc.name.trim() || 'Untitled',
            ...(typeof doc.headCommitId === 'string' && doc.headCommitId
                ? { headCommitId: doc.headCommitId }
                : {}),
            graph: doc.graph,
            reportContexts: doc.reportContexts.filter(isContext),
        }));
        if (!documents.length) return null;
        const activeId = documents.some(doc => doc.id === parsed.activeId)
            ? (parsed.activeId as string)
            : documents[0].id;
        return { version: 1, activeId, documents };
    } catch {
        return null;
    }
}

/** Sets the visible file name and the graph rule name, which the tab label prefers. */
export function renameInSession(session: StoredSession, id: string, name: string): StoredSession {
    const trimmed = name.trim() || 'Untitled';
    return {
        version: 1,
        activeId: session.activeId,
        documents: session.documents.map(doc =>
            doc.id === id
                ? { ...doc, name: trimmed, graph: { ...cloneData(doc.graph), ruleName: trimmed } }
                : doc,
        ),
    };
}

/** Copies the active file's graph and report notes onto that file, leaving the others untouched. */
export function withActiveSnapshot(
    session: StoredSession,
    graph: GraphJSON,
    reportContexts: ReportContextEntry[],
): StoredSession {
    return {
        version: 1,
        activeId: session.activeId,
        documents: session.documents.map(doc =>
            doc.id === session.activeId
                ? {
                      ...doc,
                      graph: cloneData(graph),
                      reportContexts: cloneData(reportContexts).filter(isContext),
                  }
                : doc,
        ),
    };
}

/**
 * Closing the last open file replaces it with a fresh empty graph (the same shape as New)
 * so the editor is never left without a file.
 */
export function closeInSession(
    session: StoredSession,
    id: string,
    fresh: StoredDocument,
): StoredSession {
    if (!session.documents.some(doc => doc.id === id)) return session;
    if (session.documents.length === 1) {
        return { version: 1, activeId: fresh.id, documents: [fresh] };
    }
    const index = session.documents.findIndex(doc => doc.id === id);
    const documents = session.documents.filter(doc => doc.id !== id);
    const activeId =
        session.activeId === id ? documents[Math.max(0, index - 1)].id : session.activeId;
    return { version: 1, activeId, documents };
}
