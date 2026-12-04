<!-- eslint-disable vue/multi-word-component-names -->
<template>
    <div class="flex">
        <input
            class="hidden"
            type="file"
            ref="uploadXMLInput"
            accept=".openbimrl,.xml,application/xml,text/xml"
            @change="onXMLUpload"
        />
        <input
            class="hidden"
            type="file"
            ref="uploadJSONInput"
            accept="application/json"
            @change="onJSONUpload"
        />
        <DropdownButton :modal-items="uploadModalItems">
            <span>Upload</span>
        </DropdownButton>
    </div>
</template>

<script setup lang="ts">
import Parser from '@/ParserOpenBIMRL';
import { chatBusy } from '@/modules/aiChat/session';
import { createDocument } from '@/modules/documentSession';
import { ref } from 'vue';
import { xml2js } from 'xml-js';
import { DropdownButton } from '..';
import type { ParseOptions } from '../../graph/Types';
import { DropdownProps } from '../Types';

const readUpload = async (
    input: HTMLInputElement | null,
): Promise<{ name: string; text: string }> => {
    const file = input?.files?.[0];
    if (!file) return Promise.reject('no files inserted');
    const text = await file.text();
    if (input) input.value = '';
    return { name: file.name, text };
};

const openUploaded = (name: string, graph: Parameters<typeof createDocument>[1]) => {
    const base = name.replace(/\.[^.]+$/, '').trim() || 'Uploaded';
    const label = graph?.ruleName?.trim() || base;
    // Upload opens a new tab. The file that was active stays open.
    void createDocument(label, graph);
};

const parser = new Parser();
const parseOptions: ParseOptions = {
    enablePrecalculations: true,
    enableRuleIdentifier: true,
    enableRules: false,
    multiSelectionMode: false,
    renderBackground: true,
};

const uploadXMLInput = ref<HTMLInputElement | null>(null);
const onXMLUpload = () => {
    if (chatBusy.value) return;
    readUpload(uploadXMLInput.value)
        .then(({ name, text }) => {
            openUploaded(name, parser.parse(xml2js(text, { compact: true }), parseOptions));
        })
        .catch(error => {
            if (error === 'no files inserted') return;
            window.alert(error instanceof Error ? error.message : 'The file could not be read.');
        });
};

const uploadJSONInput = ref<HTMLInputElement | null>(null);
const onJSONUpload = () => {
    if (chatBusy.value) return;
    readUpload(uploadJSONInput.value)
        .then(({ name, text }) => openUploaded(name, JSON.parse(text)))
        .catch(error => {
            if (error === 'no files inserted') return;
            window.alert(error instanceof Error ? error.message : 'The file could not be read.');
        });
};

const uploadModalItems: DropdownProps = {
    XML: () => uploadXMLInput.value?.click(),
    JSON: () => uploadJSONInput.value?.click(),
};
</script>

<style scoped></style>
