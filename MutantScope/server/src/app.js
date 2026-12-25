import express from 'express';
import cors from 'cors';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Project, Evaluation, Mutant } from './models.js';
import { getExample, examples } from './examples.js';
import { AppError, errorHandler } from './errors.js';
import { config } from './config.js';
import mongoose from 'mongoose';

const app = express();
const asyncHandler = (handler) => (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
app.use(cors({ origin: config.clientOrigin }));
app.use(express.json({ limit: '100kb' }));
app.use((req, _res, next) => { req.id = crypto.randomUUID(); next(); });

function requireString(value, name, max = 100) {
  if (typeof value !== 'string' || !value.trim() || value.length > max) throw new AppError(400, 'INVALID_INPUT', `${name} is required.`);
  return value.trim();
}

app.get('/api/v1/health', (_req, res) => res.json({ status: 'ok', database: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected' }));

app.get('/api/v1/examples', (_req, res) => res.json({ data: Object.values(examples).map(({ id, name, description }) => ({ id, name, description })) }));

app.get('/api/v1/projects', asyncHandler(async (_req, res) => {
  const projects = await Project.find().sort({ updatedAt: -1 }).lean();
  res.json({ data: projects });
}));

app.post('/api/v1/projects', asyncHandler(async (req, res) => {
  const name = requireString(req.body.name, 'name');
  const exampleId = requireString(req.body.exampleId, 'exampleId');
  if (!getExample(exampleId)) throw new AppError(422, 'UNKNOWN_EXAMPLE', 'The selected example is not supported.');
  const project = await Project.create({ name, exampleId, description: typeof req.body.description === 'string' ? req.body.description.slice(0, 500) : '' });
  res.status(201).json({ data: project });
}));

app.get('/api/v1/evaluations', asyncHandler(async (_req, res) => {
  const evaluations = await Evaluation.find().sort({ createdAt: -1 }).limit(50).lean();
  res.json({ data: evaluations });
}));

app.post('/api/v1/evaluations', asyncHandler(async (req, res) => {
  const exampleId = requireString(req.body.exampleId, 'exampleId');
  const example = getExample(exampleId);
  if (!example) throw new AppError(422, 'UNKNOWN_EXAMPLE', 'The selected example is not supported.');
  let project = await Project.findOne({ exampleId });
  if (!project) project = await Project.create({ name: example.name, description: example.description, exampleId });
  const evaluation = await Evaluation.create({ projectId: project._id, exampleId });
  const worker = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'worker.js');
  const child = spawn(process.execPath, [worker, String(evaluation._id)], { detached: true, stdio: 'ignore', windowsHide: true });
  child.unref();
  res.status(202).json({ data: evaluation });
}));

app.get('/api/v1/evaluations/:id', asyncHandler(async (req, res) => {
  const evaluation = await Evaluation.findById(req.params.id).lean();
  if (!evaluation) throw new AppError(404, 'NOT_FOUND', 'Evaluation was not found.');
  res.json({ data: evaluation });
}));

app.get('/api/v1/evaluations/:id/mutants', asyncHandler(async (req, res) => {
  const evaluation = await Evaluation.exists({ _id: req.params.id });
  if (!evaluation) throw new AppError(404, 'NOT_FOUND', 'Evaluation was not found.');
  const filter = { evaluationId: req.params.id };
  if (typeof req.query.status === 'string' && ['KILLED', 'SURVIVED', 'INVALID', 'TIMEOUT', 'ERROR'].includes(req.query.status)) filter.status = req.query.status;
  const mutants = await Mutant.find(filter).sort({ createdAt: 1 }).lean();
  res.json({ data: mutants });
}));

app.get('/api/v1/evaluations/:id/mutants/:mutantId', asyncHandler(async (req, res) => {
  const mutant = await Mutant.findOne({ _id: req.params.mutantId, evaluationId: req.params.id }).lean();
  if (!mutant) throw new AppError(404, 'NOT_FOUND', 'Mutant was not found.');
  res.json({ data: mutant });
}));

app.use((req, _res, next) => next(new AppError(404, 'NOT_FOUND', 'Route was not found.')));
app.use(errorHandler);

export default app;
