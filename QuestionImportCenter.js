import React, { useCallback, useEffect, useState } from 'react';
import api from '../../services/api';
import './QuestionImportCenter.css';

const errorText = (error, fallback) => error.response?.data?.message || fallback;
const readableImportError = (message) => /^(database connection failed|mongodb stayed unreachable)/i.test(String(message || ''))
  ? 'Could not reach the configured MongoDB database. Check the backend MONGODB_URI and database availability, then retry.'
  : message;
const editorFromRow = (row) => ({
  questionText: row.questionText || '', options: row.options?.length ? [...row.options] : ['', ''], correctAnswer: row.correctAnswer ?? '',
  subject: row.subject || 'General', topic: row.topic || 'General', difficulty: row.difficulty || 'medium',
  explanation: row.explanation || '', included: Boolean(row.included)
});

const QuestionImportCenter = () => {
  const [file, setFile] = useState(null);
  const [defaultSubject, setDefaultSubject] = useState('');
  const [processingMode, setProcessingMode] = useState('text');
  const [extractionConfig, setExtractionConfig] = useState({
    questionFormat: 'number-dot', optionFormat: 'letter-paren', answerKeyLabel: 'Answer Key'
  });
  const [uploading, setUploading] = useState(false);
  const [batchId, setBatchId] = useState('');
  const [batch, setBatch] = useState(null);
  const [rows, setRows] = useState([]);
  const [history, setHistory] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1, total: 0 });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [editor, setEditor] = useState(null);
  const [savingRow, setSavingRow] = useState(false);
  const processingBatchId = batch?.status === 'processing' ? batch.batchId : null;

  const loadHistory = useCallback(async () => {
    try {
      const response = await api.get('/questions/imports', { params: { limit: 20 } });
      setHistory(response.data.batches || []);
    } catch (requestError) {
      setError(errorText(requestError, 'Import history could not be loaded.'));
    }
  }, []);

  const loadBatch = useCallback(async (id, page = 1, silent = false) => {
    if (!silent) setLoading(true);
    setError('');
    try {
      const response = await api.get('/questions/imports/' + encodeURIComponent(id), { params: { page, limit: 50 } });
      setBatchId(response.data.batch.batchId);
      setBatch(response.data.batch);
      if (response.data.batch.fileType === 'pdf') {
        setProcessingMode(response.data.batch.processingMode || 'text');
        setExtractionConfig(response.data.batch.extractionConfig || {
          questionFormat: 'number-dot', optionFormat: 'letter-paren', answerKeyLabel: 'Answer Key'
        });
      }
      setRows(response.data.rows || []);
      setPagination(response.data.pagination || { page: 1, totalPages: 1, total: 0 });
    } catch (requestError) {
      setError(errorText(requestError, 'This import batch could not be loaded.'));
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => { loadHistory(); }, [loadHistory]);

  useEffect(() => {
    if (!processingBatchId) return undefined;
    const timer = window.setInterval(() => {
      loadBatch(processingBatchId, 1, true);
      loadHistory();
    }, 2000);
    return () => window.clearInterval(timer);
  }, [processingBatchId, loadBatch, loadHistory]);

  const downloadFile = async (url, fallbackName) => {
    setError('');
    try {
      const response = await api.get(url, { responseType: 'blob' });
      const blobUrl = window.URL.createObjectURL(new Blob([response.data]));
      const anchor = document.createElement('a');
      anchor.href = blobUrl;
      anchor.download = fallbackName;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.URL.revokeObjectURL(blobUrl);
    } catch (requestError) {
      setError(errorText(requestError, 'The download could not be prepared.'));
    }
  };

  const uploadForPreview = async (event) => {
    event.preventDefault();
    if (!file) { setError('Choose an .xlsx, .csv, or .pdf file first.'); return; }
    const uploadForm = event.currentTarget;
    const form = new FormData();
    form.append('file', file);
    if (defaultSubject.trim()) form.append('defaultSubject', defaultSubject.trim());
    if (/\.pdf$/i.test(file.name)) {
      form.append('processingMode', processingMode);
      form.append('extractionConfig', JSON.stringify(extractionConfig));
    }
    setUploading(true);
    setError('');
    setNotice('');
    try {
      const response = await api.post('/questions/imports/preview', form, { timeout: 120000 });
      setFile(null);
      uploadForm.reset();
      await loadBatch(response.data.batch.batchId);
      await loadHistory();
      setNotice(response.data.batch.status === 'processing'
        ? 'PDF uploaded securely. Extraction is processing in the background; this preview will update automatically.'
        : 'Preview is ready. Review the rows and confirm when you are ready to import.');
    } catch (requestError) {
      const existingBatchId = requestError.response?.data?.batchId;
      if (existingBatchId) await loadBatch(existingBatchId);
      setError(errorText(requestError, 'The file could not be processed.'));
    } finally {
      setUploading(false);
    }
  };

  const retryPdfProcessing = async () => {
    if (!batch) return;
    setLoading(true);
    setError('');
    try {
      await api.post('/questions/imports/' + encodeURIComponent(batch.batchId) + '/retry', {
        processingMode, extractionConfig
      });
      await loadBatch(batch.batchId);
      await loadHistory();
      setNotice('PDF processing was restarted.');
    } catch (requestError) {
      setError(errorText(requestError, 'PDF processing could not be retried.'));
    } finally {
      setLoading(false);
    }
  };

  const saveEditor = async (event) => {
    event.preventDefault();
    setSavingRow(true);
    setError('');
    try {
      const { questionText, options, correctAnswer, subject, topic, difficulty, explanation, included } = editor;
      const response = await api.patch('/questions/imports/' + encodeURIComponent(batchId) + '/rows/' + editor.row._id, {
        questionText, options, correctAnswer, subject, topic, difficulty, explanation, included
      });
      setRows((current) => current.map((row) => row._id === response.data.row._id ? response.data.row : row));
      setBatch((current) => ({ ...current, validRows: response.data.validRows, duplicateCount: response.data.duplicateCount }));
      setEditor(null);
      setNotice('Import row updated.');
    } catch (requestError) {
      setError(errorText(requestError, 'The row could not be updated.'));
    } finally {
      setSavingRow(false);
    }
  };

  const setIncluded = async (row, included) => {
    try {
      const response = await api.patch('/questions/imports/' + encodeURIComponent(batchId) + '/rows/' + row._id, {
        ...editorFromRow(row), included
      });
      setRows((current) => current.map((item) => item._id === row._id ? response.data.row : item));
      setBatch((current) => ({ ...current, validRows: response.data.validRows, duplicateCount: response.data.duplicateCount }));
    } catch (requestError) {
      setError(errorText(requestError, 'The row selection could not be updated.'));
    }
  };

  const confirmImport = async () => {
    if (!batch) return;
    const retrying = batch.status === 'partial_failed';
    if (!retrying && !window.confirm(`Import ${batch.validRows} selected question(s)? They will be inactive until you review and approve them.`)) return;
    setLoading(true);
    setError('');
    if (retrying) setNotice(`Retrying ${batch.failedCount || 0} failed row(s). Already saved questions will be kept.`);
    try {
      const response = await api.post('/questions/imports/' + encodeURIComponent(batch.batchId) + '/confirm', {}, { timeout: 120000 });
      setNotice(`Import finished: ${response.data.counts.imported} imported, ${response.data.counts.skipped} skipped, ${response.data.counts.duplicates} duplicates, ${response.data.counts.failed} failed.`);
      await loadBatch(batch.batchId);
      await loadHistory();
    } catch (requestError) {
      setError(errorText(requestError, 'The import could not be confirmed.'));
    } finally {
      setLoading(false);
    }
  };

  const rollback = async () => {
    if (!batch || !window.confirm('Roll back questions from this batch when they have not been edited, assigned to an exam, or used in results?')) return;
    setLoading(true);
    setError('');
    try {
      const response = await api.post('/questions/imports/' + encodeURIComponent(batch.batchId) + '/rollback');
      setNotice(`Rollback removed ${response.data.counts.rolledBack} question(s); ${response.data.counts.rollbackSkipped} were kept because they are in use or changed.`);
      await loadBatch(batch.batchId);
      await loadHistory();
    } catch (requestError) {
      setError(errorText(requestError, 'The batch could not be rolled back.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="question-import-page">
      <div className="question-import-alert question-import-warning" role="note">
        Imported CSV questions enter the question bank as inactive and pending review. Importing a file alone does not attach it to an exam or make it part of the student paper. After import, open <a href="/admin/questions">Question Bank</a>, approve and activate the questions, then attach them to the intended exam. The exam must also be active to appear in the student exam list.
      </div>
      <header className="question-import-hero">
        <div><span className="question-import-kicker">Question Bank</span><h2>Import Center</h2><p>Upload a spreadsheet or PDF, review every extraction, and confirm before questions enter the bank.</p></div>
        <div className="question-import-downloads">
          <button type="button" className="btn btn-secondary" onClick={() => downloadFile('/questions/imports/template.xlsx', 'question-import-template.xlsx')}>Download XLSX template</button>
          <button type="button" className="btn btn-secondary" onClick={() => downloadFile('/questions/imports/template.csv', 'question-import-template.csv')}>Download CSV template</button>
        </div>
      </header>

      {error ? <div className="question-import-alert error" role="alert">{error}</div> : null}
      {notice ? <div className="question-import-alert success" role="status">{notice}<button type="button" onClick={() => setNotice('')} aria-label="Dismiss">×</button></div> : null}

      <section className="question-import-panel">
        <div className="question-import-section-heading"><div><h3>Upload a question file</h3><p>XLSX, CSV, or PDF up to 10 MB. PDF text extraction uses Apache PDFBox.</p></div></div>
        <form className="question-import-upload-form" onSubmit={uploadForPreview}>
          <label><span>Question file</span><input type="file" accept=".xlsx,.csv,.pdf,application/pdf" onChange={(event) => setFile(event.target.files?.[0] || null)} /></label>
          <label><span>Default subject <small>(optional)</small></span><input maxLength="100" value={defaultSubject} onChange={(event) => setDefaultSubject(event.target.value)} placeholder="Used when a row has no subject" /></label>
          {file && /\.pdf$/i.test(file.name) ? (
            <div className="question-import-pdf-settings">
              <label><span>PDF processing</span><select value={processingMode} onChange={(event) => setProcessingMode(event.target.value)}><option value="text">Text-based PDF (PDFBox)</option><option value="ocr">Scanned PDF (OCR)</option></select></label>
              <label><span>Question numbering</span><select value={extractionConfig.questionFormat} onChange={(event) => setExtractionConfig({ ...extractionConfig, questionFormat: event.target.value })}><option value="number-dot">1. Question</option><option value="number-paren">1) Question</option><option value="q-number">Q1: Question</option><option value="question-number">Question 1: Question</option></select></label>
              <label><span>Option markers</span><select value={extractionConfig.optionFormat} onChange={(event) => setExtractionConfig({ ...extractionConfig, optionFormat: event.target.value })}><option value="letter-paren">A) Option</option><option value="letter-dot">A. Option</option><option value="number-dot">1. Option</option><option value="number-paren">1) Option</option></select></label>
              <label><span>Answer key heading</span><input maxLength="40" value={extractionConfig.answerKeyLabel} onChange={(event) => setExtractionConfig({ ...extractionConfig, answerKeyLabel: event.target.value })} placeholder="Answer Key" /></label>
            </div>
          ) : null}
          <button type="submit" className="btn btn-primary" disabled={uploading}>{uploading ? 'Uploading…' : 'Upload and preview'}</button>
        </form>
        <p className="question-import-safety-note">Imported questions start inactive and pending review. Only an administrator can confirm an import. OCR requires Tesseract installed on the API server.</p>
      </section>

      <section className="question-import-panel">
        <div className="question-import-section-heading"><div><h3>Import history</h3><p>Batch identifiers make previews, results, and rollback traceable.</p></div><button type="button" className="btn btn-secondary" onClick={loadHistory}>Refresh</button></div>
        {history.length ? (
          <div className="question-import-history-wrap"><table className="question-import-table"><thead><tr><th>Batch</th><th>File</th><th>Created</th><th>Status</th><th>Counts</th><th /></tr></thead><tbody>
            {history.map((item) => <tr key={item._id}><td><code>{item.batchId}</code></td><td>{item.originalName}<small>{item.fileType.toUpperCase()}</small></td><td>{new Date(item.createdAt).toLocaleString()}</td><td><span className={'question-import-status ' + item.status}>{item.status.replace('_', ' ')}</span></td><td>{item.importedCount || 0} imported · {item.duplicateCount || 0} duplicates · {item.failedCount || 0} failed</td><td><button type="button" className="question-import-link-button" onClick={() => loadBatch(item.batchId)}>Open</button></td></tr>)}
          </tbody></table></div>
        ) : <div className="question-import-empty">No import batches yet. Upload a file to create a preview.</div>}
      </section>

      {batch ? (
        <section className="question-import-panel question-import-preview">
          <div className="question-import-section-heading"><div><span className="question-import-kicker">Batch {batch.batchId}</span><h3>Preview: {batch.originalName}</h3><p>{batch.totalRows} rows{batch.fileType === 'pdf' ? ` · ${batch.pageCount || 0} PDF page(s) · ${batch.processingMode === 'ocr' ? 'OCR' : 'PDFBox text'}` : ''} · {batch.status.replace('_', ' ')}</p></div>
            <div className="question-import-batch-actions">
              <button type="button" className="btn btn-secondary" onClick={() => downloadFile(`/questions/imports/${encodeURIComponent(batch.batchId)}/errors.csv`, `question-import-${batch.batchId}-errors.csv`)}>Download error report</button>
              {batch.status === 'processing' ? <span className="question-import-processing" role="status">PDF processing…</span> : null}
              {batch.status === 'failed' && batch.fileType === 'pdf' ? <><div className="question-import-retry-settings">
                <label><span>Processing</span><select value={processingMode} onChange={(event) => setProcessingMode(event.target.value)}><option value="text">PDFBox text</option><option value="ocr">OCR</option></select></label>
                <label><span>Question marker</span><select value={extractionConfig.questionFormat} onChange={(event) => setExtractionConfig({ ...extractionConfig, questionFormat: event.target.value })}><option value="number-dot">1.</option><option value="number-paren">1)</option><option value="q-number">Q1:</option><option value="question-number">Question 1:</option></select></label>
                <label><span>Option marker</span><select value={extractionConfig.optionFormat} onChange={(event) => setExtractionConfig({ ...extractionConfig, optionFormat: event.target.value })}><option value="letter-paren">A)</option><option value="letter-dot">A.</option><option value="number-dot">1.</option><option value="number-paren">1)</option></select></label>
                <label><span>Answer key heading</span><input maxLength="40" value={extractionConfig.answerKeyLabel} onChange={(event) => setExtractionConfig({ ...extractionConfig, answerKeyLabel: event.target.value })} /></label>
              </div><button type="button" className="btn btn-primary" disabled={loading} onClick={retryPdfProcessing}>Retry PDF processing</button></> : null}
              {['preview', 'partial_failed'].includes(batch.status) ? <button type="button" className="btn btn-primary" disabled={loading} onClick={confirmImport}>{batch.status === 'partial_failed' ? `Retry failed rows (${batch.failedCount || 0})` : `Import selected questions (${batch.validRows})`}</button> : null}
              {['completed', 'partial_failed', 'partially_rolled_back'].includes(batch.status) ? <button type="button" className="btn btn-danger" disabled={loading} onClick={rollback}>Retry safe rollback</button> : null}
            </div>
            {batch.processingError ? <div className="question-import-alert error" role="alert">{batch.processingError}</div> : null}
            {batch.fileType === 'pdf' && batch.pagesWithoutQuestions?.length ? <div className="question-import-alert question-import-warning" role="alert">No question markers were recognized on PDF page(s) {batch.pagesWithoutQuestions.join(', ')}. Check those pages in the source document if they should contain questions; answer-key-only pages may also appear here.</div> : null}
          </div>
          {batch.status === 'partial_failed' ? <div className="question-import-alert error" role="alert">
            {batch.failedCount || 0} row(s) did not save. Read the error shown in the Validation column, correct the row if needed, then choose “Retry failed rows”. Questions that imported successfully are kept.
          </div> : null}
          <div className="question-import-counts">
            <span><strong>{batch.totalRows}</strong>Total</span><span><strong>{batch.validRows}</strong>Valid / selected</span><span><strong>{batch.duplicateCount}</strong>Duplicates</span><span><strong>{batch.importedCount}</strong>Imported</span><span><strong>{batch.skippedCount}</strong>Skipped</span><span><strong>{batch.failedCount}</strong>Failed</span>
          </div>
          {batch.status === 'processing' ? <div className="question-import-loading" role="status"><span />Extracting PDF pages and detecting questions…</div> : loading ? <div className="question-import-loading" role="status"><span />Loading batch rows…</div> : rows.length ? (
            <div className="question-import-table-wrap"><table className="question-import-table question-import-rows"><thead><tr><th>Include</th><th>Row / page</th><th>Question</th><th>Options / answer</th><th>Subject · topic</th><th>Validation</th><th /></tr></thead><tbody>
              {rows.map((row) => <tr key={row._id} className={row.rowErrors?.length ? 'has-errors' : row.extractionWarnings?.length ? 'has-warnings' : ''}>
                <td><input aria-label={`Include row ${row.sourceRow}`} type="checkbox" checked={Boolean(row.included)} disabled={batch.status !== 'preview' || row.rowErrors?.length > 0 || row.duplicate} onChange={(event) => setIncluded(row, event.target.checked)} /></td>
                <td>{row.sourceRow}<small>{row.sourcePage ? `Page ${row.sourcePage}` : row.status}{row.sourceQuestionNumber ? ` · #${row.sourceQuestionNumber}` : ''}</small>{Number.isFinite(row.extractionConfidence) ? <small>{Math.round(row.extractionConfidence * 100)}% extraction confidence</small> : null}</td>
                <td className="question-import-question">{row.questionText || <em>Missing question text</em>}</td>
                <td>{(row.options || []).map((option, index) => <small key={index}>{String.fromCharCode(65 + index)}. {option}{index === row.correctAnswer ? ' ✓' : ''}</small>)}</td>
                <td>{row.subject || 'General'}<small>{row.topic || 'General'} · {row.difficulty || 'medium'}</small></td>
                <td>{row.rowErrors?.length ? row.rowErrors.map((message) => <small className="question-import-row-error" key={message}>{readableImportError(message)}</small>) : <span className="question-import-ok">Ready</span>}{(row.extractionWarnings || []).map((message) => <small className="question-import-row-warning" key={message}>{message}</small>)}{row.duplicate ? <small className="question-import-row-error">Possible duplicate</small> : null}</td>
                <td>{['preview', 'partial_failed'].includes(batch.status) ? <button type="button" className="question-import-link-button" onClick={() => setEditor({ row, ...editorFromRow(row) })}>{row.status === 'failed' ? 'Fix row' : 'Correct'}</button> : null}</td>
              </tr>)}
            </tbody></table></div>
          ) : <div className="question-import-empty">{batch.totalRows ? 'No rows on this page.' : 'This batch has no parsed rows.'}</div>}
          <div className="question-import-pagination"><span>Page {pagination.page} of {Math.max(1, pagination.totalPages)} · {pagination.total} row(s)</span><div><button type="button" className="btn btn-secondary" disabled={loading || pagination.page <= 1} onClick={() => loadBatch(batchId, pagination.page - 1)}>Previous</button><button type="button" className="btn btn-secondary" disabled={loading || pagination.page >= pagination.totalPages} onClick={() => loadBatch(batchId, pagination.page + 1)}>Next</button></div></div>
        </section>
      ) : null}

      {editor ? (
        <div className="question-import-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !savingRow) setEditor(null); }}>
          <form className="question-import-editor" role="dialog" aria-modal="true" aria-labelledby="question-import-editor-title" onSubmit={saveEditor}>
            <div className="question-import-section-heading"><div><span className="question-import-kicker">Source row {editor.row.sourceRow}</span><h3 id="question-import-editor-title">Correct import row</h3></div><button type="button" className="question-import-close" onClick={() => setEditor(null)} aria-label="Close editor">×</button></div>
            <label><span>Question text</span><textarea required maxLength="5000" rows="3" value={editor.questionText} onChange={(event) => setEditor({ ...editor, questionText: event.target.value })} /></label>
            <div className="question-import-option-editor"><strong>Options · choose the correct answer</strong>{editor.options.map((option, index) => <div key={index}><input aria-label={`Option ${index + 1}`} value={option} onChange={(event) => setEditor({ ...editor, options: editor.options.map((value, optionIndex) => optionIndex === index ? event.target.value : value) })} /><label><input type="radio" name="import-correct-answer" checked={editor.correctAnswer !== '' && Number(editor.correctAnswer) === index} onChange={() => setEditor({ ...editor, correctAnswer: index })} /> Correct</label><button type="button" disabled={editor.options.length <= 2} onClick={() => setEditor({ ...editor, options: editor.options.filter((_, optionIndex) => optionIndex !== index), correctAnswer: editor.correctAnswer !== '' && Number(editor.correctAnswer) >= index ? Math.max(0, Number(editor.correctAnswer) - 1) : editor.correctAnswer })}>Remove</button></div>)}{batch.fileType === 'pdf' ? <><small>Leave all answers unselected to import this as pending review.</small><button type="button" className="btn btn-secondary" disabled={editor.correctAnswer === ''} onClick={() => setEditor({ ...editor, correctAnswer: '' })}>Clear answer</button></> : null}<button type="button" className="btn btn-secondary" disabled={editor.options.length >= (batch.fileType === 'pdf' ? 12 : 8)} onClick={() => setEditor({ ...editor, options: [...editor.options, ''] })}>Add option</button></div>
            <div className="question-import-form-grid"><label><span>Subject</span><input maxLength="100" value={editor.subject} onChange={(event) => setEditor({ ...editor, subject: event.target.value })} /></label><label><span>Topic</span><input maxLength="120" value={editor.topic} onChange={(event) => setEditor({ ...editor, topic: event.target.value })} /></label><label><span>Difficulty</span><select value={editor.difficulty} onChange={(event) => setEditor({ ...editor, difficulty: event.target.value })}><option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option></select></label><label className="question-import-wide"><span>Explanation</span><textarea rows="2" maxLength="10000" value={editor.explanation} onChange={(event) => setEditor({ ...editor, explanation: event.target.value })} /></label></div>
            <label className="question-import-include"><input type="checkbox" checked={editor.included} onChange={(event) => setEditor({ ...editor, included: event.target.checked })} /><span>Include this row when valid</span></label>
            {editor.row.rowErrors?.length ? <div className="question-import-alert error">{editor.row.rowErrors.join(' ')}</div> : null}
            {editor.row.extractionWarnings?.length ? <div className="question-import-alert question-import-warning">{editor.row.extractionWarnings.join(' ')}</div> : null}
            <div className="question-import-editor-actions"><button type="button" className="btn btn-secondary" disabled={savingRow} onClick={() => setEditor(null)}>Cancel</button><button type="submit" className="btn btn-primary" disabled={savingRow}>{savingRow ? 'Saving…' : 'Save row'}</button></div>
          </form>
        </div>
      ) : null}
    </div>
  );
};

export default QuestionImportCenter;
