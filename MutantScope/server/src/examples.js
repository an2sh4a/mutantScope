import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const examplesRoot = path.resolve(here, '../examples');

export const examples = {
  calculator: {
    id: 'calculator',
    name: 'Calculator boundaries',
    description: 'A small module with relational, arithmetic, boolean and conditional behavior.',
    sourceFile: 'calculator.cjs',
    testFile: 'test.cjs',
    command: ['node', 'test.cjs'],
  },
};

export function getExample(id) {
  return examples[id] || null;
}

export async function copyExample(id, destination) {
  const example = getExample(id);
  if (!example) throw new Error(`Unknown example: ${id}`);
  await fs.mkdir(destination, { recursive: true });
  for (const file of [example.sourceFile, example.testFile]) {
    await fs.copyFile(path.join(examplesRoot, id, file), path.join(destination, file));
  }
  return example;
}
