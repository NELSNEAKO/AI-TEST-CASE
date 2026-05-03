const HEADERS = [
  'ticket_id',
  'feature',
  'test_scenario',
  'preconditions',
  'test_steps',
  'test_data',
  'expected_result',
  'priority',
  'status',
];

function escapeCsv(value) {
  if (value === null || value === undefined) return '""';
  const text = String(value).replace(/"/g, '""');
  return `"${text}"`;
}

export function exportTestCasesToCsv(rows, filename = 'test-cases.csv') {
  const lines = [HEADERS.join(',')];

  rows.forEach((row) => {
    const line = HEADERS.map((key) => escapeCsv(row[key])).join(',');
    lines.push(line);
  });

  const csv = lines.join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);

  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  URL.revokeObjectURL(url);
}
