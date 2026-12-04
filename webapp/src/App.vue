<template>
    <div
        v-if="anyPanelOpen"
        class="fixed inset-0 z-40 bg-slate-900/20 backdrop-blur-[1px] dark:bg-black/40"
        :class="{ 'pointer-events-none': isNodeLibOpen }"
        @click="closeAllPanels()"
    />
    <Help
        :inert="!modals[Panels.Help]"
        :class="{ 'translate-x-full pointer-events-none': !modals[Panels.Help] }"
        class="transition-transform duration-300 ease-out"
        @close="toggleSidePanel(Panels.Help, false)"
    />
    <GraphNodeMenu
        :inert="!modals[Panels.NodeLib]"
        :class="{ 'translate-x-full pointer-events-none': !modals[Panels.NodeLib] }"
        class="transition-transform duration-300 ease-out"
    />
    <main class="grid h-screen overflow-hidden">
        <SideNavigation style="grid-area: side" />
        <TopNavigation
            style="grid-area: nav"
            @showHelp="toggleSidePanel(Panels.Help)"
            @showNodeLib="toggleSidePanel(Panels.NodeLib)"
        />
        <FileTabBar style="grid-area: tabs" />
        <RouterView
            style="grid-area: main"
            class="min-h-0 overflow-hidden bg-surface-muted dark:bg-default-darkest"
            @click="closeAllPanels()"
        />
        <AiChatPanel style="grid-area: chat" />
    </main>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { AiChatPanel, GraphNodeMenu, SideNavigation, TopNavigation } from './components';
import FileTabBar from './components/navigation/FileTabBar.vue';
import { Help } from './components/side_panels';

enum Panels {
    Help,
    NodeLib,
    SideOverlay,
}

const modals = ref<{ [key in Panels]?: boolean }>({});

modals.value[Panels.Help] = false;
modals.value[Panels.NodeLib] = false;

const anyPanelOpen = computed(() => Object.values(modals.value).some(Boolean));
const isNodeLibOpen = computed(() => Boolean(modals.value[Panels.NodeLib]));

const toggleSidePanel = (panelName: Panels, state?: boolean) => {
    const oldState = modals.value[panelName];
    closeAllPanels();

    modals.value[panelName] = state ?? !oldState;
};

const closeAllPanels = () => {
    for (const [, index] of Object.entries(Panels)) modals.value[index as Panels] = false;
};
</script>

<style scoped>
main {
    grid-template-columns: auto minmax(0, 1fr) auto;
    grid-template-rows: auto auto minmax(0, 1fr);
    grid-template-areas:
        'side nav chat'
        'side tabs chat'
        'side main chat';
}
</style>
