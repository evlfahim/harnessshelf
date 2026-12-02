#!/usr/bin/env node
import { runCli } from './cli.js';

const argv = process.argv.slice(2);
// extract --db flag anywhere
let dbPath = process.env.HARNESSSHELF_DB ?? './harnessshelf.db';
const rest: string[] = [];
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === '--db') { dbPath = argv[i + 1]; i++; }
  else rest.push(argv[i]);
}
const code = runCli({
  dbPath,
  argv: rest,
  io: { stdout: s => console.log(s), stderr: s => console.error(s) },
});
process.exit(code);
export { runCli } from './cli.js';
export type { CliOptions, CliIO } from './cli.js';
