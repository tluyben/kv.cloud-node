#!/usr/bin/env node
import 'dotenv/config';
import { Command } from 'commander';
import chalk from 'chalk';
import ora from 'ora';
import { table } from 'table';
import { KvClient } from '../src/index.js';
import { KvError } from '../src/errors.js';

// ─── Helpers ─────────────────────────────────────────────────────────────────

function getClient(options: { key?: string; url?: string; store?: string }): KvClient {
  const apiKey =
    options.key ??
    process.env.KV_API_KEY ??
    process.env.KV_USER_KEY ??
    process.env.KV_STORE_KEY;

  if (!apiKey) {
    console.error(
      chalk.red('✖ No API key provided.\n') +
        'Set KV_API_KEY in your environment or pass --key <key>',
    );
    process.exit(1);
  }

  return new KvClient({
    apiKey,
    baseUrl: options.url ?? process.env.KV_BASE_URL,
    storeId: options.store ?? process.env.KV_STORE_ID,
  });
}

function handleError(err: unknown): never {
  if (err instanceof KvError) {
    const icon =
      err.code === 'unauthorized'
        ? '🔑'
        : err.code === 'forbidden'
          ? '🚫'
          : err.code === 'not_found'
            ? '🔍'
            : '✖';
    console.error(chalk.red(`${icon} ${err.message}`));
    if (err.code === 'forbidden') {
      console.error(
        chalk.yellow('  Hint: This operation requires a user-level key, not a store-scoped key.'),
      );
    }
  } else {
    console.error(chalk.red('✖ ' + String(err)));
  }
  process.exit(1);
}

function formatValue(value: unknown): string {
  if (typeof value === 'string') return value;
  return JSON.stringify(value, null, 2);
}

function jsonOutput(obj: unknown): void {
  console.log(JSON.stringify(obj, null, 2));
}

// ─── CLI ─────────────────────────────────────────────────────────────────────

const program = new Command();

program
  .name('kv')
  .description('keyvalue.cloud CLI')
  .version('1.0.0')
  .option('-k, --key <apiKey>', 'API key (overrides KV_API_KEY env var)')
  .option('-u, --url <baseUrl>', 'Base URL (default: https://keyvalue.cloud)')
  .option('-s, --store <storeId>', 'Default store ID (overrides KV_STORE_ID env var)')
  .option('--json', 'Output raw JSON');

// ─── Stores commands ─────────────────────────────────────────────────────────

const storesCmd = program.command('stores').description('Manage stores');

storesCmd
  .command('list')
  .description('List all stores')
  .action(async () => {
    const opts = program.opts();
    const kv = getClient(opts);
    const spinner = ora('Fetching stores…').start();
    try {
      const stores = await kv.listStores();
      spinner.stop();
      if (opts.json) return jsonOutput(stores);
      if (stores.length === 0) {
        console.log(chalk.dim('No stores found.'));
        return;
      }
      const rows = [
        [chalk.bold('Name'), chalk.bold('ID'), chalk.bold('Keys'), chalk.bold('Created')],
        ...stores.map((s) => [
          chalk.cyan(s.name),
          chalk.dim(s.id),
          String(s.key_count ?? '—'),
          new Date(s.created_at).toLocaleDateString(),
        ]),
      ];
      console.log(table(rows));
    } catch (err) {
      spinner.stop();
      handleError(err);
    }
  });

storesCmd
  .command('create <name>')
  .description('Create a new store')
  .option('-d, --description <desc>', 'Store description')
  .action(async (name: string, cmdOpts: { description?: string }) => {
    const opts = program.opts();
    const kv = getClient(opts);
    const spinner = ora(`Creating store "${name}"…`).start();
    try {
      const store = await kv.createStore({ name, description: cmdOpts.description });
      spinner.succeed(chalk.green(`Store created: ${chalk.bold(store.name)}`));
      if (opts.json) return jsonOutput(store);
      console.log(`  ID: ${chalk.cyan(store.id)}`);
    } catch (err) {
      spinner.stop();
      handleError(err);
    }
  });

storesCmd
  .command('delete <storeId>')
  .description('Delete a store and all its data')
  .option('-f, --force', 'Skip confirmation')
  .action(async (storeId: string, cmdOpts: { force?: boolean }) => {
    const opts = program.opts();
    if (!cmdOpts.force) {
      const readline = await import('readline');
      const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
      const answer = await new Promise<string>((resolve) => {
        rl.question(
          chalk.yellow(`⚠ Delete store ${storeId} and ALL its data? [y/N] `),
          resolve,
        );
      });
      rl.close();
      if (answer.toLowerCase() !== 'y') {
        console.log('Aborted.');
        return;
      }
    }
    const kv = getClient(opts);
    const spinner = ora('Deleting store…').start();
    try {
      await kv.deleteStore(storeId);
      spinner.succeed(chalk.green('Store deleted.'));
    } catch (err) {
      spinner.stop();
      handleError(err);
    }
  });

// ─── Keys commands ────────────────────────────────────────────────────────────

const keysCmd = program.command('keys').description('Manage API keys');

keysCmd
  .command('list')
  .description('List user-level API keys')
  .action(async () => {
    const opts = program.opts();
    const kv = getClient(opts);
    const spinner = ora('Fetching keys…').start();
    try {
      const keys = await kv.listKeys();
      spinner.stop();
      if (opts.json) return jsonOutput(keys);
      if (keys.length === 0) {
        console.log(chalk.dim('No keys found.'));
        return;
      }
      const rows = [
        [chalk.bold('Name'), chalk.bold('Prefix'), chalk.bold('ID'), chalk.bold('Created')],
        ...keys.map((k) => [
          chalk.cyan(k.name),
          chalk.yellow(k.key_prefix),
          chalk.dim(k.id),
          new Date(k.created_at).toLocaleDateString(),
        ]),
      ];
      console.log(table(rows));
    } catch (err) {
      spinner.stop();
      handleError(err);
    }
  });

keysCmd
  .command('create')
  .description('Create a new user-level API key')
  .option('-n, --name <name>', 'Key name', 'My key')
  .action(async (cmdOpts: { name: string }) => {
    const opts = program.opts();
    const kv = getClient(opts);
    const spinner = ora('Creating key…').start();
    try {
      const key = await kv.createKey({ name: cmdOpts.name });
      spinner.succeed(chalk.green('API key created!'));
      if (opts.json) return jsonOutput(key);
      console.log('\n' + chalk.yellow('⚠  Save this key now — it will NOT be shown again!\n'));
      console.log('  Key:  ' + chalk.bold(chalk.green(key.key)));
      console.log('  ID:   ' + chalk.dim(key.id));
      console.log('  Name: ' + key.name);
    } catch (err) {
      spinner.stop();
      handleError(err);
    }
  });

keysCmd
  .command('revoke <keyId>')
  .description('Revoke a user-level API key')
  .action(async (keyId: string) => {
    const opts = program.opts();
    const kv = getClient(opts);
    const spinner = ora('Revoking key…').start();
    try {
      await kv.revokeKey(keyId);
      spinner.succeed(chalk.green('Key revoked.'));
    } catch (err) {
      spinner.stop();
      handleError(err);
    }
  });

// ─── Store-scoped keys ────────────────────────────────────────────────────────

const storeKeysCmd = program.command('store-keys').description('Manage store-scoped API keys');

storeKeysCmd
  .command('list [storeId]')
  .description('List store-scoped keys')
  .action(async (storeId?: string) => {
    const opts = program.opts();
    const kv = getClient({ ...opts, store: storeId ?? opts.store });
    const spinner = ora('Fetching store keys…').start();
    try {
      const keys = await kv.listStoreKeys(storeId ?? opts.store);
      spinner.stop();
      if (opts.json) return jsonOutput(keys);
      if (keys.length === 0) {
        console.log(chalk.dim('No store keys found.'));
        return;
      }
      const rows = [
        [chalk.bold('Name'), chalk.bold('Prefix'), chalk.bold('ID'), chalk.bold('Created')],
        ...keys.map((k) => [
          chalk.cyan(k.name),
          chalk.yellow(k.key_prefix),
          chalk.dim(k.id),
          new Date(k.created_at).toLocaleDateString(),
        ]),
      ];
      console.log(table(rows));
    } catch (err) {
      spinner.stop();
      handleError(err);
    }
  });

storeKeysCmd
  .command('create [storeId]')
  .description('Create a store-scoped API key')
  .option('-n, --name <name>', 'Key name', 'Store key')
  .action(async (storeId: string | undefined, cmdOpts: { name: string }) => {
    const opts = program.opts();
    const kv = getClient(opts);
    const spinner = ora('Creating store key…').start();
    try {
      const key = await kv.createStoreKey(storeId ?? opts.store, { name: cmdOpts.name });
      spinner.succeed(chalk.green('Store API key created!'));
      if (opts.json) return jsonOutput(key);
      console.log('\n' + chalk.yellow('⚠  Save this key now — it will NOT be shown again!\n'));
      console.log('  Key:      ' + chalk.bold(chalk.green(key.key)));
      console.log('  Store ID: ' + chalk.cyan(key.store_id));
      console.log('  ID:       ' + chalk.dim(key.id));
    } catch (err) {
      spinner.stop();
      handleError(err);
    }
  });

// ─── KV commands ──────────────────────────────────────────────────────────────

const kvCmd = program.command('kv').description('Key-value operations');

kvCmd
  .command('get <key> [storeId]')
  .description('Get a value by key')
  .action(async (key: string, storeId?: string) => {
    const opts = program.opts();
    const kv = getClient(opts);
    const spinner = ora('Fetching…').start();
    try {
      const entry = await kv.get(key, storeId ?? opts.store);
      spinner.stop();
      if (opts.json) return jsonOutput(entry);
      console.log(chalk.bold('Key:     ') + chalk.cyan(entry.key));
      console.log(chalk.bold('Value:   ') + chalk.green(formatValue(entry.value)));
      if (entry.expires_at) {
        console.log(chalk.bold('Expires: ') + chalk.yellow(entry.expires_at));
      }
      console.log(chalk.bold('Updated: ') + chalk.dim(entry.updated_at));
    } catch (err) {
      spinner.stop();
      handleError(err);
    }
  });

kvCmd
  .command('set <key> <value> [storeId]')
  .description('Set a value (value is parsed as JSON if possible)')
  .option('-e, --expires <datetime>', 'Expiry datetime (ISO 8601)')
  .action(async (key: string, rawValue: string, storeId: string | undefined, cmdOpts: { expires?: string }) => {
    const opts = program.opts();
    const kv = getClient(opts);

    let value: unknown = rawValue;
    try { value = JSON.parse(rawValue); } catch { /* keep as string */ }

    const spinner = ora('Storing…').start();
    try {
      const entry = await kv.set(key, value, {
        storeId: storeId ?? opts.store,
        expiresAt: cmdOpts.expires,
      });
      spinner.succeed(chalk.green('Stored!'));
      if (opts.json) return jsonOutput(entry);
      console.log(`  Key: ${chalk.cyan(entry.key)}`);
      console.log(`  Value: ${chalk.green(formatValue(entry.value))}`);
    } catch (err) {
      spinner.stop();
      handleError(err);
    }
  });

kvCmd
  .command('delete <key> [storeId]')
  .alias('del')
  .description('Delete a key')
  .action(async (key: string, storeId?: string) => {
    const opts = program.opts();
    const kv = getClient(opts);
    const spinner = ora('Deleting…').start();
    try {
      const result = await kv.delete(key, storeId ?? opts.store);
      spinner.succeed(chalk.green(`Deleted key: ${chalk.cyan(result.key)}`));
      if (opts.json) return jsonOutput(result);
    } catch (err) {
      spinner.stop();
      handleError(err);
    }
  });

kvCmd
  .command('find [storeId]')
  .description('Find keys matching a pattern')
  .option('-p, --pattern <pattern>', 'Wildcard pattern (default: *)')
  .option('-l, --limit <n>', 'Max results', '500')
  .action(async (storeId: string | undefined, cmdOpts: { pattern?: string; limit: string }) => {
    const opts = program.opts();
    const kv = getClient(opts);
    const spinner = ora('Searching…').start();
    try {
      const result = await kv.find(storeId ?? opts.store, {
        pattern: cmdOpts.pattern,
        limit: parseInt(cmdOpts.limit, 10),
      });
      spinner.stop();
      if (opts.json) return jsonOutput(result);
      console.log(chalk.bold(`Found ${result.count} key(s):`));
      if (result.results.length === 0) {
        console.log(chalk.dim('  (no results)'));
        return;
      }
      const rows = [
        [chalk.bold('Key'), chalk.bold('Value'), chalk.bold('Expires'), chalk.bold('Updated')],
        ...result.results.map((e) => [
          chalk.cyan(e.key),
          chalk.green(formatValue(e.value).slice(0, 40)),
          e.expires_at ? chalk.yellow(new Date(e.expires_at).toLocaleString()) : chalk.dim('never'),
          chalk.dim(new Date(e.updated_at).toLocaleString()),
        ]),
      ];
      console.log(table(rows));
    } catch (err) {
      spinner.stop();
      handleError(err);
    }
  });

program.parse();
