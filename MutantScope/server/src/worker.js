import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { connectDatabase, disconnectDatabase } from './db.js';
import { config } from './config.js';
import { Evaluation, Mutant } from './models.js';
import { copyExample, getExample } from './examples.js';
import { generateMutants, scoreMutants } from './mutationEngine.js';
import { executeInRestrictedContainer } from './execution.js';

const evaluationId = process.argv[2];
const workerDir = path.dirname(fileURLToPath(import.meta.url));

async function update(id, update) {
  return Evaluation.findByIdAndUpdate(id, update, { new: true });
}

async function run() {
  if (!evaluationId) throw new Error('Missing evaluation id');
  await connectDatabase();
  const evaluation = await Evaluation.findById(evaluationId);
  if (!evaluation) throw new Error('Evaluation not found');
  const example = getExample(evaluation.exampleId);
  if (!example) throw new Error('Example not found');
  const workspace = path.join(config.workspaceRoot, String(evaluation._id));
  await fs.rm(workspace, { recursive: true, force: true });
  await fs.mkdir(workspace, { recursive: true });
  try {
    await update(evaluationId, { status: 'running', phase: 'baseline', startedAt: new Date() });
    await copyExample(evaluation.exampleId, workspace);
    const baseline = await executeInRestrictedContainer(workspace, example.command);
    await update(evaluationId, { baseline: { status: baseline.exitCode === 0 ? 'passed' : 'failed', ...baseline } });
    if (baseline.timedOut || baseline.exitCode !== 0 || baseline.spawnError) {
      await update(evaluationId, { status: 'failed', phase: 'baseline-failed', error: { code: 'BASELINE_FAILED', message: 'The original test suite did not pass.' }, completedAt: new Date() });
      return;
    }

    await update(evaluationId, { phase: 'generating' });
    const sourcePath = path.join(workspace, example.sourceFile);
    const source = await fs.readFile(sourcePath, 'utf8');
    const generated = generateMutants(source, example.sourceFile, config.maxMutants);
    await update(evaluationId, { phase: 'executing', progress: { completed: 0, total: generated.length } });
    const inserted = [];
    for (const mutant of generated) {
      inserted.push(await Mutant.create({ ...mutant, evaluationId, status: 'INVALID', reason: 'Generated; awaiting execution.' }));
    }
    const statuses = [];
    for (let index = 0; index < generated.length; index += 1) {
      const mutant = generated[index];
      const mutantWorkspace = path.join(workspace, `mutant-${index}`);
      await fs.mkdir(mutantWorkspace, { recursive: true });
      await fs.copyFile(path.join(workspace, example.sourceFile), path.join(mutantWorkspace, example.sourceFile));
      await fs.copyFile(path.join(workspace, example.testFile), path.join(mutantWorkspace, example.testFile));
      await fs.writeFile(path.join(mutantWorkspace, example.sourceFile), mutant.source, 'utf8');
      const result = await executeInRestrictedContainer(mutantWorkspace, example.command);
      let status = 'ERROR';
      let reason = 'Execution infrastructure failed.';
      if (result.timedOut) { status = 'TIMEOUT'; reason = 'Mutant execution exceeded the time limit.'; }
      else if (result.spawnError) { status = 'ERROR'; }
      else if (result.exitCode === 0) { status = 'SURVIVED'; reason = 'The original tests passed with this mutation applied.'; }
      else { status = 'KILLED'; reason = 'The original tests failed with this mutation applied.'; }
      statuses.push(status);
      await Mutant.findOneAndUpdate({ evaluationId, stableKey: mutant.stableKey }, {
        status, reason, execution: { exitCode: result.exitCode, durationMs: result.durationMs, stdout: result.stdout, stderr: result.stderr },
      });
      await update(evaluationId, { progress: { completed: index + 1, total: generated.length } });
      await fs.rm(mutantWorkspace, { recursive: true, force: true });
    }
    const summary = scoreMutants(statuses);
    await update(evaluationId, { status: 'completed', phase: 'completed', summary, completedAt: new Date() });
    await fs.rm(workspace, { recursive: true, force: true });
  } catch (error) {
    await update(evaluationId, { status: 'failed', phase: 'failed', error: { code: 'WORKER_FAILED', message: error.message }, completedAt: new Date() });
    await fs.rm(workspace, { recursive: true, force: true });
  } finally {
    await disconnectDatabase();
  }
}

run().catch(async (error) => {
  try {
    await connectDatabase();
    await update(evaluationId, { status: 'failed', phase: 'failed', error: { code: 'WORKER_FAILED', message: error.message }, completedAt: new Date() });
    await disconnectDatabase();
  } finally {
    process.exitCode = 1;
  }
});
