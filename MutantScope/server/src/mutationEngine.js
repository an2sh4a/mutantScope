import parser from '@babel/parser';
import generator from '@babel/generator';
import traverseModule from '@babel/traverse';
import crypto from 'node:crypto';

const traverse = traverseModule.default || traverseModule;
const generate = generator.default || generator;

const parseOptions = {
  sourceType: 'unambiguous',
  plugins: ['jsx', 'typescript', 'classProperties', 'optionalChaining', 'nullishCoalescingOperator'],
};

const relational = { '<': ['<=', '>', '>='], '<=': ['<', '>', '>='], '>': ['>=', '<', '<='], '>=': ['>', '<', '<='] };
const arithmetic = { '+': ['-'], '-': ['+'], '*': ['/'], '/': ['*'] };
const boolean = { '&&': ['||'], '||': ['&&'] };
const boundary = { '<': '<=', '<=': '<', '>': '>=', '>=': '>' };

function loc(node) {
  return { start: { line: node.loc?.start.line || 0, column: node.loc?.start.column || 0 }, end: { line: node.loc?.end.line || 0, column: node.loc?.end.column || 0 } };
}

function stableKey(filePath, operator, node, mutated) {
  return crypto.createHash('sha1').update(JSON.stringify({ filePath, operator, loc: loc(node), mutated })).digest('hex');
}

function candidate({ filePath, operator, node, originalCode, mutatedCode, ast }) {
  return {
    stableKey: stableKey(filePath, operator, node, mutatedCode),
    operator,
    filePath,
    location: loc(node),
    originalCode,
    mutatedCode,
    source: generate(ast, { retainLines: false }).code,
  };
}

export function generateMutants(source, filePath = 'source.js', maxMutants = 100) {
  const ast = parser.parse(source, parseOptions);
  const mutants = [];
  const seen = new Set();
  const add = (operator, path, nextOperator) => {
    if (mutants.length >= maxMutants) return;
    const originalCode = path.node.operator;
    const cloned = parser.parse(source, parseOptions);
    let target;
    traverse(cloned, {
      BinaryExpression(p) {
        if (!target && p.node.loc?.start.line === path.node.loc?.start.line && p.node.loc?.start.column === path.node.loc?.start.column) target = p;
      },
      LogicalExpression(p) {
        if (!target && p.node.loc?.start.line === path.node.loc?.start.line && p.node.loc?.start.column === path.node.loc?.start.column) target = p;
      },
    });
    if (!target) return;
    target.node.operator = nextOperator;
    const item = candidate({ filePath, operator, node: path.node, originalCode, mutatedCode: nextOperator, ast: cloned });
    if (!seen.has(item.stableKey)) { seen.add(item.stableKey); mutants.push(item); }
  };

  traverse(ast, {
    BinaryExpression(path) {
      const op = path.node.operator;
      if (relational[op]) for (const next of relational[op]) add('relational', path, next);
      if (arithmetic[op]) for (const next of arithmetic[op]) add('arithmetic', path, next);
      const parent = path.parentPath;
      if (boundary[op] && parent?.isIfStatement?.() && parent.node.test === path.node) add('conditional-boundary', path, boundary[op]);
    },
    LogicalExpression(path) {
      const op = path.node.operator;
      if (boolean[op]) for (const next of boolean[op]) add('boolean-negation', path, next);
    },
  });
  return mutants;
}

export function scoreMutants(statuses) {
  const counts = { killed: 0, survived: 0, invalid: 0, timeout: 0, error: 0 };
  for (const status of statuses) counts[status.toLowerCase()] = (counts[status.toLowerCase()] || 0) + 1;
  const valid = counts.killed + counts.survived;
  return { ...counts, score: valid ? Number(((counts.killed / valid) * 100).toFixed(2)) : null };
}
