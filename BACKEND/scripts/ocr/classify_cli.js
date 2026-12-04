#!/usr/bin/env node
/**
 * stdin : JSON array of page texts
 * stdout: JSON array of classification verdicts (same rules as the DB pipeline)
 */
'use strict';
const { classify } = require('./classify');

let raw = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => { raw += chunk; });
process.stdin.on('end', () => {
  let texts;
  try {
    texts = JSON.parse(raw);
  } catch (err) {
    console.error('invalid JSON input: ' + err.message);
    process.exit(1);
  }
  const out = texts.map((text) => {
    const verdict = classify(text);
    return {
      cat: verdict.cat,
      cats: verdict.cats,
      confidence: Number(verdict.confidence.toFixed(3)),
      scores: verdict.scores,
      reason: verdict.reason,
    };
  });
  process.stdout.write(JSON.stringify(out));
});
