/** In-place edits of Sub Checks and Result Sets. Addresses match the Sub Checks view. */

export class CheckEditError extends Error {}

export interface EditableRule {
    label: string;
    operand1: string;
    operand2: string;
    operator: string;
    quantifier: string;
    type: 'rule';
}

export interface EditableRuleSet {
    label: string;
    type: 'ruleSet';
    operator: string;
    rulesOrRuleSets: EditableNode[];
}

export type EditableNode = EditableRule | EditableRuleSet;

export interface EditableSubCheck {
    label: string;
    name: string;
    applicability: EditableNode[];
    rulesOrRuleSets: EditableNode[];
    resultSets: unknown[];
}

export interface EditableResultSet {
    elements: string;
    filter: string;
    label: string;
    name: string;
    type: 'resultSet';
}

export type CheckSection = 'rules' | 'applicability';

const QUANTIFIERS = ['undefined', 'exists', 'all', 'notexists', 'notall'] as const;
const RULE_OPERATORS = [
    'equals',
    'greaterthan',
    'greaterorequals',
    'lessorequals',
    'lessthan',
    'notequals',
] as const;
const SET_OPERATORS = ['and', 'or', 'xor', 'nand'] as const;

export interface RuleInput {
    label: string;
    operand1?: string;
    operand2?: string;
    operator?: string;
    quantifier?: string;
    section?: string;
    parent?: string;
}

export interface RuleSetInput {
    label?: string;
    operator?: string;
    section?: string;
    parent?: string;
}

function fail(message: string): never {
    throw new CheckEditError(message);
}

function requiredText(value: string | undefined, field: string): string {
    const text = value?.trim() ?? '';
    if (!text) fail(`${field} is required.`);
    return text;
}

function oneOf(value: string, allowed: readonly string[], field: string): string {
    const normalized = value.trim().toLowerCase();
    if (!allowed.includes(normalized)) {
        fail(`${field} must be one of: ${allowed.join(', ')}.`);
    }
    return normalized;
}

function sectionOf(value: string | undefined): CheckSection {
    if (value === undefined || value === '' || value === 'rules') return 'rules';
    if (value === 'applicability') return 'applicability';
    fail('section must be "rules" or "applicability".');
}

function sectionList(check: EditableSubCheck, section: CheckSection): EditableNode[] {
    if (section === 'applicability') {
        if (!Array.isArray(check.applicability)) check.applicability = [];
        return check.applicability;
    }
    if (!Array.isArray(check.rulesOrRuleSets)) check.rulesOrRuleSets = [];
    return check.rulesOrRuleSets;
}

function namesOf(items: Array<{ name?: string; label?: string }>, empty: string): string {
    if (!items.length) return empty;
    return items.map(item => item.name || item.label || '(unnamed)').join(', ');
}

export function findSubCheck(checks: EditableSubCheck[], ref: string): EditableSubCheck {
    const needle = requiredText(ref, 'sub_check');
    const matches = checks.filter(check => check.name === needle || check.label === needle);
    if (matches.length === 1) return matches[0];
    if (!matches.length) {
        fail(`Sub check '${needle}' was not found. Existing: ${namesOf(checks, 'none')}.`);
    }
    fail(
        `Sub check '${needle}' matches more than one. Pass its label: ${matches
            .map(check => check.label)
            .join(', ')}.`,
    );
}

export function findResultSet(resultSets: EditableResultSet[], ref: string): EditableResultSet {
    const needle = requiredText(ref, 'result_set');
    const matches = resultSets.filter(
        resultSet => resultSet.name === needle || resultSet.label === needle,
    );
    if (matches.length === 1) return matches[0];
    if (!matches.length) {
        fail(`Result set '${needle}' was not found. Existing: ${namesOf(resultSets, 'none')}.`);
    }
    fail(
        `Result set '${needle}' matches more than one. Pass its label: ${matches
            .map(resultSet => resultSet.label)
            .join(', ')}.`,
    );
}

interface Located {
    item: EditableNode;
    parent: EditableNode[];
    index: number;
}

function walk(list: EditableNode[], visit: (located: Located) => boolean): boolean {
    for (let index = 0; index < list.length; index++) {
        const item = list[index];
        if (visit({ item, parent: list, index })) return true;
        if (item.type === 'ruleSet' && walk(item.rulesOrRuleSets, visit)) return true;
    }
    return false;
}

function findIn(list: EditableNode[], label: string): Located | undefined {
    let found: Located | undefined;
    walk(list, located => {
        if (located.item.label !== label) return false;
        found = located;
        return true;
    });
    return found;
}

function allNodes(checks: EditableSubCheck[]): EditableNode[] {
    return checks.flatMap(check => [
        ...(check.applicability ?? []),
        ...(check.rulesOrRuleSets ?? []),
    ]);
}

function findGlobally(checks: EditableSubCheck[], label: string): Located | undefined {
    for (const check of checks) {
        const found =
            findIn(check.applicability ?? [], label) ?? findIn(check.rulesOrRuleSets ?? [], label);
        if (found) return found;
    }
    return undefined;
}

function assertLabelFree(checks: EditableSubCheck[], label: string) {
    if (findGlobally(checks, label)) {
        fail(`'${label}' is already used by a rule or rule set.`);
    }
}

function insertList(
    check: EditableSubCheck,
    section: CheckSection,
    parent: string | undefined,
): EditableNode[] {
    const roots = sectionList(check, section);
    if (!parent?.trim()) return roots;
    const found = findIn(roots, parent.trim());
    if (!found) fail(`Rule set '${parent.trim()}' was not found in ${section} of '${check.name}'.`);
    if (found.item.type !== 'ruleSet') {
        fail(`'${parent.trim()}' is a rule, not a rule set.`);
    }
    if (!Array.isArray(found.item.rulesOrRuleSets)) found.item.rulesOrRuleSets = [];
    return found.item.rulesOrRuleSets;
}

export function summarizeNode(node: EditableNode): unknown {
    if (node.type === 'rule') {
        return {
            type: 'rule',
            label: node.label,
            quantifier: node.quantifier,
            operator: node.operator,
            operand1: node.operand1,
            operand2: node.operand2,
        };
    }
    return {
        type: 'ruleSet',
        label: node.label,
        operator: node.operator,
        children: node.rulesOrRuleSets.map(summarizeNode),
    };
}

export function summarizeSubCheck(check: EditableSubCheck) {
    return {
        name: check.name,
        label: check.label,
        applicability: (check.applicability ?? []).map(summarizeNode),
        rules: (check.rulesOrRuleSets ?? []).map(summarizeNode),
    };
}

export function summarizeResultSet(resultSet: EditableResultSet) {
    return {
        name: resultSet.name,
        label: resultSet.label,
        elements: resultSet.elements,
        filter: resultSet.filter,
    };
}

export function ruleLabels(checks: EditableSubCheck[]): string[] {
    const labels: string[] = [];
    walk(allNodes(checks), located => {
        if (located.item.type === 'rule') labels.push(located.item.label);
        return false;
    });
    return labels;
}

export function filterTokens(filter: string): string[] {
    return filter
        .split(/\s+(?:AND|OR)\s+/i)
        .map(part => part.replace(/^\s*!/, '').trim())
        .filter(Boolean);
}

export function resultSetWarnings(
    resultSet: EditableResultSet,
    identifiers: string[],
    labels: string[],
): string[] {
    const warnings: string[] = [];
    if (resultSet.elements && identifiers.length && !identifiers.includes(resultSet.elements)) {
        warnings.push(
            `elements '${resultSet.elements}' is not a rule identifier (${identifiers.join(
                ', ',
            )}).`,
        );
    }
    for (const token of filterTokens(resultSet.filter)) {
        if (!labels.includes(token)) {
            warnings.push(`filter refers to '${token}', which is not a rule label.`);
        }
    }
    return warnings;
}

export function upsertSubCheck(
    checks: EditableSubCheck[],
    input: { subCheck?: string; name?: string },
    createId: () => string,
): { created: boolean; subCheck: EditableSubCheck } {
    if (input.subCheck?.trim()) {
        const existing = findSubCheck(checks, input.subCheck);
        if (input.name !== undefined) existing.name = requiredText(input.name, 'name');
        return { created: false, subCheck: existing };
    }
    const name = requiredText(input.name, 'name');
    if (checks.some(check => check.name === name)) {
        fail(`Sub check '${name}' already exists. Pass sub_check to rename it.`);
    }
    const subCheck: EditableSubCheck = {
        applicability: [],
        label: createId(),
        name,
        resultSets: [],
        rulesOrRuleSets: [],
    };
    checks.push(subCheck);
    return { created: true, subCheck };
}

export function removeSubCheck(checks: EditableSubCheck[], ref: string): EditableSubCheck {
    const existing = findSubCheck(checks, ref);
    const index = checks.indexOf(existing);
    checks.splice(index, 1);
    return existing;
}

export function upsertRule(
    checks: EditableSubCheck[],
    input: RuleInput & { subCheck?: string },
): { created: boolean; rule: EditableRule } {
    const label = requiredText(input.label, 'label');
    const existing = findGlobally(checks, label);
    if (existing?.item.type === 'ruleSet') {
        fail(`'${label}' is a rule set. Use upsert_rule_set to change it.`);
    }
    if (existing?.item.type === 'rule') {
        const rule = existing.item;
        const operator =
            input.operator !== undefined
                ? oneOf(input.operator, RULE_OPERATORS, 'operator')
                : undefined;
        const quantifier =
            input.quantifier !== undefined
                ? oneOf(input.quantifier, QUANTIFIERS, 'quantifier')
                : undefined;
        if (input.operand1 !== undefined) rule.operand1 = input.operand1;
        if (input.operand2 !== undefined) rule.operand2 = input.operand2;
        if (operator !== undefined) rule.operator = operator;
        if (quantifier !== undefined) rule.quantifier = quantifier;
        return { created: false, rule };
    }

    const check = findSubCheck(checks, input.subCheck ?? '');
    const rule: EditableRule = {
        type: 'rule',
        label,
        operand1: requiredText(input.operand1, 'operand1'),
        operand2: requiredText(input.operand2, 'operand2'),
        operator: oneOf(input.operator ?? 'equals', RULE_OPERATORS, 'operator'),
        quantifier: oneOf(input.quantifier ?? 'exists', QUANTIFIERS, 'quantifier'),
    };
    assertLabelFree(checks, label);
    insertList(check, sectionOf(input.section), input.parent).push(rule);
    return { created: true, rule };
}

export function removeRule(checks: EditableSubCheck[], label: string): EditableRule {
    const needle = requiredText(label, 'label');
    const existing = findGlobally(checks, needle);
    if (!existing) fail(`Rule '${needle}' was not found.`);
    if (existing.item.type !== 'rule') fail(`'${needle}' is a rule set, not a rule.`);
    existing.parent.splice(existing.index, 1);
    return existing.item;
}

export function upsertRuleSet(
    checks: EditableSubCheck[],
    input: RuleSetInput & { subCheck?: string },
    createId: () => string,
): { created: boolean; ruleSet: EditableRuleSet } {
    const requested = input.label?.trim();
    if (requested) {
        const existing = findGlobally(checks, requested);
        if (existing?.item.type === 'rule') {
            fail(`'${requested}' is a rule. Use upsert_rule to change it.`);
        }
        if (existing?.item.type === 'ruleSet') {
            const operator =
                input.operator !== undefined
                    ? oneOf(input.operator, SET_OPERATORS, 'operator')
                    : undefined;
            if (operator !== undefined) existing.item.operator = operator;
            return { created: false, ruleSet: existing.item };
        }
    }

    const check = findSubCheck(checks, input.subCheck ?? '');
    const label = requested || createId();
    assertLabelFree(checks, label);
    const ruleSet: EditableRuleSet = {
        type: 'ruleSet',
        label,
        operator: oneOf(input.operator ?? 'and', SET_OPERATORS, 'operator'),
        rulesOrRuleSets: [],
    };
    insertList(check, sectionOf(input.section), input.parent).push(ruleSet);
    return { created: true, ruleSet };
}

export function removeRuleSet(checks: EditableSubCheck[], label: string): EditableRuleSet {
    const needle = requiredText(label, 'label');
    const existing = findGlobally(checks, needle);
    if (!existing) fail(`Rule set '${needle}' was not found.`);
    if (existing.item.type !== 'ruleSet') fail(`'${needle}' is a rule, not a rule set.`);
    existing.parent.splice(existing.index, 1);
    return existing.item;
}

export function upsertResultSet(
    resultSets: EditableResultSet[],
    input: { resultSet?: string; name?: string; elements?: string; filter?: string },
    createId: () => string,
): { created: boolean; resultSet: EditableResultSet } {
    if (input.resultSet?.trim()) {
        const existing = findResultSet(resultSets, input.resultSet);
        const name = input.name !== undefined ? requiredText(input.name, 'name') : undefined;
        const elements = input.elements !== undefined ? input.elements.trim() : undefined;
        const filter = input.filter !== undefined ? input.filter.trim() : undefined;
        if (name !== undefined) existing.name = name;
        if (elements !== undefined) existing.elements = elements;
        if (filter !== undefined) existing.filter = filter;
        return { created: false, resultSet: existing };
    }
    const name = requiredText(input.name, 'name');
    if (resultSets.some(resultSet => resultSet.name === name)) {
        fail(`Result set '${name}' already exists. Pass result_set to update it.`);
    }
    const resultSet: EditableResultSet = {
        type: 'resultSet',
        label: createId(),
        name,
        elements: input.elements?.trim() ?? '',
        filter: input.filter?.trim() ?? '',
    };
    resultSets.push(resultSet);
    return { created: true, resultSet };
}

export function removeResultSet(resultSets: EditableResultSet[], ref: string): EditableResultSet {
    const existing = findResultSet(resultSets, ref);
    resultSets.splice(resultSets.indexOf(existing), 1);
    return existing;
}
