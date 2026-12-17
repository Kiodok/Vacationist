import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { describe, it, expect } from 'vitest';

/**
 * Guards against the PostgREST bulk-insert column-union trap
 * (see .agents/skills/create-example-trip-postgrest-bulk-insert-trap/SKILL.md):
 *
 * When `.insert([row1, row2, ...])` is called with object literals whose key sets
 * differ, PostgREST generates a single shared column list from the union of all keys
 * and fills missing keys on sibling rows with explicit `NULL`, overriding column
 * `DEFAULT` values and failing `NOT NULL` constraints for the entire batch.
 */

function collectTsFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectTsFiles(full));
    } else if (entry.isFile() && entry.name.endsWith('.ts')) {
      results.push(full);
    }
  }
  return results;
}

function getPropertyKeyName(prop: ts.ObjectLiteralElementLike): string | null {
  if (ts.isPropertyAssignment(prop) || ts.isShorthandPropertyAssignment(prop)) {
    if (ts.isIdentifier(prop.name) || ts.isStringLiteral(prop.name) || ts.isNumericLiteral(prop.name)) {
      return prop.name.text;
    }
  }
  return null;
}

interface BulkInsertCheck {
  file: string;
  line: number;
  mismatches: string[];
}

function checkFileForBulkInserts(filePath: string, repoRoot: string): {
  checkedCount: number;
  failures: BulkInsertCheck[];
} {
  const sourceText = fs.readFileSync(filePath, 'utf8');
  const sf = ts.createSourceFile(filePath, sourceText, ts.ScriptTarget.Latest, true);
  let checkedCount = 0;
  const failures: BulkInsertCheck[] = [];

  function visit(node: ts.Node) {
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      node.expression.name.text === 'insert' &&
      node.arguments.length >= 1 &&
      ts.isArrayLiteralExpression(node.arguments[0])
    ) {
      const arr = node.arguments[0];
      const objectElements = arr.elements.filter(ts.isObjectLiteralExpression);
      if (objectElements.length >= 2 && objectElements.length === arr.elements.length) {
        checkedCount += 1;
        const rowKeySets = objectElements.map((obj) => {
          const keys = new Set<string>();
          for (const prop of obj.properties) {
            const name = getPropertyKeyName(prop);
            if (name) keys.add(name);
          }
          return keys;
        });

        const unionKeys = new Set<string>();
        for (const ks of rowKeySets) {
          for (const k of ks) unionKeys.add(k);
        }

        const mismatches: string[] = [];
        rowKeySets.forEach((ks, idx) => {
          const missing = [...unionKeys].filter((k) => !ks.has(k)).sort();
          if (missing.length > 0) {
            mismatches.push(`row[${idx}] is missing keys: ${missing.join(', ')}`);
          }
        });

        if (mismatches.length > 0) {
          const { line } = sf.getLineAndCharacterOfPosition(arr.getStart(sf));
          failures.push({
            file: path.relative(repoRoot, filePath).replace(/\\/g, '/'),
            line: line + 1,
            mismatches,
          });
        }
      }
    }
    ts.forEachChild(node, visit);
  }

  visit(sf);
  return { checkedCount, failures };
}

describe('Edge Function PostgREST bulk .insert([...]) key uniformity', () => {
  it('ensures every multi-row .insert([...]) in supabase/functions uses identical object keys across rows', () => {
    const repoRoot = path.resolve(__dirname, '../../..');
    const functionsDir = path.join(repoRoot, 'supabase', 'functions');
    const files = collectTsFiles(functionsDir);

    let totalChecked = 0;
    const allFailures: BulkInsertCheck[] = [];

    for (const file of files) {
      const { checkedCount, failures } = checkFileForBulkInserts(file, repoRoot);
      totalChecked += checkedCount;
      allFailures.push(...failures);
    }

    // Sanity check so the AST walker can never pass vacuously if paths/patterns change.
    expect(totalChecked).toBeGreaterThanOrEqual(7);

    expect(
      allFailures,
      allFailures
        .map((f) => `${f.file}:${f.line} — ${f.mismatches.join('; ')}`)
        .join('\n'),
    ).toEqual([]);
  });
});
