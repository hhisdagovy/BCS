#!/usr/bin/env node

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const staged = process.argv.includes('--staged');
const sourcePaths = {
  categories: '.claude/think-bank.categories.jsonl',
  nodes: '.claude/think-bank.nodes.jsonl',
};
const categoryAliases = new Map([
  ['debug', 'bug'],
]);

function readSource(path) {
  if (staged) {
    return execFileSync('git', ['show', `:${path}`], {
      encoding: 'utf8',
      maxBuffer: 16 * 1024 * 1024,
    });
  }
  return readFileSync(path, 'utf8');
}

function parseJsonl(path) {
  return readSource(path)
    .split(/\r?\n/)
    .map((line, index) => ({ line: line.trim(), number: index + 1 }))
    .filter(entry => entry.line)
    .map(entry => {
      try {
        return JSON.parse(entry.line);
      } catch (error) {
        throw new Error(`${path}:${entry.number} is invalid JSON: ${error.message}`);
      }
    });
}

try {
  const categoryEvents = parseJsonl(sourcePaths.categories);
  const nodeEvents = parseJsonl(sourcePaths.nodes);
  const activeCategories = new Map();
  const activeNodes = new Map();

  for (const category of categoryEvents) {
    if (!category.id) throw new Error('a category event is missing id');
    if (category.active === false) activeCategories.delete(category.id);
    else activeCategories.set(category.id, category);
  }

  for (const node of nodeEvents) {
    if (!node.id) throw new Error('a node event is missing id');
    if (node.active === false) activeNodes.delete(node.id);
    else activeNodes.set(node.id, node);
  }

  const invalid = [...activeNodes.values()]
    .filter(node => !activeCategories.has(categoryAliases.get(node.category) || node.category))
    .map(node => `${node.id} (${node.category || 'missing'})`);

  if (invalid.length) {
    throw new Error(`active nodes reference undefined categories: ${invalid.join(', ')}`);
  }

  console.log(`Think Bank sources OK: ${activeNodes.size} active nodes use defined categories.`);
} catch (error) {
  console.error(`Think Bank source check failed: ${error.message}`);
  process.exit(1);
}
