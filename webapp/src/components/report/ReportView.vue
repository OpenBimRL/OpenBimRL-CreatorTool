<!-- eslint-disable vue/multi-word-component-names -->
<template>
    <div class="flex h-full min-h-0 flex-col overflow-y-auto">
        <header
            class="sticky top-0 z-10 shrink-0 border-b border-slate-200/80 bg-surface-muted/95 px-6 py-5 backdrop-blur-md dark:border-slate-800 dark:bg-default-darkest/95"
        >
            <h1 class="text-xl font-semibold text-default-dark dark:text-slate-100">Report</h1>
            <p class="mt-1 max-w-3xl text-sm text-slate-500 dark:text-slate-400">
                Load the general problem description, add context to a rule identifier, rule set, or
                sub check, then export the latest check as a PDF.
            </p>
        </header>

        <div class="mx-auto flex w-full max-w-6xl flex-col gap-5 px-6 py-6">
            <section class="card !p-5">
                <h2 class="text-sm font-semibold text-default-dark dark:text-slate-100">
                    Problem description
                </h2>
                <p class="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                    A NISO STS XML document, for example a guideline. It stays with this graph in
                    the browser and is shown with the NIST STS Viewer. The assistant can read it and
                    cannot change it.
                </p>

                <div
                    v-if="problemSummary?.ok"
                    class="mt-4 rounded-lg border border-slate-200/80 bg-slate-50/80 p-3 dark:border-slate-700 dark:bg-slate-800/40"
                >
                    <p class="text-sm font-medium text-default-dark dark:text-slate-100">
                        {{ problemSummary.title || 'Untitled document' }}
                    </p>
                    <p class="mt-1 text-xs text-slate-500 dark:text-slate-400">
                        {{ problemSummary.reference || 'No document reference' }}
                        · {{ problemSummary.sections.length }}
                        {{ problemSummary.sections.length === 1 ? 'section' : 'sections' }}
                    </p>
                </div>
                <p
                    v-else-if="problemSummary && !problemSummary.ok"
                    class="mt-4 text-sm text-red-600 dark:text-red-400"
                >
                    {{ problemSummary.error }}
                </p>
                <p v-else class="mt-4 text-sm text-slate-600 dark:text-slate-300">
                    No problem description is loaded.
                </p>

                <div class="mt-4 flex flex-wrap items-center gap-2">
                    <input
                        ref="problemFile"
                        type="file"
                        accept=".xml,text/xml,application/xml"
                        class="hidden"
                        @change="onProblemFile"
                    />
                    <button type="button" class="btn-primary" @click="problemFile?.click()">
                        Load NISO STS
                    </button>
                    <button
                        v-if="graph.problemDescription"
                        type="button"
                        class="btn-ghost"
                        @click="clearProblemDescription"
                    >
                        Clear
                    </button>
                </div>
                <p v-if="problemError" class="mt-3 text-sm text-red-600 dark:text-red-400">
                    {{ problemError }}
                </p>
                <p v-if="viewerLoading" class="mt-3 text-sm text-slate-500 dark:text-slate-400">
                    Rendering the document…
                </p>
                <p v-if="viewerError" class="mt-3 text-sm text-red-600 dark:text-red-400">
                    {{ viewerError }}
                </p>
                <iframe
                    v-if="viewerHtml"
                    class="mt-4 h-[70vh] w-full rounded-lg border border-slate-200 bg-white"
                    sandbox="allow-same-origin"
                    :srcdoc="viewerHtml"
                    title="Problem description"
                />
                <p v-if="viewerHtml" class="mt-2 text-xs text-slate-500 dark:text-slate-400">
                    Rendered in the browser with the NIST STS Viewer (XSLT Blender).
                </p>
            </section>

            <section class="card !p-5">
                <h2 class="text-sm font-semibold text-default-dark dark:text-slate-100">Context</h2>
                <p class="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                    The note is stored in this browser and included when the result report is
                    created. Choosing the same item again updates its context.
                </p>

                <div class="mt-4 space-y-4">
                    <SelectField :model-value="kind" @update:model-value="onKindChange">
                        <span>Applies to</span>
                        <template #options>
                            <option value="ruleIdentifier">Rule Identifier</option>
                            <option value="ruleSet">Rule Set</option>
                            <option value="subCheck">Sub Check</option>
                        </template>
                    </SelectField>

                    <SelectField
                        v-if="options.length > 0"
                        :model-value="selectedKey"
                        @update:model-value="onTargetChange"
                    >
                        <span>{{ targetKindLabel(kind) }}</span>
                        <template #options>
                            <option v-for="option in options" :key="option.key" :value="option.key">
                                {{ formatTargetOption(option) }}
                            </option>
                        </template>
                    </SelectField>
                    <p
                        v-else
                        class="rounded-lg border border-dashed border-slate-300 px-3 py-2.5 text-xs text-slate-500 dark:border-slate-600 dark:text-slate-400"
                    >
                        This graph has no {{ targetKindLabel(kind).toLowerCase() }} yet.
                    </p>

                    <label class="block">
                        <span
                            class="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300"
                        >
                            Context
                        </span>
                        <textarea
                            v-model="draftContext"
                            rows="4"
                            maxlength="4000"
                            placeholder="Explain how this item should be read in the report…"
                            class="w-full resize-y rounded-lg border border-slate-300/80 bg-white px-3 py-2 text-sm text-slate-900 shadow-soft placeholder:text-slate-400 focus-visible:border-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/20 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500"
                        />
                    </label>

                    <div class="flex flex-wrap items-center gap-2">
                        <button
                            type="button"
                            class="btn-primary"
                            :disabled="!canSaveContext"
                            @click="saveContext"
                        >
                            {{ updating ? 'Update context' : 'Add context' }}
                        </button>
                        <span class="text-xs text-slate-500 dark:text-slate-400">
                            {{ reportContexts.length }}
                            {{ reportContexts.length === 1 ? 'note' : 'notes' }}
                        </span>
                    </div>
                </div>

                <ul v-if="reportContexts.length" class="mt-5 space-y-2">
                    <li
                        v-for="entry in reportContexts"
                        :key="entry.targetKey"
                        class="rounded-lg border border-slate-200/80 bg-slate-50/80 p-3 dark:border-slate-700 dark:bg-slate-800/40"
                    >
                        <div class="flex items-start justify-between gap-3">
                            <div class="min-w-0">
                                <span class="badge-neutral">{{
                                    targetKindLabel(entry.targetKind)
                                }}</span>
                                <p
                                    class="mt-1.5 truncate text-sm font-medium text-default-dark dark:text-slate-100"
                                >
                                    {{ entry.targetLabel }}
                                </p>
                                <p
                                    class="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-slate-600 dark:text-slate-300"
                                >
                                    {{ entry.context }}
                                </p>
                            </div>
                            <div class="flex shrink-0 gap-1">
                                <button
                                    type="button"
                                    class="btn-ghost !px-2 !py-1"
                                    @click="edit(entry)"
                                >
                                    Edit
                                </button>
                                <button
                                    type="button"
                                    class="btn-ghost !px-2 !py-1 text-red-600 dark:text-red-400"
                                    @click="removeReportContext(entry.targetKey)"
                                >
                                    Remove
                                </button>
                            </div>
                        </div>
                    </li>
                </ul>
            </section>

            <section class="card !p-5">
                <h2 class="text-sm font-semibold text-default-dark dark:text-slate-100">
                    Result report
                </h2>
                <p class="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                    Creates a PDF of the most recent check in this browser session. Pass and fail
                    come from each sub check and result set, and those outcomes are listed in the
                    report. The engine renders it with JasperReports and the Informatik im Bauwesen
                    logo.
                </p>

                <p class="mt-3 text-sm text-slate-600 dark:text-slate-300">
                    <template v-if="lastCheckResultId">
                        <template v-if="checkStatusText === 'Idle'">
                            A check result from this browser session is ready to export.
                        </template>
                        <template v-else>Latest check: {{ checkStatusText }}</template>
                    </template>
                    <template v-else>
                        Run a check on the graph or in the model viewer before creating a report.
                    </template>
                </p>

                <div class="mt-4 flex flex-wrap items-center gap-3">
                    <button
                        type="button"
                        class="btn-primary"
                        :disabled="!canExport"
                        @click="createReport"
                    >
                        {{ exporting ? 'Creating report...' : 'Create Result Report' }}
                    </button>
                </div>

                <p v-if="exportError" class="mt-3 text-sm text-red-600 dark:text-red-400">
                    {{ exportError }}
                </p>
                <p
                    v-else-if="exportMessage"
                    class="mt-3 text-sm text-emerald-700 dark:text-emerald-300"
                >
                    {{ exportMessage }}
                </p>
            </section>
        </div>
    </div>
</template>

<script setup lang="ts">
import SelectField from '@/components/SelectField.vue';
import type { GraphInject } from '@/components/graph/Types';
import { graphInjectionKey } from '@/keys';
import { downloadResultReport } from '@/modules/apiConnection';
import { checkLoading, checkStatusText, lastCheckResultId } from '@/modules/checkSession';
import {
    removeReportContext,
    reportContexts,
    upsertReportContext,
    type ReportContextEntry,
    type ReportContextTargetKind,
} from '@/modules/reportContext';
import { readNisoDocument } from '@/modules/nisoSts';
import { collectReportTargets, formatTargetOption, targetKindLabel } from '@/modules/reportTargets';
import { renderStsHtml } from '@/modules/stsViewer';
import { computed, inject, ref, watch } from 'vue';

const { graph } = inject(graphInjectionKey) as GraphInject;

const kind = ref<ReportContextTargetKind>('ruleIdentifier');
const selectedKey = ref('');
const draftContext = ref('');
const problemFile = ref<HTMLInputElement | null>(null);
const problemError = ref('');
const viewerHtml = ref('');
const viewerError = ref('');
const viewerLoading = ref(false);
let viewerGeneration = 0;

const problemSummary = computed(() => {
    const xml = graph.value.problemDescription?.trim();
    if (!xml) return null;
    try {
        const document = readNisoDocument(xml);
        return {
            ok: true as const,
            title: document.title,
            reference: document.reference,
            sections: document.sections,
        };
    } catch (error) {
        return {
            ok: false as const,
            error: error instanceof Error ? error.message : String(error),
        };
    }
});

function onProblemFile(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
        const text = String(reader.result ?? '');
        try {
            readNisoDocument(text);
            graph.value.problemDescription = text;
            problemError.value = '';
        } catch (error) {
            problemError.value = error instanceof Error ? error.message : String(error);
        }
    };
    reader.onerror = () => {
        problemError.value = 'The file could not be read.';
    };
    reader.readAsText(file);
}

function clearProblemDescription() {
    delete graph.value.problemDescription;
    problemError.value = '';
}

watch(
    () => graph.value,
    () => {
        const list = collectReportTargets(graph.value)[kind.value];
        selectedKey.value = list[0]?.key ?? '';
        syncDraft();
    },
);

watch(
    () => graph.value.problemDescription,
    xml => {
        void renderProblem(xml);
    },
    { immediate: true },
);

async function renderProblem(xml: string | undefined) {
    const generation = ++viewerGeneration;
    viewerError.value = '';
    if (!xml?.trim()) {
        viewerHtml.value = '';
        viewerLoading.value = false;
        return;
    }
    viewerLoading.value = true;
    try {
        const html = await renderStsHtml(xml);
        if (generation !== viewerGeneration) return;
        viewerHtml.value = html;
    } catch (error) {
        if (generation !== viewerGeneration) return;
        viewerHtml.value = '';
        viewerError.value = error instanceof Error ? error.message : String(error);
    } finally {
        if (generation === viewerGeneration) viewerLoading.value = false;
    }
}
const exporting = ref(false);
const exportError = ref('');
const exportMessage = ref('');

const targets = computed(() => collectReportTargets(graph.value));

const options = computed(() => {
    const list = targets.value[kind.value];
    if (selectedKey.value && !list.some(option => option.key === selectedKey.value)) {
        const existing = reportContexts.value.find(
            entry => entry.targetKey === selectedKey.value && entry.targetKind === kind.value,
        );
        if (existing) {
            return [
                {
                    key: existing.targetKey,
                    label: existing.targetLabel,
                    hint: 'Not in the current graph',
                },
                ...list,
            ];
        }
    }
    return list;
});

const updating = computed(() =>
    reportContexts.value.some(entry => entry.targetKey === selectedKey.value),
);

const canSaveContext = computed(
    () => Boolean(selectedKey.value) && draftContext.value.trim().length > 0,
);

const canExport = computed(
    () => Boolean(lastCheckResultId.value) && !exporting.value && !checkLoading.value,
);

function syncDraft() {
    const existing = reportContexts.value.find(entry => entry.targetKey === selectedKey.value);
    draftContext.value = existing?.context ?? '';
}

watch(
    options,
    list => {
        if (!list.some(option => option.key === selectedKey.value)) {
            selectedKey.value = list[0]?.key ?? '';
            syncDraft();
        }
    },
    { immediate: true },
);

function onKindChange(value: string) {
    kind.value = value as ReportContextTargetKind;
    const list = targets.value[kind.value];
    selectedKey.value = list[0]?.key ?? '';
    syncDraft();
}

function onTargetChange(value: string) {
    selectedKey.value = value;
    syncDraft();
}

function saveContext() {
    const option = options.value.find(item => item.key === selectedKey.value);
    if (!option || !draftContext.value.trim()) return;
    upsertReportContext({
        targetKind: kind.value,
        targetKey: option.key,
        targetLabel: formatTargetOption(option),
        context: draftContext.value.trim(),
    });
}

function edit(entry: ReportContextEntry) {
    kind.value = entry.targetKind;
    selectedKey.value = entry.targetKey;
    draftContext.value = entry.context;
}

async function createReport() {
    const resultId = lastCheckResultId.value;
    if (!resultId || exporting.value) return;

    exportError.value = '';
    exportMessage.value = '';
    exporting.value = true;
    try {
        const blob = await downloadResultReport(resultId, {
            title: 'OpenBIMRL Result Report',
            ruleName: graph.value.ruleName?.trim() || undefined,
            contexts: reportContexts.value.map(entry => ({
                targetType: targetKindLabel(entry.targetKind),
                targetLabel: entry.targetLabel,
                context: entry.context,
            })),
        });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = 'openbimrl-result-report.pdf';
        link.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
        exportMessage.value = 'Report downloaded.';
    } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        exportError.value =
            message === 'Failed to fetch'
                ? 'Could not reach the OpenBIMRL engine. Check the API connection in Settings.'
                : message;
    } finally {
        exporting.value = false;
    }
}
</script>
