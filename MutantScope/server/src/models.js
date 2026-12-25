import mongoose from 'mongoose';

const projectSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 100 },
  description: { type: String, default: '', maxlength: 500 },
  exampleId: { type: String, required: true, unique: true },
}, { timestamps: true });

const evaluationSchema = new mongoose.Schema({
  projectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Project', required: true },
  exampleId: { type: String, required: true },
  status: { type: String, enum: ['queued', 'running', 'completed', 'failed'], default: 'queued' },
  phase: { type: String, default: 'queued' },
  progress: { completed: { type: Number, default: 0 }, total: { type: Number, default: 0 } },
  baseline: { status: String, exitCode: Number, durationMs: Number, stdout: String, stderr: String },
  summary: {
    killed: { type: Number, default: 0 },
    survived: { type: Number, default: 0 },
    invalid: { type: Number, default: 0 },
    timeout: { type: Number, default: 0 },
    error: { type: Number, default: 0 },
    score: { type: Number, default: null },
  },
  error: { code: String, message: String },
  startedAt: Date,
  completedAt: Date,
}, { timestamps: true });

const mutantSchema = new mongoose.Schema({
  evaluationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Evaluation', required: true, index: true },
  stableKey: { type: String, required: true },
  operator: { type: String, required: true },
  filePath: { type: String, required: true },
  location: { start: { line: Number, column: Number }, end: { line: Number, column: Number } },
  originalCode: { type: String, required: true },
  mutatedCode: { type: String, required: true },
  status: { type: String, enum: ['KILLED', 'SURVIVED', 'INVALID', 'TIMEOUT', 'ERROR'], required: true },
  reason: String,
  execution: { exitCode: Number, durationMs: Number, stdout: String, stderr: String },
}, { timestamps: true });

mutantSchema.index({ evaluationId: 1, stableKey: 1 }, { unique: true });

export const Project = mongoose.model('Project', projectSchema);
export const Evaluation = mongoose.model('Evaluation', evaluationSchema);
export const Mutant = mongoose.model('Mutant', mutantSchema);
