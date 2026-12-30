import { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileSpreadsheet,
  History,
  Play,
  Table2,
  UploadCloud,
} from 'lucide-react';
import { BulkResultsView } from '../components/bulk/BulkResultsView';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card, CardContent, CardHeader } from '../components/ui/Card';
import { ErrorState, PageTransition } from '../components/ui/States';
import { useToast } from '../context/ToastContext';
import {
  downloadBatchExport,
  fetchBatchDetails,
  fetchRecentBatches,
  previewUploadedFile,
  retryBatchFailedRecords,
  startBulkProcessing,
  validateClientFile,
} from '../services/bulkService';

export function BulkAnalysisPage() {
  const { toast } = useToast();
  const fileInputRef = useRef(null);

  const [dragActive, setDragActive] = useState(false);
  const [selectedFile, setSelectedFile] = useState(null);
  const [previewing, setPreviewing] = useState(false);
  const [previewData, setPreviewData] = useState(null);

  const [reviewColumn, setReviewColumn] = useState('');
  const [productColumn, setProductColumn] = useState('');
  const [defaultProduct, setDefaultProduct] = useState('');
  const [model, setModel] = useState('ensemble');

  const [uploadProgress, setUploadProgress] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const [activeBatchId, setActiveBatchId] = useState(null);
  const [batchDetails, setBatchDetails] = useState(null);
  const [recentBatches, setRecentBatches] = useState([]);
  const [sentimentFilter, setSentimentFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [retrying, setRetrying] = useState(false);
  const [exporting, setExporting] = useState('');

  useEffect(() => {
    fetchRecentBatches()
      .then((list) => setRecentBatches(list))
      .catch(() => {
        // Backend may not be running yet; handled cleanly when user interacts
      });
  }, []);

  // Poll active batch while queued or processing
  useEffect(() => {
    if (!activeBatchId) return undefined;
    let active = true;
    let timerId = null;

    const poll = async () => {
      try {
        const details = await fetchBatchDetails(activeBatchId, {
          page,
          limit: 15,
          sentiment: sentimentFilter,
        });
        if (!active) return;
        setBatchDetails(details);

        const status = details.batch?.status;
        if (status === 'queued' || status === 'processing') {
          timerId = setTimeout(poll, 1000);
        } else {
          fetchRecentBatches().then((list) => active && setRecentBatches(list)).catch(() => {});
        }
      } catch (err) {
        if (active) setErrorMsg(err.message);
      }
    };

    poll();
    return () => {
      active = false;
      if (timerId) clearTimeout(timerId);
    };
  }, [activeBatchId, page, sentimentFilter]);

  const handleFileChosen = async (file) => {
    const clientErr = validateClientFile(file);
    if (clientErr) {
      setErrorMsg(clientErr);
      toast({ title: 'Invalid File', description: clientErr, variant: 'warning' });
      return;
    }

    setErrorMsg('');
    setSelectedFile(file);
    setPreviewData(null);
    setPreviewing(true);

    try {
      const preview = await previewUploadedFile(file);
      setPreviewData(preview);
      setReviewColumn(preview.suggestedReviewColumn || preview.columns[0] || '');
      setProductColumn(preview.suggestedProductColumn || '');
      toast({
        title: 'File Parsed Safely',
        description: `Detected ${preview.totalRows} rows across ${preview.columns.length} columns.`,
        variant: 'success',
      });
    } catch (err) {
      setSelectedFile(null);
      setErrorMsg(err.message);
      toast({ title: 'Preview Failed', description: err.message, variant: 'error' });
    } finally {
      setPreviewing(false);
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer?.files?.[0];
    if (file) handleFileChosen(file);
  };

  const handleStartProcessing = async () => {
    if (!selectedFile || !reviewColumn) return;
    setSubmitting(true);
    setUploadProgress(0);
    setErrorMsg('');

    try {
      const job = await startBulkProcessing({
        file: selectedFile,
        reviewColumn,
        productColumn,
        productName: defaultProduct,
        model,
        onUploadProgress: setUploadProgress,
      });

      setPage(1);
      setSentimentFilter('all');
      setActiveBatchId(job.batchId);
      toast({
        title: 'Batch Queued',
        description: `${job.validRows} valid reviews queued (${job.invalidRows} invalid skipped).`,
        variant: 'info',
      });
    } catch (err) {
      setErrorMsg(err.message);
      toast({ title: 'Processing Error', description: err.message, variant: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleRetryFailed = async () => {
    if (!activeBatchId) return;
    setRetrying(true);
    try {
      await retryBatchFailedRecords(activeBatchId);
      toast({
        title: 'Retrying Failed Records',
        description: 'Re-queued failed records for ML analysis.',
        variant: 'info',
      });
      // Re-trigger polling by refreshing batch details
      const updated = await fetchBatchDetails(activeBatchId, { page, limit: 15, sentiment: sentimentFilter });
      setBatchDetails(updated);
    } catch (err) {
      toast({ title: 'Retry Failed', description: err.message, variant: 'error' });
    } finally {
      setRetrying(false);
    }
  };

  const handleExport = async (format) => {
    if (!activeBatchId) return;
    setExporting(format);
    try {
      await downloadBatchExport(
        activeBatchId,
        format,
        batchDetails?.batch?.filename || 'insightai-batch'
      );
      toast({
        title: `${format.toUpperCase()} Downloaded`,
        description: 'Your bulk intelligence report has been exported.',
        variant: 'success',
      });
    } catch (err) {
      toast({ title: 'Export Failed', description: err.message, variant: 'error' });
    } finally {
      setExporting('');
    }
  };

  const downloadSampleTemplate = () => {
    const csv = [
      'product,review,date',
      '"PixelCam Pro","I love the camera quality, but the battery drains very quickly.",2026-11-28',
      '"CloudDesk CRM","Support resolved our onboarding ticket in 10 minutes, amazing team!",2026-11-29',
      '"ShopFlow Checkout","Checkout crashes on mobile Safari and overcharged my card.",2026-11-30',
      '"PulsePods Pro","Sound quality is decent, though ear tips feel slightly loose.",2026-12-01',
      '"PixelCam Pro","",2026-12-02',
    ].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'insightai-sample-reviews.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <PageTransition className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Badge variant="accent" dot>
            CSV & Excel Batch Intelligence
          </Badge>
          <h2 className="mt-2 text-xl font-semibold tracking-tight text-[var(--text-primary)]">
            Bulk Review Analyzer
          </h2>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Upload `.csv` or `.xlsx` datasets, map review columns, validate invalid rows, and
            process batches asynchronously with CSV & PDF exports.
          </p>
        </div>

        <Button variant="secondary" size="sm" onClick={downloadSampleTemplate}>
          <Download className="h-3.5 w-3.5 text-indigo-400" />
          Download Sample CSV
        </Button>
      </div>

      {/* Upload + Recent Batches Grid */}
      <div className="grid gap-5 lg:grid-cols-12">
        {/* Dropzone & Mapping */}
        <Card className="lg:col-span-8">
          <CardHeader
            title="1. Upload Review Dataset"
            description="Supports .csv and .xlsx up to 5 MB and 2,000 rows per batch"
          />
          <CardContent className="space-y-5">
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              className={`flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-10 text-center transition-colors ${
                dragActive
                  ? 'border-indigo-500 bg-[var(--accent-soft)]'
                  : 'border-[var(--border-strong)] bg-[var(--bg-canvas)] hover:border-indigo-500/60'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,.xlsx"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleFileChosen(file);
                }}
              />
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[var(--accent-border)] bg-[var(--accent-soft)] text-indigo-400">
                <UploadCloud className="h-5 w-5" />
              </div>
              <p className="mt-3 text-sm font-semibold text-[var(--text-primary)]">
                {previewing
                  ? 'Parsing file safely...'
                  : selectedFile
                    ? selectedFile.name
                    : 'Drag & drop your CSV or XLSX file here'}
              </p>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                or click to browse from your computer · Max 5 MB
              </p>
            </div>

            {errorMsg && (
              <ErrorState
                title="Upload / Processing Issue"
                description={errorMsg}
              />
            )}

            {/* Column Mapping & Row Preview */}
            {previewData && (
              <div className="space-y-5 border-t border-[var(--border-subtle)] pt-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
                    <Table2 className="h-4 w-4 text-indigo-400" />
                    2. Map Columns & Configure Batch ({previewData.totalRows} rows)
                  </div>
                  <Badge variant="positive">
                    <CheckCircle2 className="h-3 w-3" />
                    Preview Ready
                  </Badge>
                </div>

                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
                      Review Text Column *
                    </label>
                    <select
                      value={reviewColumn}
                      onChange={(e) => setReviewColumn(e.target.value)}
                      className="h-9 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-xs text-[var(--text-primary)] focus:border-indigo-500 focus:outline-none"
                    >
                      {previewData.columns.map((col) => (
                        <option key={col} value={col}>
                          {col}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
                      Product Column (optional)
                    </label>
                    <select
                      value={productColumn}
                      onChange={(e) => setProductColumn(e.target.value)}
                      className="h-9 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-xs text-[var(--text-primary)] focus:border-indigo-500 focus:outline-none"
                    >
                      <option value="">None (use fallback)</option>
                      {previewData.columns.map((col) => (
                        <option key={col} value={col}>
                          {col}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
                      Fallback Product Name
                    </label>
                    <input
                      type="text"
                      value={defaultProduct}
                      onChange={(e) => setDefaultProduct(e.target.value)}
                      placeholder="e.g. PixelCam Pro"
                      className="h-9 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-xs text-[var(--text-primary)] focus:border-indigo-500 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
                      ML Pipeline
                    </label>
                    <select
                      value={model}
                      onChange={(e) => setModel(e.target.value)}
                      className="h-9 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-xs text-[var(--text-primary)] focus:border-indigo-500 focus:outline-none"
                    >
                      <option value="ensemble">Ensemble (LR + NB + SVM)</option>
                      <option value="logistic_regression">Logistic Regression</option>
                      <option value="naive_bayes">Naive Bayes</option>
                      <option value="svm">Linear SVM</option>
                    </select>
                  </div>
                </div>

                {/* Preview Table */}
                <div className="overflow-x-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] text-[11px] text-[var(--text-muted)]">
                        {previewData.columns.map((col) => (
                          <th key={col} className="px-3 py-2 font-medium">
                            {col}
                            {col === reviewColumn && (
                              <span className="ml-1.5 text-[10px] text-indigo-400">(Review)</span>
                            )}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)]">
                      {previewData.previewRows.map((row, idx) => (
                        <tr key={idx}>
                          {previewData.columns.map((col) => (
                            <td
                              key={col}
                              className="max-w-xs truncate px-3 py-2 text-[var(--text-secondary)]"
                            >
                              {row[col] || <span className="italic text-rose-400">empty</span>}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {submitting && uploadProgress > 0 && (
                  <div className="space-y-1">
                    <div className="flex justify-between text-xs text-[var(--text-secondary)]">
                      <span>Uploading dataset...</span>
                      <span className="font-mono">{uploadProgress}%</span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-surface-elevated)]">
                      <div
                        className="h-full rounded-full bg-indigo-500 transition-all"
                        style={{ width: `${uploadProgress}%` }}
                      />
                    </div>
                  </div>
                )}

                <div className="flex justify-end">
                  <Button
                    size="lg"
                    loading={submitting}
                    disabled={!reviewColumn}
                    onClick={handleStartProcessing}
                  >
                    <Play className="h-3.5 w-3.5" />
                    Start Batch Analysis ({previewData.totalRows} rows)
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Recent Batches List */}
        <Card className="lg:col-span-4">
          <CardHeader
            title="Recent Batches"
            description="Click any stored batch to view results & export"
            action={<History className="h-4 w-4 text-indigo-400" />}
          />
          <CardContent className="space-y-2.5">
            {recentBatches.length === 0 ? (
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-6 text-center">
                <FileSpreadsheet className="mx-auto h-6 w-6 text-[var(--text-muted)]" />
                <p className="mt-2 text-xs text-[var(--text-secondary)]">
                  No uploaded batches stored yet.
                </p>
              </div>
            ) : (
              recentBatches.map((b) => (
                <button
                  key={b._id}
                  type="button"
                  onClick={() => {
                    setPage(1);
                    setSentimentFilter('all');
                    setActiveBatchId(b._id);
                  }}
                  className={`w-full rounded-xl border p-3 text-left transition-colors ${
                    activeBatchId === b._id
                      ? 'border-indigo-500/60 bg-[var(--accent-soft)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs font-semibold text-[var(--text-primary)]">
                      {b.filename}
                    </span>
                    <Badge
                      variant={
                        b.status === 'completed'
                          ? 'positive'
                          : b.status === 'partial'
                            ? 'warning'
                            : b.status === 'failed'
                              ? 'negative'
                              : 'accent'
                      }
                    >
                      {b.status}
                    </Badge>
                  </div>
                  <p className="mt-1 font-mono text-[11px] text-[var(--text-muted)]">
                    {b.successCount}/{b.validRows} succeeded · {b.fileType.toUpperCase()}
                  </p>
                </button>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      {/* Detailed Bulk Results Section */}
      {batchDetails?.batch && (
        <BulkResultsView
          batch={batchDetails.batch}
          records={batchDetails.records}
          pagination={batchDetails.pagination}
          sentimentFilter={sentimentFilter}
          onSentimentFilterChange={(val) => {
            setPage(1);
            setSentimentFilter(val);
          }}
          onPageChange={setPage}
          onRetryFailed={handleRetryFailed}
          retrying={retrying}
          onExportCsv={() => handleExport('csv')}
          onExportPdf={() => handleExport('pdf')}
          exporting={exporting}
        />
      )}
    </PageTransition>
  );
}
