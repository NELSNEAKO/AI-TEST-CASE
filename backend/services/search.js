const path = require('path');
const lancedb = require('@lancedb/lancedb');

const LANCEDB_DIR = path.join(__dirname, '..', '.lancedb');
const TABLE_NAME = 'code_chunks';
const DB_PATH = LANCEDB_DIR;

let connectionPromise = null;

function getConnection() {
  if (!connectionPromise) {
    connectionPromise = lancedb.connect(LANCEDB_DIR);
  }
  return connectionPromise;
}

async function tableExists(db, tableName = TABLE_NAME) {
  const names = await db.tableNames();
  return names.includes(tableName);
}

async function openTableIfExists(db, tableName = TABLE_NAME) {
  const exists = await tableExists(db, tableName);
  if (!exists) return null;
  return db.openTable(tableName);
}

function cosineSimilarity(a, b) {
  if (!a || !b || a.length !== b.length || a.length === 0) return 0;

  let dot = 0;
  let normA = 0;
  let normB = 0;

  for (let i = 0; i < a.length; i += 1) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }

  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

async function readDb() {
  const db = await getConnection();
  const table = await openTableIfExists(db);
  if (!table) return { chunks: [] };

  const rows = await table.query().toArray();
  return { chunks: rows };
}

async function writeDb(dbPayload) {
  const db = await getConnection();
  const rows = dbPayload?.chunks || [];

  const exists = await tableExists(db);
  if (exists) {
    await db.dropTable(TABLE_NAME);
  }

  if (rows.length > 0) {
    await db.createTable(TABLE_NAME, rows);
  }
}

function sanitizeRecords(records) {
  return (records || []).map((row) => ({
    file: row.file || '',
    relativePath: row.relativePath || '',
    text: row.text || '',
    embedding: row.embedding || [],
  }));
}

async function addEmbeddings(records, mode = 'replace') {
  const db = await getConnection();
  const sanitized = sanitizeRecords(records);

  const exists = await tableExists(db);
  const shouldReplace = mode !== 'append';

  if (shouldReplace && exists) {
    await db.dropTable(TABLE_NAME);
  }

  if (!sanitized.length) {
    if (!exists && shouldReplace) return 0;
    const table = await openTableIfExists(db);
    if (!table) return 0;
    return table.countRows();
  }

  if (!exists || shouldReplace) {
    await db.createTable(TABLE_NAME, sanitized);
    return sanitized.length;
  }

  const table = await db.openTable(TABLE_NAME);
  await table.add(sanitized);
  return table.countRows();
}

async function topKSearch(queryEmbedding, k = 5) {
  const db = await getConnection();
  const table = await openTableIfExists(db);
  if (!table) return [];

  const results = await table.vectorSearch(queryEmbedding).limit(k).toArray();
  return results.map((row) => ({
    ...row,
    score: row._distance !== undefined ? 1 / (1 + row._distance) : 0,
  }));
}

module.exports = {
  readDb,
  writeDb,
  addEmbeddings,
  topKSearch,
  cosineSimilarity,
  DB_PATH,
  TABLE_NAME,
};
