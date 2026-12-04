import { ref } from 'vue';
import { MAX_CONSOLE_CHARS } from './checkResultLimits';

const LAST_CHECK_RESULT_KEY = 'openbimrl.lastCheckResultId';

function readLastCheckResultId(): string | null {
    if (typeof window === 'undefined') return null;
    return window.sessionStorage.getItem(LAST_CHECK_RESULT_KEY);
}

export const checkLoading = ref(false);
export const checkStatusText = ref('Idle');
export const lastCheckResultId = ref<string | null>(readLastCheckResultId());

export function setLastCheckResultId(resultId: string | null) {
    lastCheckResultId.value = resultId;
    if (typeof window === 'undefined') return;
    if (resultId) window.sessionStorage.setItem(LAST_CHECK_RESULT_KEY, resultId);
    else window.sessionStorage.removeItem(LAST_CHECK_RESULT_KEY);
}
export const consoleOpen = ref(false);
export const consoleMinimized = ref(false);
export const consoleText = ref('Ready.\n');

export function appendConsole(message: string) {
    consoleText.value += message;
    if (consoleText.value.length > MAX_CONSOLE_CHARS) {
        consoleText.value = consoleText.value.slice(-MAX_CONSOLE_CHARS);
    }
}

export function clearConsole() {
    consoleText.value = '';
}

export function toggleConsole() {
    consoleOpen.value = !consoleOpen.value;
    if (consoleOpen.value) consoleMinimized.value = false;
}
