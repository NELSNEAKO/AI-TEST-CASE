import axios from 'axios';

const api = axios.create({
  baseURL: 'http://localhost:5000',
  timeout: 120000,
});

export async function indexCodebase() {
  const { data } = await api.post('/index', {});
  return data;
}

export async function indexImportedFiles(files, mode = 'replace') {
  const { data } = await api.post('/index/import', { files, mode });
  return data;
}

export async function generateTestCases(ticket) {
  const { data } = await api.post('/generate', { ticket });
  return data;
}

export async function indexGithubRepo(repoUrl, branch = 'main') {
  const { data } = await api.post('/index/github', { repoUrl, branch });
  return data;
}

export default api;
