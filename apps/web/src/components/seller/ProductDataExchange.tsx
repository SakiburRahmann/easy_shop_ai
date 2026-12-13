'use client';

/**
 * S1-A: CSV import/export for the seller's products (data exchange without
 * hand-typing 100 rows). Deliberately self-contained so it can sit next to
 * the products toolbar without entangling the products module:
 *
 * - Export: fetches the API's text/csv document with the seller session
 *   token and downloads it — the file round-trips straight back through the
 *   importer.
 * - Import: dry-run first, ALWAYS. The row-level report is shown verbatim;
 *   commit is offered only when every row validated, and the API enforces
 *   all-or-nothing (a half-imported catalog is never an acceptable state).
 *   Variants are out of CSV v1 scope — the report carries the same note.
 */
import { useRef, useState } from 'react';
import type { StoreDTO } from '@easyshop/shared';
import { ApiClientError } from '@/lib/api-client';
import { sellerApi, type CsvImportReport } from '@/lib/studio-api';

const MAX_FILE_CHARS = 1_500_000;

export function ProductDataExchange({
  store,
  demoMode,
  onImported,
}: {
  store: StoreDTO;
  demoMode: boolean;
  onImported: () => void;
}) {
  const [report, setReport] = useState<CsvImportReport | null>(null);
  const [pendingCsv, setPendingCsv] = useState<string | null>(null);
  const [busy, setBusy] = useState<'import' | 'export' | 'commit' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [importedCount, setImportedCount] = useState<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleExport = async () => {
    setError(null);
    setBusy('export');
    try {
      const blob = await sellerApi.exportProductsCsv(store.id);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `products-${store.slug}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      setError('Export failed. Check your connection and try again.');
    } finally {
      setBusy(null);
    }
  };

  const handleFileChosen = async (file: File) => {
    setError(null);
    setImportedCount(null);
    setReport(null);
    setPendingCsv(null);
    if (file.size > MAX_FILE_CHARS) {
      setError('File too large (max ~1.5 MB). Split the catalog into smaller files.');
      return;
    }
    setBusy('import');
    try {
      const csv = await file.text();
      const result = await sellerApi.importProductsCsv(store.id, csv, 'dry-run');
      setReport(result);
      setPendingCsv(result.ok ? csv : null);
    } catch {
      setError('Import dry-run failed. Check your connection and try again.');
    } finally {
      setBusy(null);
    }
  };

  const handleCommit = async () => {
    if (!pendingCsv) return;
    setError(null);
    setBusy('commit');
    try {
      const result = await sellerApi.importProductsCsv(store.id, pendingCsv, 'commit');
      setReport(result);
      if (result.ok) {
        setImportedCount(result.inserted ?? result.validRows);
        setPendingCsv(null);
        if (fileInputRef.current) fileInputRef.current.value = '';
        onImported();
      } else {
        // The commit re-validates; a race would surface here honestly.
        setPendingCsv(null);
      }
    } catch (err) {
      // ApiClientError carries the machine code in `.code` (the server text
      // lives in `.message` and never contains the word "conflict" — the old
      // message.includes check was a dead branch, per maintainer's #368 review).
      const message =
        err instanceof ApiClientError && err.code === 'IMPORT_CONFLICT'
          ? 'Some slugs/SKUs already exist in this store. The import was rolled back — rename and retry.'
          : 'Commit failed. The import was rolled back — nothing was imported.';
      setError(message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2" data-testid="product-data-exchange">
      <button
        type="button"
        onClick={handleExport}
        disabled={busy !== null || demoMode}
        className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm font-medium text-zinc-700 hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
      >
        {busy === 'export' ? 'Exporting…' : 'Export CSV'}
      </button>

      <label
        className={`rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm font-medium ${
          busy !== null || demoMode
            ? 'text-zinc-400 cursor-not-allowed opacity-50'
            : 'text-zinc-700 hover:bg-zinc-50 cursor-pointer'
        }`}
      >
        {busy === 'import' ? 'Validating…' : busy === 'commit' ? 'Importing…' : 'Import CSV'}
        <input
          ref={fileInputRef}
          type="file"
          accept=".csv,text/csv"
          className="hidden"
          disabled={busy !== null || demoMode}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void handleFileChosen(file);
            e.target.value = '';
          }}
        />
      </label>

      {demoMode ? (
        <span className="text-xs text-zinc-500">Demo store — CSV import/export is read-only disabled.</span>
      ) : null}

      {error ? (
        <p className="w-full rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
          {error}
        </p>
      ) : null}

      {importedCount !== null ? (
        <p className="w-full rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
          Imported {importedCount} product{importedCount === 1 ? '' : 's'} — the catalog list above is refreshed.
        </p>
      ) : null}

      {report ? (
        report.ok ? (
          <p className="w-full rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
            {report.validRows} row{report.validRows === 1 ? '' : 's'} validated.
            {report.mode === 'dry-run' ? ' Commit below to insert them in one transaction.' : ' Import complete.'}
            <button
              type="button"
              onClick={handleCommit}
              disabled={busy !== null || !pendingCsv}
              className="ml-2 rounded-md bg-stone-900 px-3 py-1 text-xs font-semibold text-white hover:bg-stone-700 disabled:opacity-50 cursor-pointer"
            >
              {busy === 'commit' ? 'Importing…' : `Commit import (${report.validRows} rows)`}
            </button>
          </p>
        ) : (
          <div className="w-full rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
            <p className="font-semibold">
              {report.invalidRows} problem{report.invalidRows === 1 ? '' : 's'} found — nothing was imported.
            </p>
            <ul className="mt-1 max-h-40 space-y-0.5 overflow-y-auto">
              {report.errors.slice(0, 20).map((e, i) => (
                <li key={`${e.row}-${e.field}-${i}`} className="text-xs">
                  Row {e.row} · <span className="font-mono">{e.field}</span> — {e.message}
                </li>
              ))}
              {report.errors.length > 20 ? (
                <li className="text-xs">…and {report.errors.length - 20} more.</li>
              ) : null}
            </ul>
            {report.note ? <p className="mt-1 text-xs text-amber-700">{report.note}</p> : null}
          </div>
        )
      ) : null}
    </div>
  );
}
