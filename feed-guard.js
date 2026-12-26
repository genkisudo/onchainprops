#!/usr/bin/env node
/**
 * Fails when a pull request edits a data file that a scheduled job writes.
 *
 *   node feed-guard.js <base commit> <head commit>
 *
 * A new file is fine: a new fetcher is added together with its first snapshot. Editing, deleting or renaming one is not.
 * Used by test.yml, which skips it for the bot's own pull request and for one with the label "data-change".
 */
'use strict';
const { execFileSync } = require('child_process');

const FEEDS = ['balance.json', 'buyback.json', 'carrot.json', 'dune.json', 'foxify.json', 'hypernova.json',
  'payouts-state.json', 'payouts.json', 'propr.json', 'vanta.json', 'vault.json'];

/**
 * @param {string} diff output of `git diff --name-status --no-renames`
 * @returns {string[]} data files that were edited or deleted
 */
const editedFeeds = (diff) => diff.split('\n').map((l) => l.split('\t'))
  .filter(([status, file]) => status !== 'A' && FEEDS.includes(file)).map(([, file]) => file);

if (require.main === module) {
  const [base, head] = process.argv.slice(2);
  if (!base || !head) { console.error('Usage: node feed-guard.js <base commit> <head commit>'); process.exit(2); }
  const files = editedFeeds(execFileSync('git', ['diff', '--name-status', '--no-renames', base, head], { encoding: 'utf8' }));
  for (const f of files) console.error(`::error file=${f}::${f} is written by a scheduled job. Restore it from main. If the change is meant, add the label data-change to the pull request.`);
  if (files.length) process.exit(1);
  console.log('No data file was edited.');
}

module.exports = { editedFeeds, FEEDS };
