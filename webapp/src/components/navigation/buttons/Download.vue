<!-- eslint-disable vue/multi-word-component-names -->
<template>
    <div class="flex">
        <DropdownButton :modal-items="downloadModalItems">
            <span>Download</span>
        </DropdownButton>
    </div>
</template>

<script setup lang="ts">
import Parser, { buildCurrentSchema } from '@/ParserOpenBIMRL';
import { GraphInject } from '@/components/graph/Types';
import { graphInjectionKey, parserInjectionKey } from '@/keys';
import { activeDocumentLabel, flushActiveGraph } from '@/modules/documentSession';
import { Ref, inject, ref } from 'vue';
import { DropdownButton } from '..';
import type { DropdownProps } from '../Types';

const parser = inject(parserInjectionKey) as Parser;
const { graph } = inject(graphInjectionKey) as GraphInject;

const downloadBase = () => {
    flushActiveGraph();
    return activeDocumentLabel.value.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'graph';
};

const downloadFile = (filedata: string, filename: string) => {
    var element = document.createElement('a');
    element.setAttribute('href', 'data:text/plain;charset=utf-8,' + encodeURIComponent(filedata));
    element.setAttribute('download', filename);

    element.style.display = 'none';
    document.body.appendChild(element);

    element.click();

    document.body.removeChild(element);
};

const downloadModalItems: Ref<DropdownProps> = ref({
    XML: () => {
        const name = downloadBase();
        downloadFile(buildCurrentSchema(parser, graph.value), `${name}.openbimrl`);
    },
    JSON: () => {
        const name = downloadBase();
        downloadFile(JSON.stringify(graph.value), `${name}.json`);
    },
});
</script>

<style scoped></style>
