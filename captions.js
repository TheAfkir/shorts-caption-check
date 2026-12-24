// MIT · Shorts Caption Check. Pure functions shared by the browser and CLI.
const CaptionCheck = (() => {
  'use strict';
  const defaults = Object.freeze({ speed: 18, width: 28, lines: 2, minMs: 700 });
  const segmenter = typeof Intl.Segmenter === 'function'
    ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;

  function lengthOf(text) {
    if (!segmenter || /^[\x20-\x7E]*$/.test(text)) return [...text].length;
    let length = 0;
    for (const part of segmenter.segment(text)) length++;
    return length;
  }

  function milliseconds(raw, format) {
    const m = /^(?:(\d{1,5}):)?([0-5]\d):([0-5]\d)([,.])(\d{2,3})$/.exec(raw.trim());
    if (!m || (format !== 'VTT' && !m[1])) return NaN;
    if (format === 'ASS' ? m[5].length !== 2 : m[5].length !== 3) return NaN;
    if (format !== 'SRT' && m[4] !== '.') return NaN;
    return ((Number(m[1] || 0) * 60 + Number(m[2])) * 60 + Number(m[3])) * 1000
      + Number(m[5].padEnd(3, '0'));
  }

  function clock(ms) {
    const pad = (n, width = 2) => String(Math.floor(n)).padStart(width, '0');
    return pad(ms / 3600000) + ':' + pad(ms / 60000 % 60) + ':' +
      pad(ms / 1000 % 60) + ',' + pad(ms % 1000, 3);
  }

  function plainText(text, format) {
    if (format === 'ASS') {
      text = text.replace(/\{\\[^{}]*\}/g, '').replace(/\\[Nn]/g, '\n').replace(/\\h/g, ' ');
    } else {
      text = text.replace(/<br\s*\/?>/gi, '\n')
        .replace(/<\/?(?:i|b|u|s|font|c|v|ruby|rt|lang)(?:[.\s][^>]*)?>/gi, '')
        .replace(/<(?:\d+:)?\d{2}:\d{2}\.\d{3}>/g, '')
        .replace(/&(amp|gt|lt|nbsp);/g, (_, key) => ({amp:'&', gt:'>', lt:'<', nbsp:' '})[key]);
    }
    return text.split('\n').map(line => line.trim()).join('\n').trim();
  }

  function check(input, options = {}) {
    const limits = { ...defaults, ...options };
    for (const key of Object.keys(defaults)) {
      if (!Number.isSafeInteger(limits[key]) || limits[key] < 1)
        throw new RangeError('Invalid limit: ' + key);
    }
    const source = input.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
    const format = /^\s*WEBVTT(?:\s|$)/.test(source) ? 'VTT' :
      /^(?:\[Script Info\]|\[Events\]|Dialogue:)/im.test(source) ? 'ASS' : 'SRT';
    const rows = source.split('\n');
    const cues = [], issues = [];
    function flag(line, code, info = {}, severity = 'error') {
      issues.push({ line, code, severity, ...info });
    }
    function add(line, start, end, raw) {
      const from = milliseconds(start, format), to = milliseconds(end, format);
      if (!Number.isFinite(from + to)) return flag(line, 'timing');
      if (to <= from) return flag(line, 'duration');
      const text = plainText(raw, format);
      if (!text) return flag(line, 'empty');
      const lines = text.split('\n');
      const width = lines.reduce((max, row) => Math.max(max, lengthOf(row)), 0);
      const chars = lengthOf(lines.join(' '));
      const duration = to - from;
      const speed = chars * 1000 / duration;
      if (cues.length && from < cues[cues.length - 1].from) flag(line, 'order');
      cues.push({ line, from, to, text, chars, width, speed: Math.round(speed * 10) / 10 });
      const warn = (code, value, limit) => flag(line, code, {value, limit}, 'warning');
      if (duration < limits.minMs) warn('short', duration, limits.minMs);
      if (width > limits.width) warn('width', width, limits.width);
      if (lines.length > limits.lines) warn('lines', lines.length, limits.lines);
      if (speed > limits.speed) warn('speed', Math.ceil(speed * 10) / 10, limits.speed);
    }

    if (format === 'ASS') {
      let fields = ['layer','start','end','style','name','marginl','marginr','marginv','effect','text'];
      let events = !/^\[Events\]\s*$/im.test(source);
      rows.forEach((row, i) => {
        if (row.startsWith('[')) events = row.trim().toLowerCase() === '[events]';
        if (!events) return;
        if (/^Format:/i.test(row)) {
          fields = row.slice(7).toLowerCase().split(',').map(s => s.trim());
        }
        if (!/^Dialogue:/i.test(row)) return;
        const values = row.slice(9).split(',');
        const start = fields.indexOf('start'), end = fields.indexOf('end');
        const text = fields.indexOf('text');
        if (Math.min(start, end, text) < 0 || text !== fields.length - 1 || values.length < fields.length) {
          return flag(i+1, 'dialogue');
        }
        add(i+1, values[start], values[end], values.slice(text).join(','));
      });
    } else {
      for (let i = 0; i < rows.length;) {
        if (!rows[i].trim()) { i++; continue; }
        const begin = i;
        while (i < rows.length && rows[i].trim()) i++;
        const block = rows.slice(begin, i);
        if (format === 'VTT' && /^(?:WEBVTT|NOTE|STYLE|REGION)(?:\s|$)/.test(block[0])) {
          if (!/^NOTE/.test(block[0]) && block.some(row => row.includes('-->'))) flag(begin+1, 'separator');
          continue;
        }
        const offset = block[0].includes('-->') ? 0 : 1;
        const time = /^(\S+)\s*-->\s*(\S+)(?:\s+.*)?$/.exec((block[offset] || '').trim());
        if (!time) { flag(begin+1, 'timing'); continue; }
        const body = block.slice(offset + 1);
        const extra = body.findIndex(row => /^\s*[\d:.,]+\s*-->/.test(row));
        if (extra !== -1) { flag(begin + offset + extra + 2, 'separator'); continue; }
        add(begin + offset + 1, time[1], time[2], body.join('\n'));
      }
    }
    if (!cues.length && !issues.length) flag(1, 'no_cues');
    // Keep the interval with the furthest end to catch nested overlaps.
    let active;
    for (const cue of [...cues].sort((a,b) => a.from - b.from)) {
      if (active && cue.from < active.to) {
        flag(cue.line, 'overlap', { otherLine: active.line, ms: Math.min(active.to, cue.to) - cue.from }, 'warning');
      }
      if (!active || cue.to > active.to) active = cue;
    }
    issues.sort((a,b) => a.line - b.line);
    return { format, limits, durationMs: active ? active.to : 0, cues, issues };
  }
  return { check, clock, defaults };
})();
if (typeof module !== 'undefined') module.exports = CaptionCheck;
