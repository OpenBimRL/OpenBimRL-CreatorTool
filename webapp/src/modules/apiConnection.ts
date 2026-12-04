import { aiChatSettings } from '@/modules/aiChat/settings';
import type { ResultSetOutcome, SubCheckOutcome } from '@/modules/checkOutcomes';
import { ref } from 'vue';

const API_ENDPOINT_STORAGE_KEY = 'openbimrl.apiEndpoint';
const API_ACCESS_TOKEN_STORAGE_KEY = 'openbimrl.apiAccessToken';

const getInitialApiEndpoint = () => {
    if (typeof window === 'undefined') return new URL('http://localhost:8080');
    const stored = window.localStorage.getItem(API_ENDPOINT_STORAGE_KEY);
    if (!stored) return new URL('http://localhost:8080');
    try {
        return new URL(stored);
    } catch {
        return new URL('http://localhost:8080');
    }
};

const getInitialApiAccessToken = () => {
    if (typeof window === 'undefined') return '';
    return window.localStorage.getItem(API_ACCESS_TOKEN_STORAGE_KEY) ?? '';
};

export const apiEndpoint = ref(getInitialApiEndpoint());
export const apiAccessToken = ref(getInitialApiAccessToken());

export function setApiEndpoint(url: URL) {
    apiEndpoint.value = url;
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(API_ENDPOINT_STORAGE_KEY, url.toString());
}

export function setApiAccessToken(token: string) {
    apiAccessToken.value = token;
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(API_ACCESS_TOKEN_STORAGE_KEY, token);
}

function authHeaders(): HeadersInit {
    const token = apiAccessToken.value.trim();
    if (!token) return {};
    return { Authorization: `Bearer ${token}` };
}

interface ApiAnswer<T> {
    status: string;
    content: T;
}

interface Node {
    inputs: Array<unknown>;
    outputs: Array<unknown>;
}

interface CheckResult {
    nodes: { [key: string]: Node };
    results: { [key: string]: unknown };
    checks: string;
    /** Script println / compile messages from the Engine. */
    console?: string[];
    /** Named sub checks. Their status is what passes or fails the check. */
    subChecks?: SubCheckOutcome[];
    /** Named result sets evaluated against their element list and filter. */
    resultSets?: ResultSetOutcome[];
}

export interface ScriptCompileReport {
    nodeId: string;
    scriptName: string;
    ok: boolean;
    reports: string[];
}

export interface ScriptCompileResponse {
    reports: ScriptCompileReport[];
    console: string[];
}

interface CheckSubmission {
    resultId: string;
}

export interface CheckGraphResponse {
    status: string;
    content: CheckResult | Error | null;
    glb: Uint8Array | null;
    resultId: string;
}

export interface ResultReportContext {
    targetType: string;
    targetLabel: string;
    context: string;
}

export interface ResultReportRequest {
    title?: string;
    ruleName?: string;
    contexts: ResultReportContext[];
}

interface ApiFunctionHandle {
    index: string;
    name: string;
}

interface ApiFunctionData {
    name: string;
    icon: string;
    description: string;
    label: string;
    inputs: Array<ApiFunctionHandle>;
    outputs: Array<ApiFunctionHandle>;
    selected: boolean;
}

interface ApiFunctionItem {
    id: string;
    type: string;
    data: ApiFunctionData;
}

export interface ApiFunctionGroup {
    id: string;
    name: string;
    color: string;
    items: Array<ApiFunctionItem>;
}

export interface NativeLibInfo {
    version: string;
    buildDate: string;
    buildCompiler: string;
    gpuOffloadEnabled: boolean;
    gpuOffloadArch: string | null;
}

export interface ApiStatus {
    version: string;
    engineVersion: string;
    nativeLib: NativeLibInfo;
}

type Error = unknown;

export async function checkGraph(
    modelUUID: string,
    graph: string,
    signal?: AbortSignal,
): Promise<CheckGraphResponse> {
    const fd = new FormData();
    fd.append('file', graph);

    const graphUUID = (await postApi<string>('/graph', fd, signal)).content;

    const checkResponse = await postJson<CheckSubmission>(
        `/check/${modelUUID}`,
        { graphIds: [graphUUID] },
        signal,
    );

    const resultId = checkResponse.content.resultId;
    const json = await getApi<CheckResult | Error | null>(`/results/${resultId}/json`, signal);

    let glb: Uint8Array | null = null;
    try {
        glb = await getApiBinary(`/results/${resultId}/visuals`, signal);
    } catch {
        glb = null;
    }

    return {
        status: json.status,
        content: json.content,
        glb,
        resultId,
    };
}

export async function downloadResultReport(
    resultId: string,
    body: ResultReportRequest,
    signal?: AbortSignal,
): Promise<Blob> {
    const response = await fetch(new URL(`/results/${resultId}/report`, apiEndpoint.value), {
        method: 'POST',
        headers: {
            ...authHeaders(),
            'Content-Type': 'application/json',
            Accept: 'application/pdf',
        },
        body: JSON.stringify(body),
        signal,
    });
    if (!response.ok) {
        let message = response.statusText || 'Report failed';
        try {
            const data = (await response.json()) as { status?: string };
            if (data.status) message = data.status;
        } catch {
            /* response was not JSON */
        }
        throw new Error(message);
    }
    return await response.blob();
}

export async function isConnected(): Promise<boolean> {
    try {
        const response = await getApi<boolean>('/connection');
        return response.content;
    } catch (e) {
        console.error(e);
        return false;
    }
}

export async function addModel(file: File): Promise<ApiAnswer<string>> {
    const fd = new FormData();

    fd.append('file', file);
    const response = await postApi<string>('/model', fd);

    return response;
}

export async function getModel(id: string): Promise<Uint8Array> {
    return await getApiBinary('/model/' + id);
}

export async function getModels(): Promise<Map<string, string>> {
    try {
        const response = await getApi<{ [key: string]: string }>('/models');
        return new Map(Object.entries(response.content));
    } catch (e) {
        console.error(e);
        return new Map();
    }
}

export async function deleteModel(id: string): Promise<ApiAnswer<boolean | null>> {
    return await deleteApi<boolean | null>('/model/' + id);
}

export async function getFunctions(): Promise<Array<ApiFunctionGroup>> {
    const response = await getApi<Array<ApiFunctionGroup>>('/functions');
    return response.content;
}

/** Compile-only Kotlin Code nodes in a graph XML string. */
export async function compileScripts(
    graphXml: string,
    signal?: AbortSignal,
): Promise<ScriptCompileResponse> {
    const fd = new FormData();
    fd.append('file', graphXml);
    const response = await postApi<ScriptCompileResponse>('/script/compile', fd, signal);
    if (!response.content) {
        throw new Error(response.status || 'Script compile failed');
    }
    return response.content;
}

export interface RequirementVersion {
    documentId: string;
    commitId: string;
    message: string;
    committedAt: string;
}

export interface RequirementDocumentSummary {
    documentId: string;
    name: string;
    commitId: string;
    message: string;
    committedAt: string;
}

function optionalAiHeaders(): Record<string, string> {
    try {
        const apiKey = aiChatSettings.apiKey.trim();
        const model = aiChatSettings.model.trim();
        const baseUrl = aiChatSettings.baseUrl.trim().replace(/\/+$/, '');
        if (!apiKey || !model || !baseUrl) return {};
        const parsed = new URL(baseUrl);
        if (parsed.protocol !== 'https:') return {};
        return {
            'X-AI-Api-Key': apiKey,
            'X-AI-Base-Url': baseUrl,
            'X-AI-Model': model,
        };
    } catch {
        return {};
    }
}

async function readApiError(response: Response): Promise<string> {
    const text = await response.text();
    if (!text) return response.statusText || 'Request failed';
    try {
        const data = JSON.parse(text) as { status?: string };
        if (data.status && data.status !== 'ok') return data.status;
    } catch {
        /* body was XML or plain text */
    }
    return response.statusText || 'Request failed';
}

/** Saves the active OpenBIMRL XML and returns the Git commit created for it. */
export async function saveRequirementVersion(
    documentId: string,
    xml: string,
): Promise<RequirementVersion> {
    let response: Response;
    try {
        response = await fetch(
            new URL(`/requirements/${encodeURIComponent(documentId)}`, apiEndpoint.value),
            {
                method: 'POST',
                headers: {
                    ...authHeaders(),
                    ...optionalAiHeaders(),
                    'Content-Type': 'application/xml',
                    Accept: 'application/json',
                },
                body: xml,
            },
        );
    } catch {
        throw new Error('Failed to fetch');
    }
    if (!response.ok) throw new Error(await readApiError(response));
    const data = (await response.json()) as ApiAnswer<RequirementVersion | null>;
    if (!data.content) throw new Error(data.status || 'Save failed');
    return data.content;
}

/** Every requirements file stored by the engine, newest save first. */
export async function listRequirementDocuments(): Promise<RequirementDocumentSummary[]> {
    let response: Response;
    try {
        response = await fetch(new URL('/requirements', apiEndpoint.value), {
            headers: { ...authHeaders(), Accept: 'application/json' },
        });
    } catch {
        throw new Error('Failed to fetch');
    }
    if (!response.ok) throw new Error(await readApiError(response));
    const data = (await response.json()) as ApiAnswer<RequirementDocumentSummary[] | null>;
    return data.content ?? [];
}

export async function listRequirementVersions(documentId: string): Promise<RequirementVersion[]> {
    let response: Response;
    try {
        response = await fetch(
            new URL(`/requirements/${encodeURIComponent(documentId)}/versions`, apiEndpoint.value),
            {
                headers: { ...authHeaders(), Accept: 'application/json' },
            },
        );
    } catch {
        throw new Error('Failed to fetch');
    }
    if (response.status === 404) return [];
    if (!response.ok) throw new Error(await readApiError(response));
    const data = (await response.json()) as ApiAnswer<RequirementVersion[] | null>;
    return data.content ?? [];
}

export async function fetchRequirementVersionXml(
    documentId: string,
    commitId: string,
): Promise<string> {
    let response: Response;
    try {
        response = await fetch(
            new URL(
                `/requirements/${encodeURIComponent(documentId)}/versions/${encodeURIComponent(
                    commitId,
                )}`,
                apiEndpoint.value,
            ),
            {
                headers: { ...authHeaders(), Accept: 'application/xml, application/json' },
            },
        );
    } catch {
        throw new Error('Failed to fetch');
    }
    if (!response.ok) throw new Error(await readApiError(response));
    return await response.text();
}

export async function getStatus(): Promise<ApiStatus> {
    const response = await getApi<ApiStatus>('/status');
    return response.content;
}

async function postJson<T>(
    path: string,
    body: unknown,
    signal?: AbortSignal,
): Promise<ApiAnswer<T>> {
    const response = await fetch(new URL(path, apiEndpoint.value), {
        method: 'POST',
        headers: {
            ...authHeaders(),
            'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
        signal,
    });
    if (!response.ok) throw new Error(response.statusText);

    const data = await (response.json() as Promise<ApiAnswer<T>>);
    return data;
}

async function getApi<T>(path: string, signal?: AbortSignal): Promise<ApiAnswer<T>> {
    const response = await fetch(new URL(path, apiEndpoint.value), {
        headers: authHeaders(),
        signal,
    });
    if (!response.ok) throw new Error(response.statusText);

    const data = await (response.json() as Promise<ApiAnswer<T>>);
    return data;
}

async function getApiBinary(path: string, signal?: AbortSignal): Promise<Uint8Array> {
    const response = await fetch(new URL(path, apiEndpoint.value), {
        headers: authHeaders(),
        signal,
    });
    if (!response.ok) throw new Error(response.statusText);

    const buffer = await response.arrayBuffer();
    return new Uint8Array(buffer);
}

async function postApi<T>(
    path: string,
    params: FormData,
    signal?: AbortSignal,
): Promise<ApiAnswer<T>> {
    const response = await fetch(new URL(path, apiEndpoint.value), {
        method: 'POST',
        headers: authHeaders(),
        body: params,
        signal,
    });
    if (!response.ok) throw new Error(response.statusText);

    const data = await (response.json() as Promise<ApiAnswer<T>>);
    return data;
}

async function deleteApi<T>(path: string, signal?: AbortSignal): Promise<ApiAnswer<T>> {
    const response = await fetch(new URL(path, apiEndpoint.value), {
        method: 'DELETE',
        headers: authHeaders(),
        signal,
    });
    if (!response.ok) throw new Error(response.statusText);

    const data = await (response.json() as Promise<ApiAnswer<T>>);
    return data;
}
