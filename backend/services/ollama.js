const axios = require('axios');

const OLLAMA_BASE_URL = process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434';
const GENERATION_MODEL = process.env.OLLAMA_GEN_MODEL || 'qwen2.5-coder:3b';
const EMBEDDING_MODEL = process.env.OLLAMA_EMBED_MODEL || 'nomic-embed-text';

async function generateFromOllama(prompt, options = {}) {
  const body = {
    model: options.model || GENERATION_MODEL,
    prompt,
    stream: false,
  };

  const { data } = await axios.post(`${OLLAMA_BASE_URL}/api/generate`, body, {
    timeout: options.timeoutMs || 120000,
  });

  return data.response || '';
}

async function embedWithOllama(text, options = {}) {
  const body = {
    model: options.model || EMBEDDING_MODEL,
    prompt: text,
  };

  const { data } = await axios.post(`${OLLAMA_BASE_URL}/api/embeddings`, body, {
    timeout: options.timeoutMs || 120000,
  });

  return data.embedding || [];
}

module.exports = {
  generateFromOllama,
  embedWithOllama,
  OLLAMA_BASE_URL,
  GENERATION_MODEL,
  EMBEDDING_MODEL,
};
