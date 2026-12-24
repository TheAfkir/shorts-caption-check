const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { readFileSync } = require('node:fs');
const { check, clock } = require('./captions.js');

const srt = (a,b,text='Hi') => '00:00:'+a+' --> 00:00:'+b+'\n'+text;
const codes = input => check(input).issues.map(i => i.code);
const cli = (args, input) => spawnSync(process.execPath, ['check.cjs', ...args], {cwd:__dirname, input, encoding:'utf8'});

test('UTF-8 BOM, line endings and SRT text formatting', () => {
  const result = check('\uFEFF1\r\n00:01:00,010 --> 00:01:02,310\r\n<i>Grüße</i> &amp; mehr\r\n');
  assert.equal(result.durationMs, 62310);
  assert.equal(result.cues[0].text, 'Grüße & mehr');
  assert.equal(result.cues[0].line, 2);
  assert.deepEqual(result.issues, []);
});
test('VTT identifiers, comments, settings, markup and short timestamps', () => {
  const result = check('WEBVTT\n\nNOTE test\nignored\n\ncue-1\n00:02.000 --> 00:04.500 align:start\n<v Jo>Guten Tag!</v>');
  assert.equal(result.format, 'VTT');
  assert.equal(result.cues[0].line, 7);
  assert.equal(result.cues[0].text, 'Guten Tag!');
  assert.deepEqual(result.issues, []);
});
test('ASS styles, override tags, comma, hard break and centiseconds', () => {
  const data = '[Script Info]\n[V4+ Styles]\nFormat: Style, Size\n[Events]\nFormat: Start, End, Text\nDialogue: 0:00:02.17,0:00:04.87,{\\b1}Hi,\\Ndu!';
  const item = check(data).cues[0];
  assert.equal(item.from, 2170);
  assert.equal(item.to, 4870);
  assert.equal(item.text, 'Hi,\ndu!');
});
test('standard ASS event without an explicit format', () => {
  assert.deepEqual(codes('Dialogue: 0,0:00:00.00,0:00:01.00,Default,,0,0,0,,OK'), []);
  assert.deepEqual(codes('[Events]\nDialogue: broken'), ['dialogue']);
});
test('broken timestamps, empty cues and an empty file are errors', () => {
  assert.deepEqual(codes(srt('60,000','61,000')), ['timing']);
  assert.deepEqual(codes(srt('03,000','02,999')), ['duration']);
  assert.deepEqual(codes(srt('02,000','02,000')), ['duration']);
  assert.deepEqual(codes(srt('00,001','03,001','')), ['empty']);
  assert.deepEqual(codes(''), ['no_cues']);
});
test('a missing blank line does not turn a timestamp into subtitle text', () => {
  assert.deepEqual(codes(srt('00,000','02,000')+'\n'+srt('02,000','05,000')), ['separator']);
});
test('touching intervals are fine, nested collisions are reported', () => {
  const joined = [srt('00,000','10,000'),srt('01,000','02,000'),srt('03,000','11,000'),srt('11,000','12,000')].join('\n\n');
  assert.deepEqual(check(joined).issues.map(i=>[i.code,i.ms,i.otherLine]), [['overlap',1000,1],['overlap',7000,1]]);
});
test('detects an earlier start without mutating input order', () => {
  assert.deepEqual(codes(srt('05,000','10,000')+'\n\n'+srt('01,000','03,000')),['order']);
});
test('limits are inclusive and can be changed', () => {
  const input = srt('00,000','00,500','ab\ncd\nef');
  assert.deepEqual(check(input, {speed:10,width:1}).issues.map(i=>i.code), ['short','width','lines','speed']);
  assert.deepEqual(check(input, {speed:16,width:2,lines:3,minMs:500}).issues, []);
  assert.throws(()=>check(input,{width:-1}),RangeError);
});
test('graphemes with combining accents and emoji count as single characters', () => {
  assert.equal(check(srt('00,000','03,000','e\u0301🙌🏽')).cues[0].chars,2);
});
test('the example has only three warnings and no invalid cues', () => {
  const r = check(readFileSync(__dirname+'/examples/night-sky.srt','utf8'));
  assert.equal(r.cues.length,3);
  assert.deepEqual(r.issues.map(i=>i.code).sort(),['overlap','speed','width']);
  assert.ok(r.issues.every(i=>i.severity==='warning'));
});
test('long timecodes format without wrapping at one day', () => {
  assert.equal(clock(90061001),'25:01:01,001');
});
test('CLI can read stdin, report JSON and signal file errors', () => {
  const clean = cli(['--json','-'], srt('00,000','02,000'));
  assert.equal(clean.status,0);
  assert.equal(JSON.parse(clean.stdout)[0].cues.length,1);
  assert.equal(cli(['examples/night-sky.srt']).status,1);
  assert.equal(cli(['missing.srt']).status,2);
});
