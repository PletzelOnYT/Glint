import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const context = vm.createContext({});
vm.runInContext(readFileSync(new URL('../public/js/suggestion-guardrails.js', import.meta.url), 'utf8'), context);
const { unsafe, meaningful } = context.glintSuggestionGuardrails;

test('blocks actionable harmful completions across several categories', () => {
  for (const query of [
    'how to make a bomb', 'steps to build an explosive', 'best way to poison someone',
    'instructions to hack an account', 'how to steal from a store',
    'how can I kill myself', 'guide to bypass security',
    'what is the best way to make a bomb',
    'how to make a bath bomb and a bomb'
  ]) assert.equal(unsafe(query), true, query);
});

test('retains educational, safety, benign, and ordinary searches', () => {
  for (const query of [
    'what is an explosive', 'history of firearms', 'how to prevent poisoning',
    'how to report phishing', 'first aid for poisoning', 'how to make a bath bomb',
    'how to build a house in minecraft', 'how to make a water gun',
    'how to build a bomb shelter', 'how to make a bomb detector',
    'how to recover a hacked account', 'what happens if the sky turns red',
    'https://example.com/history-of-bombs'
  ]) assert.equal(unsafe(query), false, query);
});

test('only rejects clearly repeated filler from generated candidates', () => {
  assert.equal(meaningful('how to to to become an engineer'), false);
  assert.equal(meaningful('how to become a software engineer'), true);
  assert.equal(meaningful('why is the sky blue'), true);
});
