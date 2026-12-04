import type { GraphJSON, Rule, RuleSet } from '@/components/graph/Types';
import { RuleOrRuleSetType } from '@/components/graph/enums';
import type { ReportContextTargetKind } from '@/modules/reportContext';
import { isNode } from '@vue-flow/core';

export interface ReportTargetOption {
    key: string;
    label: string;
    hint?: string;
}

export function collectReportTargets(
    graph: GraphJSON,
): Record<ReportContextTargetKind, ReportTargetOption[]> {
    const ruleIdentifier: ReportTargetOption[] = [];
    for (const element of graph.elements) {
        if (!isNode(element) || element.type !== 'ruleIdentifier') continue;
        const label = element.data.label?.trim() || element.data.name?.trim() || element.id;
        ruleIdentifier.push({ key: `ruleIdentifier:${element.id}`, label });
    }

    const ruleSet: ReportTargetOption[] = [];
    const subCheck: ReportTargetOption[] = [];
    graph.subChecks.forEach((check, index) => {
        const label = check.name?.trim() || check.label?.trim() || `Sub check ${index + 1}`;
        subCheck.push({ key: `subCheck:${index}:${label}`, label });
        walkRuleSets(check.applicability, [label, 'Applicability'], ruleSet);
        walkRuleSets(check.rulesOrRuleSets, [label], ruleSet);
    });

    return {
        ruleIdentifier: sortTargets(ruleIdentifier),
        ruleSet: sortTargets(ruleSet),
        subCheck: sortTargets(subCheck),
    };
}

function walkRuleSets(
    items: Array<Rule | RuleSet> | undefined,
    path: string[],
    out: ReportTargetOption[],
) {
    items?.forEach((item, index) => {
        if (item.type !== RuleOrRuleSetType.RULESET) return;
        const ruleSet = item as RuleSet;
        const label = ruleSet.label?.trim() || `Rule set ${index + 1}`;
        out.push({
            key: `${path.join('/')}/rs:${index}:${label}`,
            label,
            hint: path.filter(Boolean).join(' / '),
        });
        walkRuleSets(ruleSet.rulesOrRuleSets, [...path, label], out);
    });
}

function sortTargets(options: ReportTargetOption[]): ReportTargetOption[] {
    return [...options].sort((left, right) =>
        formatTargetOption(left).localeCompare(formatTargetOption(right), undefined, {
            sensitivity: 'base',
        }),
    );
}

const UUID_LABEL = /^[0-9a-f]{8}-[0-9a-f]{4}-/i;

export function formatTargetOption(option: ReportTargetOption): string {
    if (option.hint && UUID_LABEL.test(option.label)) {
        return `${option.hint} / ${option.label.slice(0, 8)}`;
    }
    if (option.hint) return `${option.label} — ${option.hint}`;
    return option.label;
}

export function targetKindLabel(kind: ReportContextTargetKind): string {
    switch (kind) {
        case 'ruleIdentifier':
            return 'Rule Identifier';
        case 'ruleSet':
            return 'Rule Set';
        case 'subCheck':
            return 'Sub Check';
    }
}
