import Parser, { buildCurrentSchema } from '@/ParserOpenBIMRL';
import type { GraphJSON } from '@/components/graph/Types';
import { isNode } from '@vue-flow/core';
import { checkGraph as apiCheckGraph } from './apiConnection';
import { clearCheckOutcomes, setCheckOutcomes } from './checkOutcomes';
import { summarizeCheckContent, truncateNodeResult } from './checkResultLimits';
import { appendConsole, checkLoading, checkStatusText, setLastCheckResultId } from './checkSession';
import { updateVisualsGlb } from './visualizer';

let currentCheckController: AbortController | null = null;

function applyPerNodeResults(graph: GraphJSON, content: unknown) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const nodeResults = (content as any)?.nodes as Record<string, unknown> | undefined;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const aggregatedResults = (content as any)?.results as Record<string, unknown> | undefined;
    if (!nodeResults) return;

    graph.elements = graph.elements.map(element => {
        if (!isNode(element)) return element;
        if (element.type === 'visualizeType') {
            return {
                ...element,
                data: {
                    ...element.data,
                    nodeResult: undefined,
                },
            };
        }

        const key = `${element.data.name}${element.id}`;
        let result = nodeResults[key];
        if (result === undefined && element.type === 'ruleIdentifier') {
            const identifierLabel = element.data.label;
            if (identifierLabel) result = aggregatedResults?.[identifierLabel];
        }

        return {
            ...element,
            data: {
                ...element.data,
                nodeResult: truncateNodeResult(result),
            },
        };
    });
}

function applyCheckOutcomes(content: unknown) {
    if (!content || typeof content !== 'object') {
        setCheckOutcomes([], []);
        return;
    }
    const record = content as {
        subChecks?: {
            name: string;
            status: string;
            detail?: string;
            failedRules?: string[];
            failedItems?: string[];
        }[];
        resultSets?: {
            name: string;
            elements?: string;
            filter?: string;
            status: string;
            matched?: number;
            total?: number;
            detail?: string;
            rejected?: string[];
        }[];
    };
    setCheckOutcomes(
        (record.subChecks ?? []).map(item => ({
            name: item.name,
            status: item.status,
            detail: item.detail ?? '',
            failedRules: item.failedRules ?? [],
            failedItems: item.failedItems ?? [],
        })),
        (record.resultSets ?? []).map(item => ({
            name: item.name,
            elements: item.elements ?? '',
            filter: item.filter ?? '',
            status: item.status,
            matched: item.matched ?? 0,
            total: item.total ?? 0,
            detail: item.detail ?? '',
            rejected: item.rejected ?? [],
        })),
    );
}

function clearPerNodeResults(graph: GraphJSON) {
    graph.elements = graph.elements.map(element => {
        if (!isNode(element)) return element;
        return {
            ...element,
            data: {
                ...element.data,
                nodeResult: undefined,
            },
        };
    });
}

export function stopGraphCheck() {
    currentCheckController?.abort();
}

export async function runGraphCheck(graph: GraphJSON, parser: Parser, modelId: string) {
    if (!modelId || checkLoading.value) return;

    const graphString = buildCurrentSchema(parser, graph);

    checkLoading.value = true;
    checkStatusText.value = 'Running check...';
    clearPerNodeResults(graph);
    clearCheckOutcomes();
    currentCheckController = new AbortController();

    try {
        const response = await apiCheckGraph(modelId, graphString, currentCheckController.signal);
        setLastCheckResultId(response.resultId);
        updateVisualsGlb(response.glb);

        if (response.glb && response.glb.byteLength > 0) {
            checkStatusText.value = 'Check complete';
        } else {
            checkStatusText.value = 'Check complete (no visuals)';
        }

        applyPerNodeResults(graph, response.content);
        applyCheckOutcomes(response.content);

        const scriptConsole = (response.content as { console?: string[] } | null)?.console;
        if (scriptConsole && scriptConsole.length > 0) {
            appendConsole(
                `[${new Date().toLocaleTimeString()}] Script output\n${scriptConsole.join(
                    '\n',
                )}\n\n`,
            );
        }

        appendConsole(
            `[${new Date().toLocaleTimeString()}] Check complete\n${summarizeCheckContent(
                response.content,
                response.glb,
            )}\n\n`,
        );
    } catch (error) {
        if ((error as Error).name === 'AbortError') {
            checkStatusText.value = 'Check stopped';
            appendConsole(`[${new Date().toLocaleTimeString()}] Check stopped by user\n\n`);
        } else {
            console.error(error);
            checkStatusText.value = 'Check failed';
            appendConsole(
                `[${new Date().toLocaleTimeString()}] Check failed\n${String(error)}\n\n`,
            );
        }
    } finally {
        checkLoading.value = false;
        currentCheckController = null;
    }
}
