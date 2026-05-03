function chunkText(text, maxChars = 450, overlap = 80) {
  if (!text || typeof text !== 'string') return [];
  if (maxChars <= overlap) throw new Error('maxChars must be greater than overlap');

  const chunks = [];
  let start = 0;

  while (start < text.length) {
    let end = Math.min(start + maxChars, text.length);

    if (end < text.length) {
      const breakpoint = text.lastIndexOf('\n', end);
      if (breakpoint > start + 300) {
        end = breakpoint;
      }
    }

    const chunk = text.slice(start, end).trim();
    if (chunk.length >= 300 || end === text.length) {
      chunks.push(chunk);
    }

    if (end === text.length) break;
    start = end - overlap;
  }

  return chunks;
}

module.exports = {
  chunkText,
};
