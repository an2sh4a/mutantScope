import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';

const API = import.meta.env.VITE_API_URL || 'http://localhost:4000/api/v1';
const api = async (url, options) => {
  const response = await fetch(`${API}${url}`, { headers: { 'Content-Type': 'application/json' }, ...options });
  const body = await response.json();
  if (!response.ok) throw new Error(body.error?.message || 'Request failed');
  return body.data;
};

function Status({ value }) { return <span className={`status status-${String(value).toLowerCase()}`}>{value}</span>; }

function App() {
  const [examples, setExamples] = useState([]);
  const [history, setHistory] = useState([]);
  const [selectedExample, setSelectedExample] = useState('calculator');
  const [evaluation, setEvaluation] = useState(null);
  const [mutants, setMutants] = useState([]);
  const [selectedMutant, setSelectedMutant] = useState(null);
  const [error, setError] = useState('');

  const loadHistory = () => api('/evaluations').then(setHistory).catch((e) => setError(e.message));
  useEffect(() => { api('/examples').then(setExamples).catch((e) => setError(e.message)); loadHistory(); }, []);
  useEffect(() => {
    if (!evaluation || ['completed', 'failed'].includes(evaluation.status)) return undefined;
    const timer = setInterval(async () => {
      try { const latest = await api(`/evaluations/${evaluation._id}`); setEvaluation(latest); if (latest.status === 'completed' || latest.status === 'failed') { clearInterval(timer); loadHistory(); } } catch (e) { setError(e.message); }
    }, 1000);
    return () => clearInterval(timer);
  }, [evaluation?._id, evaluation?.status]);
  useEffect(() => {
    if (!evaluation?._id) return;
    api(`/evaluations/${evaluation._id}/mutants`).then(setMutants).catch((e) => setError(e.message));
  }, [evaluation?._id, evaluation?.status]);

  const start = async () => {
    setError(''); setSelectedMutant(null);
    try { const created = await api('/evaluations', { method: 'POST', body: JSON.stringify({ exampleId: selectedExample }) }); setEvaluation(created); setMutants([]); } catch (e) { setError(e.message); }
  };
  const openHistory = async (id) => { try { setEvaluation(await api(`/evaluations/${id}`)); } catch (e) { setError(e.message); } };
  const summary = evaluation?.summary || {};

  return <div className="shell">
    <aside className="sidebar"><div className="brand"><span className="brand-mark">t</span><span>tScope</span></div><p className="eyebrow">MUTATION TESTING</p><nav><a className="active">Workspace</a><a onClick={() => document.getElementById('history')?.scrollIntoView()}>Evaluation history</a></nav><div className="side-note"><strong>Restricted execution</strong><p>Tests run outside Express in a disposable Docker workspace with network disabled.</p></div></aside>
    <main className="main">
      <header className="topbar"><div><p className="eyebrow">DEVELOPER QUALITY</p><h1>Mutation workspace</h1></div><div className="health"><span className="dot" /> API ready</div></header>
      {error && <div className="alert"><strong>Action failed.</strong> {error}<button onClick={() => setError('')}>Dismiss</button></div>}
      <section className="hero panel"><div><p className="eyebrow">ACTUAL EXECUTION</p><h2>Find the behavior your tests miss.</h2><p>Select a supported JavaScript example. tScope runs its original tests, creates AST-based source mutations, executes each mutation in isolation, and records the evidence.</p></div><button className="primary" onClick={start} disabled={!selectedExample || (evaluation && ['queued', 'running'].includes(evaluation.status))}>Run evaluation</button></section>
      <section className="grid two">
        <div className="panel"><div className="section-head"><div><p className="eyebrow">SOURCE FIXTURES</p><h2>Choose an example</h2></div><span className="muted">Predefined and reproducible</span></div>{examples.map((example) => <button key={example.id} className={`example ${selectedExample === example.id ? 'selected' : ''}`} onClick={() => setSelectedExample(example.id)}><span className="example-icon">JS</span><span><strong>{example.name}</strong><small>{example.description}</small></span><span className="radio">{selectedExample === example.id ? '●' : '○'}</span></button>)}</div>
        <div className="panel"><div className="section-head"><div><p className="eyebrow">CURRENT EVALUATION</p><h2>{evaluation ? `Run ${String(evaluation._id).slice(-8)}` : 'No run selected'}</h2></div>{evaluation && <Status value={evaluation.status.toUpperCase()} />}</div>{evaluation ? <><div className="phase"><span className={evaluation.status !== 'failed' ? 'phase-on' : ''}>●</span> {evaluation.phase || evaluation.status}</div><div className="progress-track"><div style={{ width: `${evaluation.progress?.total ? (evaluation.progress.completed / evaluation.progress.total) * 100 : evaluation.status === 'completed' ? 100 : 8}%` }} /></div><div className="progress-meta"><span>{evaluation.progress?.completed || 0} / {evaluation.progress?.total || '—'} mutants</span><span>{evaluation.status === 'completed' ? 'Complete' : 'Working'}</span></div>{evaluation.error && <p className="danger">{evaluation.error.message}</p>}</> : <div className="empty">Start an evaluation to see baseline validation, generation, execution, and scoring progress here.</div>}</div>
      </section>
      {evaluation?.status === 'completed' && <section className="panel results"><div className="section-head"><div><p className="eyebrow">EVALUATION SUMMARY</p><h2>Mutation score</h2></div><div className="score">{summary.score == null ? 'N/A' : `${summary.score}%`}<small>{summary.killed || 0} killed / {(summary.killed || 0) + (summary.survived || 0)} valid</small></div></div><div className="metrics"><Metric label="Killed" value={summary.killed} kind="killed" /><Metric label="Survived" value={summary.survived} kind="survived" /><Metric label="Invalid" value={summary.invalid} kind="invalid" /><Metric label="Timeout" value={summary.timeout} kind="timeout" /></div><div className="mutants-head"><h3>Mutant evidence</h3><span className="muted">{mutants.length} source transformations</span></div><div className="mutant-list">{mutants.map((mutant) => <button className={`mutant-row ${selectedMutant?._id === mutant._id ? 'selected' : ''}`} key={mutant._id} onClick={() => setSelectedMutant(mutant)}><Status value={mutant.status} /><span><strong>{mutant.operator}</strong><small>{mutant.filePath}:{mutant.location?.start?.line} · {mutant.originalCode} → {mutant.mutatedCode}</small></span><span className="arrow">›</span></button>)}</div>{selectedMutant && <div className="detail"><div className="detail-head"><h3>Mutant detail</h3><Status value={selectedMutant.status} /></div><p>{selectedMutant.reason}</p><div className="code-grid"><Code title="Original" value={selectedMutant.originalCode} /><Code title="Mutated" value={selectedMutant.mutatedCode} /></div>{selectedMutant.execution && <pre>{selectedMutant.execution.stderr || selectedMutant.execution.stdout || 'No test output.'}</pre>}</div>}</section>}
      <section id="history" className="panel"><div className="section-head"><div><p className="eyebrow">PERSISTED RUNS</p><h2>Evaluation history</h2></div><button className="ghost" onClick={loadHistory}>Refresh</button></div>{history.length ? <div className="history-list">{history.map((item) => <button className="history-row" key={item._id} onClick={() => openHistory(item._id)}><span><strong>{item.exampleId}</strong><small>{new Date(item.createdAt).toLocaleString()}</small></span><Status value={item.status.toUpperCase()} /><strong>{item.summary?.score == null ? '—' : `${item.summary.score}%`}</strong></button>)}</div> : <div className="empty">Completed and failed evaluations will appear here after the first run.</div>}</section>
      <footer>tScope MVP · AST transformations · restricted worker execution · MongoDB persistence</footer>
    </main>
  </div>;
}

function Metric({ label, value, kind }) { return <div className="metric"><span className={`metric-dot ${kind}`} /><strong>{value || 0}</strong><small>{label}</small></div>; }
function Code({ title, value }) { return <div><label>{title}</label><pre className="code">{value}</pre></div>; }
createRoot(document.getElementById('root')).render(<App />);
