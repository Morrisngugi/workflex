const assert = require('assert');
const fs = require('fs');
const path = require('path');
const Module = require('module');
const ts = require('typescript');
const { test } = require('node:test');

function loadTimeUtilsModule() {
  const sourcePath = path.join(__dirname, '..', 'lib', 'timeUtils.ts');
  const source = fs.readFileSync(sourcePath, 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
    },
  });

  const mod = new Module(sourcePath, module);
  mod.filename = sourcePath;
  mod.paths = Module._nodeModulePaths(path.dirname(sourcePath));
  mod._compile(outputText, sourcePath);
  return mod.exports;
}

test('parseAttendanceTime preserves EAT clock values for ISO timestamps with Z', () => {
  const { parseAttendanceTime, formatAttendanceTime } = loadTimeUtilsModule();
  const timestamp = '2026-07-22T20:41:00.000Z';
  const ms = parseAttendanceTime(timestamp);
  const formatted = formatAttendanceTime(timestamp);

  assert.ok(Number.isFinite(ms), 'Expected a valid millisecond value');
  assert.strictEqual(formatted, '08:41 PM', 'Expected Nairobi/EAT formatting to preserve 20:41');
});
