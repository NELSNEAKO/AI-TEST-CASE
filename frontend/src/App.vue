<script setup>
import { ref } from 'vue';
import axios from 'axios';
import { indexCodebase, indexImportedFiles, indexGithubRepo, generateTestCases } from './services/api';
import { exportTestCasesToCsv } from './utils/csvExport';

const ticket = ref('');
const testCases = ref([]);
const isIndexing = ref(false);
const isGenerating = ref(false);
const statusMessage = ref('');
const statusType = ref('');
const fileInputRef = ref(null);
const githubRepoUrl = ref('');
const githubBranch = ref('main');
const BATCH_SIZE = 40;

const TABLE_COLUMNS = [
  { key: 'ticket_id', label: 'Ticket ID' },
  { key: 'feature', label: 'Feature' },
  { key: 'test_scenario', label: 'Test Scenario' },
  { key: 'preconditions', label: 'Preconditions' },
  { key: 'test_steps', label: 'Test Steps' },
  { key: 'test_data', label: 'Test Data' },
  { key: 'expected_result', label: 'Expected Result' },
  { key: 'priority', label: 'Priority' },
  { key: 'status', label: 'Status' },
];

function setStatus(message, type = 'info') {
  statusMessage.value = message;
  statusType.value = type;
}

function normalizeTestCaseRow(row, index) {
  return {
    ticket_id: row?.ticket_id ?? `TC-${index + 1}`,
    feature: row?.feature ?? '',
    test_scenario: row?.test_scenario ?? '',
    preconditions: row?.preconditions ?? '',
    test_steps: Array.isArray(row?.test_steps)
      ? row.test_steps.join(' | ')
      : (row?.test_steps ?? ''),
    test_data: row?.test_data ?? '',
    expected_result: row?.expected_result ?? '',
    priority: row?.priority ?? 'Medium',
    status: row?.status ?? 'Draft',
  };
}

function parseGeneratedTestCases(payload) {
  if (!payload) return [];
  if (Array.isArray(payload)) return payload.map(normalizeTestCaseRow);

  if (typeof payload === 'string') {
    try {
      const parsed = JSON.parse(payload);
      if (Array.isArray(parsed)) return parsed.map(normalizeTestCaseRow);
    } catch {
      return [];
    }
  }

  return [];
}

async function handleIndexCodebase() {
  setStatus('');
  isIndexing.value = true;

  try {
    const result = await indexCodebase();
    setStatus(
      `Index successful. Files: ${result.indexedFiles ?? 0}, Chunks: ${result.indexedChunks ?? 0}`,
      'success'
    );
  } catch (error) {
    const message =
      error?.response?.data?.error ||
      error?.message ||
      'Indexing failed. Please check backend and Ollama connection.';
    setStatus(message, 'error');
  } finally {
    isIndexing.value = false;
  }
}

function handleOpenFolderPicker() {
  if (isIndexing.value) return;
  fileInputRef.value?.click();
}

async function handleFolderSelected(event) {
  const selected = Array.from(event.target.files || []);
  if (!selected.length) return;

  const blockedDirPattern = /(^|\/)(node_modules|dist|build|\.git|coverage)(\/|$)/i;
  const hiddenDirPattern = /(^|\/)\.[^/]+(\/|$)/;

  const allowed = selected.filter((file) => {
    const rel = file.webkitRelativePath || file.name;
    const isCodeFile = /\.(js|ts|vue)$/i.test(rel);
    const isBlockedDir = blockedDirPattern.test(rel);
    const isHiddenDir = hiddenDirPattern.test(rel);
    return isCodeFile && !isBlockedDir && !isHiddenDir;
  });

  if (!allowed.length) {
    setStatus('No .js, .ts, or .vue files found in selected folder.', 'error');
    return;
  }

  setStatus('');
  isIndexing.value = true;

  try {
    let totalFiles = 0;
    let totalChunks = 0;
    const totalBatches = Math.ceil(allowed.length / BATCH_SIZE);

    for (let i = 0; i < allowed.length; i += BATCH_SIZE) {
      const batchNumber = Math.floor(i / BATCH_SIZE) + 1;
      setStatus(`Uploading batch ${batchNumber}/${totalBatches}...`, 'success');

      const batch = allowed.slice(i, i + BATCH_SIZE);
      const payload = await Promise.all(
        batch.map(async (file) => ({
          relativePath: file.webkitRelativePath || file.name,
          content: await file.text(),
        }))
      );

      const mode = batchNumber === 1 ? 'replace' : 'append';
      const result = await indexImportedFiles(payload, mode);
      totalFiles += result.indexedFiles ?? 0;
      totalChunks = result.indexedChunks ?? totalChunks;
    }

    setStatus(
      `Imported index successful. Files: ${totalFiles}, Chunks: ${totalChunks}`,
      'success'
    );
  } catch (error) {
    const message =
      error?.response?.data?.error ||
      error?.message ||
      'Import indexing failed. Please check backend and Ollama connection.';
    setStatus(message, 'error');
  } finally {
    isIndexing.value = false;
    event.target.value = '';
  }
}

async function handleGenerate() {
  if (!ticket.value.trim()) {
    setStatus('Please enter a ticket description first.', 'error');
    return;
  }

  setStatus('');
  isGenerating.value = true;

  try {
    const result = await generateTestCases(ticket.value.trim());
    const parsedRows = parseGeneratedTestCases(result?.test_cases);

    if (!parsedRows.length) {
      setStatus(
        'Generated response could not be parsed as JSON array. Try rephrasing the ticket and regenerate.',
        'error'
      );
      testCases.value = [];
      return;
    }

    testCases.value = parsedRows;
    setStatus(`Generated ${parsedRows.length} test case(s).`, 'success');
  } catch (error) {
    let message = 'Failed to generate test cases. Please try again.';

    if (axios.isAxiosError(error)) {
      message = error?.response?.data?.error || error.message || message;
    }

    setStatus(message, 'error');
  } finally {
    isGenerating.value = false;
  }
}

async function handleIndexGithubRepo() {
  if (!githubRepoUrl.value.trim()) {
    setStatus('Please enter a GitHub repository URL.', 'error');
    return;
  }

  setStatus('');
  isIndexing.value = true;
  try {
    const result = await indexGithubRepo(githubRepoUrl.value.trim(), githubBranch.value.trim() || 'main');
    setStatus(
      `GitHub index successful. Files: ${result.indexedFiles ?? 0}, Chunks: ${result.indexedChunks ?? 0}`,
      'success'
    );
  } catch (error) {
    const message =
      error?.response?.data?.error ||
      error?.message ||
      'GitHub indexing failed. Check repo URL/branch and backend logs.';
    setStatus(message, 'error');
  } finally {
    isIndexing.value = false;
  }
}

function handleExportCsv() {
  if (!testCases.value.length) {
    setStatus('No test cases to export yet.', 'error');
    return;
  }

  exportTestCasesToCsv(testCases.value, 'ai-test-cases.csv');
  setStatus('CSV exported successfully.', 'success');
}
</script>

<template>
  <main class="mx-auto max-w-7xl p-4 md:p-8">
    <h1 class="mb-2 text-3xl font-bold text-slate-900 md:text-4xl">AI Test Case Generator</h1>
    <p class="mb-6 text-slate-600">Import your codebase folder, index it, then generate editable test cases.</p>

    <section class="mb-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <h2 class="mb-3 text-xl font-semibold text-slate-800">1. Codebase Index</h2>

      <input
        ref="fileInputRef"
        type="file"
        class="hidden"
        webkitdirectory
        directory
        multiple
        @change="handleFolderSelected"
      />

      <div class="flex flex-wrap gap-2">
        <button
          class="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:bg-indigo-300"
          :disabled="isIndexing"
          @click="handleOpenFolderPicker"
        >
          {{ isIndexing ? 'Importing folder...' : 'Import Codebase Folder' }}
        </button>

        <button
          class="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-blue-300"
          :disabled="isIndexing"
          @click="handleIndexCodebase"
        >
          {{ isIndexing ? 'Indexing codebase...' : 'Index Default ../codebase' }}
        </button>
      </div>

      <div class="mt-4 grid gap-2 md:grid-cols-[1fr_180px_auto]">
        <input
          v-model="githubRepoUrl"
          type="text"
          placeholder="https://github.com/org/repo"
          class="rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none ring-blue-500 focus:ring-2"
        />
        <input
          v-model="githubBranch"
          type="text"
          placeholder="main"
          class="rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none ring-blue-500 focus:ring-2"
        />
        <button
          class="rounded-lg bg-violet-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-violet-700 disabled:cursor-not-allowed disabled:bg-violet-300"
          :disabled="isIndexing"
          @click="handleIndexGithubRepo"
        >
          {{ isIndexing ? 'Importing from GitHub...' : 'Import from GitHub' }}
        </button>
      </div>
    </section>

    <section class="mb-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <h2 class="mb-3 text-xl font-semibold text-slate-800">2. Ticket Input</h2>
      <label for="ticket" class="mb-2 block text-sm font-semibold text-slate-700">Ticket Description</label>
      <textarea
        id="ticket"
        v-model="ticket"
        rows="6"
        placeholder="Describe the feature or bug ticket here..."
        class="mb-3 w-full rounded-lg border border-slate-300 p-3 text-sm outline-none ring-blue-500 focus:ring-2"
      />

      <button
        class="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-blue-300"
        :disabled="isGenerating"
        @click="handleGenerate"
      >
        {{ isGenerating ? 'Generating test cases...' : 'Generate Test Cases' }}
      </button>
    </section>

    <p
      v-if="statusMessage"
      class="mb-4 rounded-lg border p-3 text-sm"
      :class="statusType === 'success'
        ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
        : 'border-red-200 bg-red-50 text-red-700'"
    >
      {{ statusMessage }}
    </p>

    <section v-if="testCases.length" class="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div class="mb-3 flex flex-col items-start justify-between gap-3 md:flex-row md:items-center">
        <h2 class="text-xl font-semibold text-slate-800">3. Generated Test Cases</h2>
        <button
          class="rounded-lg bg-teal-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-teal-700"
          @click="handleExportCsv"
        >
          Export CSV
        </button>
      </div>

      <div class="overflow-x-auto">
        <table class="min-w-[1200px] w-full border-collapse text-sm">
          <thead>
            <tr>
              <th
                v-for="column in TABLE_COLUMNS"
                :key="column.key"
                class="border border-slate-200 bg-slate-50 px-2 py-2 text-left font-semibold text-slate-700"
              >
                {{ column.label }}
              </th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(row, rowIndex) in testCases" :key="`${row.ticket_id}-${rowIndex}`">
              <td
                v-for="column in TABLE_COLUMNS"
                :key="`${column.key}-${rowIndex}`"
                class="border border-slate-200 px-2 py-2 align-top"
              >
                <input
                  v-model="testCases[rowIndex][column.key]"
                  type="text"
                  class="w-full rounded-md border border-slate-300 px-2 py-1 text-xs outline-none ring-blue-500 focus:ring-2 md:text-sm"
                />
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  </main>
</template>
