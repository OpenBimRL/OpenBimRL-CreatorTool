import type { RulesOrRuleSets, SubCheck } from '@/components/graph/Types';
import { ref } from 'vue';

export interface SubCheckOutcome {
    name: string;
    status: string;
    detail: string;
    /** One line per failed rule. Each line starts with the rule label. */
    failedRules?: string[];
    /** Elements or values that did not satisfy a failed rule. */
    failedItems?: string[];
}

export interface ResultSetOutcome {
    name: string;
    elements: string;
    filter: string;
    status: string;
    matched: number;
    total: number;
    detail: string;
    /** Elements the filter rejected. */
    rejected?: string[];
}

export type CheckOutcome = SubCheckOutcome | ResultSetOutcome;

export const subCheckOutcomes = ref<SubCheckOutcome[]>([]);
export const resultSetOutcomes = ref<ResultSetOutcome[]>([]);

export function setCheckOutcomes(subChecks: SubCheckOutcome[], resultSets: ResultSetOutcome[]) {
    subCheckOutcomes.value = subChecks;
    resultSetOutcomes.value = resultSets;
}

export function clearCheckOutcomes() {
    subCheckOutcomes.value = [];
    resultSetOutcomes.value = [];
}

export function isResultSetOutcome(outcome: CheckOutcome): outcome is ResultSetOutcome {
    return 'matched' in outcome;
}

/** Match a tree item to the outcome recorded for it, preferring the same list position. */
export function outcomeForNamedItem<T extends { name: string }>(
    items: Array<{ name?: string }> | undefined,
    item: { name?: string } | undefined,
    outcomes: T[],
): T | undefined {
    if (!item || !items?.length || outcomes.length === 0) return undefined;

    const index = items.indexOf(item);
    const name = item.name ?? '';
    if (index >= 0 && outcomes[index]?.name === name) return outcomes[index];

    return outcomes.find(outcome => outcome.name === name);
}

/** The failed-rule line for a rule inside a sub check that did not pass. */
export function failedRuleLine(
    subChecks: SubCheck[] | undefined,
    rule: { label?: string },
    outcomes: SubCheckOutcome[],
): string | undefined {
    if (!subChecks?.length) return undefined;
    const index = subChecks.findIndex(subCheck => ruleTreeContains(subCheck, rule));
    if (index < 0) return undefined;
    const outcome = outcomes[index];
    if (!outcome || outcome.status !== 'FAILED') return undefined;
    const label = rule.label ?? '';
    return outcome.failedRules?.find(line => ruleLineMatchesLabel(line, label));
}

function ruleLineMatchesLabel(line: string, label: string): boolean {
    if (!label) return false;
    return line === label || line.startsWith(`${label}:`) || line.startsWith(`${label} (`);
}

function ruleTreeContains(subCheck: SubCheck, rule: object): boolean {
    return (
        containsNode(subCheck.applicability, rule) || containsNode(subCheck.rulesOrRuleSets, rule)
    );
}

function containsNode(nodes: RulesOrRuleSets | undefined, target: object): boolean {
    if (!nodes) return false;
    for (const node of nodes) {
        if (node === target) return true;
        if ('rulesOrRuleSets' in node && containsNode(node.rulesOrRuleSets, target)) return true;
    }
    return false;
}

export function checkStatusLabel(status: string): string {
    switch (status) {
        case 'SUCCESS':
            return 'Passed';
        case 'FAILED':
            return 'Failed';
        case 'WARNING':
            return 'Warning';
        case 'UNCHECKED':
            return 'Not checked';
        default:
            return status || 'Not checked';
    }
}

export function checkStatusBadgeClass(status: string): string {
    switch (status) {
        case 'SUCCESS':
            return 'badge-success';
        case 'FAILED':
            return 'badge-danger';
        case 'WARNING':
            return 'badge bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300';
        default:
            return 'badge-neutral';
    }
}

export function summarizeOutcomeCounts(
    subChecks: SubCheckOutcome[],
    resultSets: ResultSetOutcome[],
): string {
    if (subChecks.length === 0 && resultSets.length === 0) return '';
    const parts: string[] = [];
    if (subChecks.length > 0) parts.push(countPhrase('sub check', subChecks));
    if (resultSets.length > 0) parts.push(countPhrase('result set', resultSets));
    return parts.join(' · ');
}

function countPhrase(singular: string, items: Array<{ status: string }>): string {
    const passed = items.filter(item => item.status === 'SUCCESS').length;
    const failed = items.filter(item => item.status === 'FAILED').length;
    const warning = items.filter(item => item.status === 'WARNING').length;
    const other = items.length - passed - failed - warning;
    const details = [
        passed ? `${passed} passed` : '',
        failed ? `${failed} failed` : '',
        warning ? `${warning} warning` : '',
        other ? `${other} not checked` : '',
    ].filter(Boolean);
    const noun = items.length === 1 ? singular : `${singular}s`;
    return `${items.length} ${noun}: ${details.join(', ')}`;
}
