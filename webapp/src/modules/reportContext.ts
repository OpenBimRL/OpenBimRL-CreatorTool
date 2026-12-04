import { ref } from 'vue';

export type ReportContextTargetKind = 'ruleIdentifier' | 'ruleSet' | 'subCheck';

export interface ReportContextEntry {
    targetKind: ReportContextTargetKind;
    targetKey: string;
    targetLabel: string;
    context: string;
}

const STORAGE_KEY = 'openbimrl.reportContexts';
const MAX_CONTEXT_CHARS = 4_000;

const KINDS: ReportContextTargetKind[] = ['ruleIdentifier', 'ruleSet', 'subCheck'];

type PersistHandler = (entries: ReportContextEntry[]) => void;

/** The open-file session owns persistence. Notes are not written to the legacy key. */
let externalPersist: PersistHandler | null = null;

export function bindReportContextPersistence(handler: PersistHandler) {
    externalPersist = handler;
}

function isEntry(value: unknown): value is ReportContextEntry {
    if (!value || typeof value !== 'object') return false;
    const entry = value as Partial<ReportContextEntry>;
    return (
        typeof entry.targetKind === 'string' &&
        KINDS.includes(entry.targetKind as ReportContextTargetKind) &&
        typeof entry.targetKey === 'string' &&
        entry.targetKey.length > 0 &&
        typeof entry.targetLabel === 'string' &&
        typeof entry.context === 'string'
    );
}

function readStored(): ReportContextEntry[] {
    if (typeof window === 'undefined') return [];
    try {
        const raw = window.localStorage.getItem(STORAGE_KEY);
        if (!raw) return [];
        const parsed = JSON.parse(raw) as unknown;
        if (!Array.isArray(parsed)) return [];
        return parsed.filter(isEntry);
    } catch {
        return [];
    }
}

function persist(entries: ReportContextEntry[]) {
    externalPersist?.(entries);
}

/** Legacy single-file notes, read once when migrating into per-file sessions. */
export function readLegacyReportContexts(): ReportContextEntry[] {
    return readStored();
}

export function replaceReportContexts(entries: ReportContextEntry[]) {
    reportContexts.value = entries.filter(isEntry).map(entry => ({ ...entry }));
}

export const reportContexts = ref<ReportContextEntry[]>([]);

export function upsertReportContext(entry: ReportContextEntry) {
    const next: ReportContextEntry = {
        ...entry,
        targetLabel: entry.targetLabel.trim(),
        context: entry.context.trim().slice(0, MAX_CONTEXT_CHARS),
    };
    if (!next.targetKey || !next.targetLabel || !next.context) return;

    const without = reportContexts.value.filter(item => item.targetKey !== next.targetKey);
    reportContexts.value = [...without, next];
    persist(reportContexts.value);
}

export function removeReportContext(targetKey: string) {
    reportContexts.value = reportContexts.value.filter(item => item.targetKey !== targetKey);
    persist(reportContexts.value);
}
