const axios = require('axios');

const OLLAMA_BASE_URL = process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434';
const EMBEDDING_MODEL = process.env.OLLAMA_EMBED_MODEL || 'nomic-embed-text';

async function embedText(input, options = {}) {
  const { data } = await axios.post(
    `${OLLAMA_BASE_URL}/api/embed`,
    {
      model: options.model || EMBEDDING_MODEL,
      input,
    },
    { timeout: options.timeoutMs || 120000 }
  );

  const embeddings = data.embeddings || [];
  return Array.isArray(input) ? embeddings : embeddings[0] || [];
}

module.exports = {
  embedText,
  EMBEDDING_MODEL,
};
