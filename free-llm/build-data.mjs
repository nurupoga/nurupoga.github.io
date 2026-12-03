#!/usr/bin/env node
// free-llm-matrix のデータを /free-llm/ 用の 1 ファイルにまとめる。
// 使い方: node free-llm/build-data.mjs
// データの正は free-llm-matrix リポジトリ。手で data.json を編集しないこと。

import { readFile, writeFile, access } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const matrixDir =
  process.env.FREE_LLM_MATRIX_DIR ||
  path.resolve(__dirname, '../../free-llm-matrix');

const dataDir = path.join(matrixDir, 'data');
const providersPath = path.join(dataDir, 'providers.json');
const harnessesPath = path.join(dataDir, 'harnesses.json');
const matrixPath = path.join(dataDir, 'matrix.json');
const buildScript = path.join(matrixDir, 'scripts', 'build-matrix.mjs');
const outPath = path.join(__dirname, 'data.json');

async function exists(p) {
  try {
    await access(p);
    return true;
  } catch {
    return false;
  }
}

async function readJson(p) {
  const text = await readFile(p, 'utf8');
  return JSON.parse(text);
}

async function ensureSources() {
  const required = [providersPath, harnessesPath, matrixPath];
  const missing = [];
  for (const p of required) {
    if (!(await exists(p))) missing.push(p);
  }
  if (missing.length === 0) return;

  if (!(await exists(buildScript))) {
    throw new Error(
      `データが見つかりません: ${missing.join(', ')}\n` +
        `再生成スクリプトもありません: ${buildScript}\n` +
        `FREE_LLM_MATRIX_DIR でリポジトリの場所を指定してください。`
    );
  }

  console.log(`データが無いため再生成します: node ${buildScript}`);
  const result = spawnSync(process.execPath, [buildScript], {
    cwd: matrixDir,
    stdio: 'inherit',
    timeout: 120_000,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`build-matrix.mjs が終了コード ${result.status} で失敗しました。`);
  }

  for (const p of required) {
    if (!(await exists(p))) {
      throw new Error(`再生成後もファイルが見つかりません: ${p}`);
    }
  }
}

function assertArray(value, name) {
  if (!Array.isArray(value)) {
    throw new Error(`${name} が配列ではありません。データ形式を確認してください。`);
  }
}

async function main() {
  await ensureSources();

  const [providersDoc, harnessesDoc, matrixDoc] = await Promise.all([
    readJson(providersPath),
    readJson(harnessesPath),
    readJson(matrixPath),
  ]);

  const providers = providersDoc.providers ?? providersDoc;
  const harnesses = harnessesDoc.harnesses ?? harnessesDoc;
  const rows = matrixDoc.rows ?? matrixDoc;

  assertArray(providers, 'providers');
  assertArray(harnesses, 'harnesses');
  assertArray(rows, 'rows');

  const generatedAt =
    matrixDoc.meta?.generatedAt || new Date().toISOString();

  const output = {
    generatedAt,
    providers,
    harnesses,
    rows,
  };

  await writeFile(outPath, JSON.stringify(output, null, 2) + '\n', 'utf8');

  console.log(
    `書き出しました: ${outPath}\n` +
      `  providers: ${providers.length}\n` +
      `  harnesses: ${harnesses.length}\n` +
      `  rows: ${rows.length}\n` +
      `  generatedAt: ${generatedAt}`
  );
}

main().catch((error) => {
  console.error(`[build-data] 失敗: ${error.message}`);
  process.exitCode = 1;
});
