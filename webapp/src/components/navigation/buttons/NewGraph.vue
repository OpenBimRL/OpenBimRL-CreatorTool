<template>
    <button class="nav-button" type="button" :disabled="chatBusy" @click="createDocument()">
        <span>New</span>
    </button>
</template>

<script setup lang="ts">
import { createDocument } from '@/modules/documentSession';
import { chatBusy } from '@/modules/aiChat/session';
</script>
