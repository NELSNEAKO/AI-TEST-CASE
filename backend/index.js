const express = require('express');
const cors = require('cors');
const path = require('path');
const lancedb = require('@lancedb/lancedb');
const fs = require('fs-extra');
const os = require('os');
const { execFile } = require('child_process');
const { promisify } = require('util');

const { generateFromOllama, embedWithOllama, OLLAMA_BASE_URL } = require('./services/ollama');
const { topKSearch, addEmbeddings } = require('./services/search');
const { chunkText } = require('./utils/chunk');
const { scanCodeFiles, readFileContent } = require('./utils/scanner');
const execFileAsync = promisify(execFile);

const app = express();
app.use(cors());
app.use(express.json({ limit: '50mb' }));
const CODEBASE_DIR = path.resolve(__dirname, '../codebase');
const LANCEDB_DIR = path.resolve(__dirname, '.lancedb');
const LANCEDB_TABLE = 'code_chunks';
const ALLOWED_IMPORT_EXTENSIONS = new Set(['.js', '.ts', '.vue']);
const GITHUB_REPO_REGEX = /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+(?:\.git)?$/i;

async function logOllamaStatus() {
  try {
    await embedWithOllama('health-check');
    console.log(`[ollama] Connected: ${OLLAMA_BASE_URL}`);
  } catch (error) {
    console.error(`[ollama] Not connected: ${OLLAMA_BASE_URL}`);
    console.error(`[ollama] Reason: ${error.message}`);
  }
}

app.get('/', (req, res) => {
  res.send('AI Test Generator API running');
});

app.get('/debug/db', async (req, res) => {
  try {
    const db = await lancedb.connect(LANCEDB_DIR);
    const tableNames = await db.tableNames();

    if (!tableNames.includes(LANCEDB_TABLE)) {
      return res.json({
        dbPath: LANCEDB_DIR,
        tables: tableNames,
        table: LANCEDB_TABLE,
        rows: 0,
        sample: [],
        message: 'Table not found yet. Run POST /index first.',
      });
    }

    const table = await db.openTable(LANCEDB_TABLE);
    const rows = await table.countRows();
    const sample = await table.query().limit(5).toArray();

    return res.json({
      dbPath: LANCEDB_DIR,
      tables: tableNames,
      table: LANCEDB_TABLE,
      rows,
      sample,
    });
  } catch (error) {
    return res.status(500).json({
      error: 'Failed to inspect LanceDB',
      details: error.message,
    });
  }
});

app.post('/index', async (req, res) => {
  try {
    console.log(`[index] Starting scan: ${CODEBASE_DIR}`);
    const files = await scanCodeFiles(CODEBASE_DIR);
    console.log(`[index] Found ${files.length} files`);

    const records = [];
    let processedFiles = 0;

    for (const file of files) {
      const content = await readFileContent(file);
      const chunks = chunkText(content);
      if (!chunks.length) continue;

      for (const chunk of chunks) {
        const embedding = await embedWithOllama(chunk);
        records.push({
          file,
          relativePath: path.relative(CODEBASE_DIR, file),
          text: chunk,
          embedding,
        });
      }

      processedFiles += 1;
      console.log(
        `[index] ${processedFiles}/${files.length} processed (${path.relative(CODEBASE_DIR, file)})`
      );
    }

    const total = await addEmbeddings(records);
    console.log(`[index] Completed. Total chunks indexed: ${total}`);
    return res.json({
      message: 'Indexing complete',
      indexedFiles: processedFiles,
      indexedChunks: total,
    });
  } catch (error) {
    console.error('[index] Failed:', error.message);
    return res.status(500).json({ error: error.message });
  }
});

app.post('/index/import', async (req, res) => {
  try {
    const files = Array.isArray(req.body?.files) ? req.body.files : [];
    const mode = req.body?.mode === 'append' ? 'append' : 'replace';
    if (!files.length) {
      return res.status(400).json({ error: 'files is required and must be a non-empty array' });
    }

    console.log(`[index/import] Received ${files.length} file(s) from frontend (mode=${mode})`);

    const records = [];
    let processedFiles = 0;

    for (const file of files) {
      const relativePath = String(file?.relativePath || file?.path || '').trim();
      const content = String(file?.content || '');
      const extension = path.extname(relativePath).toLowerCase();

      if (!relativePath || !ALLOWED_IMPORT_EXTENSIONS.has(extension)) {
        continue;
      }

      const chunks = chunkText(content);
      if (!chunks.length) continue;

      for (const chunk of chunks) {
        const embedding = await embedWithOllama(chunk);
        records.push({
          file: relativePath,
          relativePath,
          text: chunk,
          embedding,
        });
      }

      processedFiles += 1;
      console.log(`[index/import] ${processedFiles}/${files.length} processed (${relativePath})`);
    }

    const total = await addEmbeddings(records, mode);
    console.log(`[index/import] Completed. Total chunks indexed: ${total}`);

    return res.json({
      message: 'Imported files indexed successfully',
      mode,
      indexedFiles: processedFiles,
      indexedChunks: total,
    });
  } catch (error) {
    console.error('[index/import] Failed:', error.message);
    return res.status(500).json({ error: error.message });
  }
});

app.post('/index/github', async (req, res) => {
  let tempDir = '';
  try {
    const repoUrl = String(req.body?.repoUrl || '').trim();
    const branch = String(req.body?.branch || 'main').trim();

    if (!repoUrl || !GITHUB_REPO_REGEX.test(repoUrl)) {
      return res.status(400).json({
        error: 'repoUrl must be a valid GitHub URL like https://github.com/org/repo(.git)',
      });
    }

    tempDir = path.join(os.tmpdir(), `ai-testcase-repo-${Date.now()}`);
    await fs.mkdirp(tempDir);

    console.log(`[index/github] Cloning ${repoUrl} (branch=${branch})...`);
    await execFileAsync('git', [
      'clone',
      '--depth',
      '1',
      '--branch',
      branch,
      '--single-branch',
      repoUrl,
      tempDir,
    ]);

    const files = await scanCodeFiles(tempDir);
    console.log(`[index/github] Found ${files.length} file(s)`);

    const records = [];
    let processedFiles = 0;

    for (const file of files) {
      const ext = path.extname(file).toLowerCase();
      if (!ALLOWED_IMPORT_EXTENSIONS.has(ext)) continue;

      const content = await readFileContent(file);
      const chunks = chunkText(content);
      if (!chunks.length) continue;

      for (const chunk of chunks) {
        const embedding = await embedWithOllama(chunk);
        records.push({
          file,
          relativePath: path.relative(tempDir, file),
          text: chunk,
          embedding,
        });
      }
      processedFiles += 1;
    }

    const total = await addEmbeddings(records, 'replace');
    return res.json({
      message: 'GitHub repo indexed successfully',
      indexedFiles: processedFiles,
      indexedChunks: total,
      repoUrl,
      branch,
    });
  } catch (error) {
    console.error('[index/github] Failed:', error.message);
    return res.status(500).json({ error: error.message });
  } finally {
    if (tempDir) {
      await fs.remove(tempDir).catch(() => {});
    }
  }
});

app.post('/generate', async (req, res) => {
  try {
    const { ticket } = req.body || {};
    if (!ticket || typeof ticket !== 'string') {
      return res.status(400).json({ error: 'ticket is required and must be a string' });
    }

    const queryEmbedding = await embedWithOllama(ticket);
    const topChunks = await topKSearch(queryEmbedding, 5);

    const context = topChunks
      .map(
        (chunk, index) =>
          `#${index + 1} | file: ${chunk.relativePath || chunk.file}\n${chunk.text}`
      )
      .join('\n\n');

    const prompt = [
      'You are a senior QA engineer.',
      'Generate test cases from the ticket and code context below.',
      'Return JSON only. Do not include markdown. Do not include explanation text.',
      'Output must be an array of objects with these fields exactly:',
      'ticket_id, feature, test_scenario, preconditions, test_steps, test_data, expected_result, priority, status',
      '',
      `Ticket Description:\n${ticket}`,
      '',
      `Relevant Code Context:\n${context}`,
    ].join('\n');

    const responseText = await generateFromOllama(prompt);
    return res.json({
      ticket,
      retrieved_chunks: topChunks,
      test_cases: responseText,
    });
  } catch (error) {
    console.error('[generate] Failed:', error.message);
    return res.status(500).json({ error: error.message });
  }
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
  logOllamaStatus();
});
