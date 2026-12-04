<template>
    <div
        class="relative z-30 flex h-10 min-h-10 items-center gap-2 border-b border-slate-200/80 bg-white/90 px-2 backdrop-blur-sm dark:border-slate-800 dark:bg-default-dark/90"
    >
        <div class="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
            <div
                v-for="doc in documentSession.documents"
                :key="doc.id"
                class="flex h-8 max-w-[14rem] shrink-0 items-center rounded-md"
                :class="
                    doc.id === documentSession.activeId
                        ? 'bg-accent/15 text-default-dark dark:text-accent'
                        : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                "
            >
                <input
                    v-if="renamingId === doc.id"
                    :ref="focusRenameInput"
                    v-model="renameDraft"
                    type="text"
                    maxlength="80"
                    aria-label="File name"
                    class="h-7 w-40 rounded border border-accent/40 bg-white px-2 text-sm text-slate-900 outline-none dark:bg-slate-900 dark:text-slate-100"
                    @click.stop
                    @keydown.enter.prevent="commitRename"
                    @keydown.esc.prevent="cancelRename"
                    @blur="commitRename"
                />
                <button
                    v-else
                    type="button"
                    class="min-w-0 truncate px-2 text-left text-sm font-medium"
                    :class="
                        doc.id === documentSession.activeId
                            ? ''
                            : 'hover:text-default-dark dark:hover:text-slate-100'
                    "
                    :title="`${labelForDocument(doc)} — double-click to rename`"
                    :disabled="chatBusy && doc.id !== documentSession.activeId"
                    @click="activateDocument(doc.id)"
                    @dblclick.stop.prevent="beginRename(doc)"
                >
                    {{ labelForDocument(doc) }}
                </button>
                <button
                    type="button"
                    class="mr-1 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-slate-400 hover:bg-slate-200/80 hover:text-slate-700 disabled:opacity-40 dark:hover:bg-slate-700 dark:hover:text-slate-100"
                    :aria-label="`Close ${labelForDocument(doc)}`"
                    :title="
                        chatBusy
                            ? 'Wait for the AI assistant to finish'
                            : `Close ${labelForDocument(doc)}`
                    "
                    :disabled="chatBusy"
                    @click="closeDocument(doc.id)"
                >
                    <XMarkIcon class="h-3.5 w-3.5" />
                </button>
            </div>
            <button
                type="button"
                class="btn-icon !h-7 !w-7 shrink-0"
                title="New file"
                :disabled="chatBusy"
                @click="createDocument()"
            >
                <PlusIcon class="h-4 w-4" />
            </button>
        </div>

        <div class="relative flex shrink-0 items-center gap-1">
            <span
                v-if="versionStatus"
                class="hidden max-w-[14rem] truncate text-xs text-slate-500 sm:inline dark:text-slate-400"
                :title="versionStatus"
            >
                {{ versionStatus }}
            </span>
            <button
                type="button"
                class="btn-ghost !py-1"
                :disabled="saving || chatBusy"
                @click="saveVersion"
            >
                {{ saving ? 'Saving…' : 'Save version' }}
            </button>
            <button
                type="button"
                class="btn-ghost !py-1"
                :class="filesOpen ? 'bg-accent/15 text-default-dark dark:text-accent' : ''"
                @click="toggleFiles"
            >
                Saved
            </button>
            <button
                type="button"
                class="btn-ghost !py-1"
                :class="historyOpen ? 'bg-accent/15 text-default-dark dark:text-accent' : ''"
                @click="toggleHistory"
            >
                History
            </button>
            <div
                v-if="filesOpen"
                class="absolute right-0 top-full z-40 mt-1 w-80 overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-panel dark:border-slate-700 dark:bg-slate-900"
            >
                <div
                    class="border-b border-slate-200/80 px-3 py-2 text-xs font-medium text-slate-500 dark:border-slate-700 dark:text-slate-400"
                >
                    Files saved by the engine
                </div>
                <p v-if="filesError" class="px-3 py-3 text-sm text-red-600 dark:text-red-400">
                    {{ filesError }}
                </p>
                <p v-else-if="filesLoading" class="px-3 py-3 text-sm text-slate-500">
                    Loading saved files…
                </p>
                <p
                    v-else-if="!savedFiles.length"
                    class="px-3 py-3 text-sm text-slate-500 dark:text-slate-400"
                >
                    No files have been saved yet.
                </p>
                <ul v-else class="max-h-72 overflow-y-auto py-1">
                    <li v-for="file in savedFiles" :key="file.documentId">
                        <button
                            type="button"
                            class="flex w-full flex-col items-start gap-0.5 px-3 py-2 text-left hover:bg-slate-50 disabled:opacity-50 dark:hover:bg-slate-800"
                            :disabled="chatBusy"
                            @click="openSaved(file)"
                        >
                            <span
                                class="w-full truncate text-sm text-slate-800 dark:text-slate-100"
                            >
                                {{ file.name }}
                            </span>
                            <span
                                class="w-full truncate text-xs text-slate-500 dark:text-slate-400"
                            >
                                {{ file.commitId.slice(0, 7) }}
                                ·
                                {{ formatWhen(file.committedAt) }}
                                ·
                                {{ file.message }}
                            </span>
                        </button>
                    </li>
                </ul>
            </div>
            <div
                v-if="historyOpen"
                class="absolute right-0 top-full z-40 mt-1 w-80 overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-panel dark:border-slate-700 dark:bg-slate-900"
            >
                <div
                    class="border-b border-slate-200/80 px-3 py-2 text-xs font-medium text-slate-500 dark:border-slate-700 dark:text-slate-400"
                >
                    Versions of {{ activeDocumentLabel }}
                </div>
                <p v-if="historyError" class="px-3 py-3 text-sm text-red-600 dark:text-red-400">
                    {{ historyError }}
                </p>
                <p v-else-if="historyLoading" class="px-3 py-3 text-sm text-slate-500">
                    Loading versions…
                </p>
                <p
                    v-else-if="!versions.length"
                    class="px-3 py-3 text-sm text-slate-500 dark:text-slate-400"
                >
                    No saved versions for this file yet.
                </p>
                <ul v-else class="max-h-72 overflow-y-auto py-1">
                    <li v-for="version in versions" :key="version.commitId">
                        <button
                            type="button"
                            class="flex w-full flex-col items-start gap-0.5 px-3 py-2 text-left hover:bg-slate-50 dark:hover:bg-slate-800"
                            @click="viewVersion(version)"
                        >
                            <span
                                class="w-full truncate text-sm text-slate-800 dark:text-slate-100"
                            >
                                {{ version.message }}
                            </span>
                            <span class="text-xs text-slate-500 dark:text-slate-400">
                                {{ version.commitId.slice(0, 7) }}
                                ·
                                {{ formatWhen(version.committedAt) }}
                            </span>
                        </button>
                    </li>
                </ul>
            </div>
        </div>

        <Dialog ref="versionDialog" @close="onVersionDialogClose">
            <template #title>Version {{ selectedCommit.slice(0, 7) }}</template>
            <template #content>
                <p class="text-sm text-slate-700 dark:text-slate-200">{{ selectedMessage }}</p>
                <pre
                    class="mt-3 max-h-80 overflow-auto whitespace-pre-wrap rounded-lg bg-slate-950 p-3 text-xs leading-relaxed text-slate-100"
                    >{{ versionXml }}</pre
                >
            </template>
            <template #accept_button_text>Open in editor</template>
            <template #reject_button_text>Close</template>
        </Dialog>
    </div>
</template>

<script setup lang="ts">
import Parser, { buildCurrentSchema } from '@/ParserOpenBIMRL';
import type { GraphInject, ParseOptions } from '@/components/graph/Types';
import { Dialog, DialogReturnValue } from '@/components/modals';
import { graphInjectionKey, parserInjectionKey } from '@/keys';
import {
    fetchRequirementVersionXml,
    listRequirementDocuments,
    listRequirementVersions,
    saveRequirementVersion,
    type RequirementDocumentSummary,
    type RequirementVersion,
} from '@/modules/apiConnection';
import { chatBusy } from '@/modules/aiChat/session';
import type { StoredDocument } from '@/modules/documentModel';
import {
    activateDocument,
    activeDocumentId,
    activeDocumentLabel,
    closeDocument,
    createDocument,
    documentSession,
    flushActiveGraph,
    labelForDocument,
    openSavedDocument,
    renameActiveDocument,
    setActiveHeadCommit,
} from '@/modules/documentSession';
import { PlusIcon, XMarkIcon } from '@heroicons/vue/24/outline';
import { inject, ref } from 'vue';
import { xml2js } from 'xml-js';

const { graph, resetGraph } = inject(graphInjectionKey) as GraphInject;
const parser = inject(parserInjectionKey) as Parser;

const parseOptions: ParseOptions = {
    enablePrecalculations: true,
    enableRuleIdentifier: true,
    enableRules: false,
    multiSelectionMode: false,
    renderBackground: true,
};

const saving = ref(false);
const renamingId = ref('');
const renameDraft = ref('');
let renameCommitGuard = false;
const versionStatus = ref('');
const historyOpen = ref(false);
const filesOpen = ref(false);
const filesLoading = ref(false);
const filesError = ref('');
const savedFiles = ref<RequirementDocumentSummary[]>([]);
const historyLoading = ref(false);
const historyError = ref('');
const versions = ref<RequirementVersion[]>([]);
const versionDialog = ref<InstanceType<typeof Dialog> | null>(null);
const versionXml = ref('');
const selectedCommit = ref('');
const selectedMessage = ref('');

const formatWhen = (value: string) => {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return value;
    return date.toLocaleString();
};

const focusRenameInput = (element: unknown) => {
    if (!(element instanceof HTMLInputElement) || document.activeElement === element) return;
    element.focus();
    element.select();
};

const beginRename = (doc: StoredDocument) => {
    if (chatBusy.value) return;
    renamingId.value = doc.id;
    renameDraft.value = labelForDocument(doc);
};

const cancelRename = () => {
    renameCommitGuard = true;
    renamingId.value = '';
    renameDraft.value = '';
};

const commitRename = async () => {
    if (renameCommitGuard) {
        renameCommitGuard = false;
        return;
    }
    const id = renamingId.value;
    if (!id) return;
    const name = renameDraft.value;
    renamingId.value = '';
    if (id !== activeDocumentId.value) {
        const switched = await activateDocument(id);
        if (!switched) return;
    }
    renameActiveDocument(name);
};

const loadFiles = async () => {
    filesError.value = '';
    savedFiles.value = [];
    filesLoading.value = true;
    try {
        savedFiles.value = await listRequirementDocuments();
    } catch (error) {
        const message = error instanceof Error ? error.message : 'Could not load saved files';
        filesError.value =
            message === 'Failed to fetch'
                ? 'Could not reach the OpenBIMRL engine. Check the API connection in Settings.'
                : message;
    } finally {
        filesLoading.value = false;
    }
};

const toggleFiles = () => {
    filesOpen.value = !filesOpen.value;
    historyOpen.value = false;
    if (filesOpen.value) void loadFiles();
};

const openSaved = async (file: RequirementDocumentSummary) => {
    if (chatBusy.value) return;
    versionStatus.value = 'Opening saved file…';
    try {
        const xml = await fetchRequirementVersionXml(file.documentId, file.commitId);
        const parsed = parser.parse(xml2js(xml, { compact: true }), parseOptions);
        const opened = await openSavedDocument(file.documentId, file.name, parsed, file.commitId);
        if (!opened) {
            versionStatus.value = 'Wait for the AI assistant to finish before opening a file.';
            return;
        }
        filesOpen.value = false;
        versionStatus.value = `Opened ${file.name}`;
    } catch (error) {
        versionStatus.value = error instanceof Error ? error.message : 'Could not open that file';
    }
};

const saveVersion = async () => {
    const documentId = activeDocumentId.value;
    if (!documentId || saving.value) return;
    saving.value = true;
    versionStatus.value = 'Saving…';
    try {
        flushActiveGraph();
        const xml = buildCurrentSchema(parser, graph.value);
        const saved = await saveRequirementVersion(documentId, xml);
        setActiveHeadCommit(saved.commitId);
        versionStatus.value = `Saved ${saved.commitId.slice(0, 7)}`;
        if (historyOpen.value) await loadHistory();
    } catch (error) {
        versionStatus.value = error instanceof Error ? error.message : 'Save failed';
    } finally {
        saving.value = false;
    }
};

const loadHistory = async () => {
    const documentId = activeDocumentId.value;
    historyError.value = '';
    versions.value = [];
    if (!documentId) return;
    historyLoading.value = true;
    try {
        versions.value = await listRequirementVersions(documentId);
    } catch (error) {
        const message = error instanceof Error ? error.message : 'Could not load versions';
        historyError.value =
            message === 'Failed to fetch'
                ? 'Could not reach the OpenBIMRL engine. Check the API connection in Settings.'
                : message;
    } finally {
        historyLoading.value = false;
    }
};

const toggleHistory = () => {
    historyOpen.value = !historyOpen.value;
    filesOpen.value = false;
    if (historyOpen.value) void loadHistory();
};

const viewVersion = async (version: RequirementVersion) => {
    const documentId = activeDocumentId.value;
    if (!documentId) return;
    versionStatus.value = 'Loading version…';
    try {
        versionXml.value = await fetchRequirementVersionXml(documentId, version.commitId);
        selectedCommit.value = version.commitId;
        selectedMessage.value = version.message;
        versionStatus.value = '';
        versionDialog.value?.open();
    } catch (error) {
        versionStatus.value =
            error instanceof Error ? error.message : 'Could not load that version';
    }
};

const onVersionDialogClose = () => {
    if (versionDialog.value?.returnValue() !== DialogReturnValue.accept) return;
    if (chatBusy.value) {
        versionStatus.value = 'Wait for the AI assistant to finish before opening a version.';
        return;
    }
    try {
        const parsed = parser.parse(xml2js(versionXml.value, { compact: true }), parseOptions);
        const problem = graph.value.problemDescription;
        if (problem?.trim() && !parsed.problemDescription) parsed.problemDescription = problem;
        resetGraph(parsed);
        versionStatus.value = `Opened ${selectedCommit.value.slice(
            0,
            7,
        )} in the editor. Save version to record it.`;
        historyOpen.value = false;
    } catch (error) {
        versionStatus.value =
            error instanceof Error ? error.message : 'Could not open that version';
    }
};
</script>
