#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const { check } = require('./captions.js');
const args = process.argv.slice(2);
const json = args.includes('--json');
const paths = args.filter(arg => arg !== '--json');
if (!paths.length || paths.includes('--help')) {
  console.log('Usage: node check.cjs [--json] FILE...   (use - for stdin)');
  process.exitCode = paths.length ? 0 : 2;
} else {
  const results = [];
  let exit = 0;
  for (const file of paths) {
    try {
      const report = check(fs.readFileSync(file === '-' ? 0 : file, 'utf8'));
      results.push({ file, ...report });
      if (report.issues.length) exit = Math.max(exit, 1);
      if (!json) {
        console.log('%s · %s · %d captions · %d findings', file, report.format, report.cues.length, report.issues.length);
        for (const { line, severity, code, ...info } of report.issues) {
          console.log('  L%d %s %s %s', line, severity, code, Object.keys(info).length ? JSON.stringify(info) : '');
        }
      }
    } catch (error) {
      exit = 2;
      if (!json) console.error('%s: %s', file, error.message);
      results.push({ file, error: error.message });
    }
  }
  if (json) console.log(JSON.stringify(results, null, 2));
  process.exitCode = exit;
}
