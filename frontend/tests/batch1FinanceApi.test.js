const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('finance report page uses authenticated API client without companyId query', () => {
  const pageSource = fs.readFileSync(
    path.join(__dirname, '../app/dashboard/reports/finance/page.tsx'),
    'utf8'
  );
  const apiSource = fs.readFileSync(
    path.join(__dirname, '../lib/api.ts'),
    'utf8'
  );

  assert.match(pageSource, /apiClient\.getProfile\(\)/);
  assert.match(pageSource, /apiClient\.getFinanceOverview\(\)/);
  assert.doesNotMatch(pageSource, /reports\/finance\/overview\?companyId=/);
  assert.match(apiSource, /async getFinanceOverview\(\): Promise<any>/);
  assert.match(apiSource, /this\.fetch<any>\("\/reports\/finance\/overview"\)/);
});
