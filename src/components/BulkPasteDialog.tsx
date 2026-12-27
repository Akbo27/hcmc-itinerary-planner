import React, { useEffect, useId, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Loader2, X } from 'lucide-react';
import { resolvePastedPlace, type ResolvedPlaceResult } from '../services/osmSearch';
import type { DayPlan } from '../types';

interface BulkPasteDialogProps {
  open: boolean;
  days: DayPlan[];
  defaultDayId: string;
  onClose: () => void;
  onImportPlaces: (
    places: Array<ResolvedPlaceResult & { note: string }>,
    targetDayId: string
  ) => void;
}

interface LineResult {
  query: string;
  note: string;
  status: 'pending' | 'resolved' | 'not_found' | 'error';
  resolved?: ResolvedPlaceResult;
  errorMsg?: string;
}

function parseLine(raw: string): { query: string; note: string } {
  const pipeIdx = raw.indexOf('|');
  if (pipeIdx > 0) {
    return {
      query: raw.slice(0, pipeIdx).trim(),
      note: raw.slice(pipeIdx + 1).trim(),
    };
  }
  return { query: raw.trim(), note: '' };
}

function sleep(ms: number) {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

export const BulkPasteDialog: React.FC<BulkPasteDialogProps> = ({
  open,
  days,
  defaultDayId,
  onClose,
  onImportPlaces,
}) => {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const titleId = useId();
  const textareaId = useId();
  const daySelectId = useId();

  const [rawText, setRawText] = useState('');
  const [targetDayId, setTargetDayId] = useState(
    defaultDayId === 'all' ? 'unassigned' : defaultDayId
  );
  const [isResolving, setIsResolving] = useState(false);
  const [results, setResults] = useState<LineResult[]>([]);

  useEffect(() => {
    setTargetDayId(defaultDayId === 'all' ? 'unassigned' : defaultDayId);
  }, [defaultDayId]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  const handleCancel = (e: React.SyntheticEvent<HTMLDialogElement>) => {
    e.preventDefault();
    if (!isResolving) onClose();
  };

  const handleResolve = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isResolving) return;

    const lines = rawText
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);

    if (lines.length === 0) return;

    const initial: LineResult[] = lines.map((line) => ({
      ...parseLine(line),
      status: 'pending',
    }));
    setResults(initial);
    setIsResolving(true);

    const updated = [...initial];
    for (let i = 0; i < updated.length; i++) {
      const item = updated[i];
      try {
        const match = await resolvePastedPlace(item.query);
        if (match) {
          updated[i] = { ...item, status: 'resolved', resolved: match };
        } else {
          updated[i] = { ...item, status: 'not_found' };
        }
      } catch (err: unknown) {
        updated[i] = {
          ...item,
          status: 'error',
          errorMsg: err instanceof Error ? err.message : 'Lookup failed',
        };
      }
      setResults([...updated]);
      if (i < updated.length - 1) {
        await sleep(220);
      }
    }

    setIsResolving(false);
  };

  const resolvedItems = results.filter((r) => r.status === 'resolved' && r.resolved);

  const handleConfirmAdd = () => {
    if (resolvedItems.length === 0) return;
    onImportPlaces(
      resolvedItems.map((r) => ({
        ...r.resolved!,
        note: r.note,
      })),
      targetDayId
    );
    setRawText('');
    setResults([]);
    onClose();
  };

  return (
    <dialog
      ref={dialogRef}
      className="modal-dialog"
      aria-labelledby={titleId}
      onCancel={handleCancel}
    >
      <div className="modal-dialog__header">
        <h1 id={titleId} className="modal-dialog__title">
          Paste Places to Pin in Ho Chi Minh City
        </h1>
        <button
          type="button"
          className="icon-btn"
          aria-label="Close dialog"
          disabled={isResolving}
          onClick={onClose}
        >
          <X size={18} />
        </button>
      </div>

      <form onSubmit={(e) => void handleResolve(e)} className="modal-dialog__body">
        <div className="field-group">
          <label htmlFor={textareaId} className="field-label">
            Places list (names, Google Maps links, or coordinates — optional note after{' '}
            <code>|</code>)
          </label>
          <p className="field-help">
            Example: <code>Ben Thanh Market | Morning shopping</code> or{' '}
            <code>War Remnants Museum</code>
          </p>
          <textarea
            id={textareaId}
            name="places"
            rows={6}
            required
            autoFocus
            value={rawText}
            onChange={(e) => {
              setRawText(e.target.value);
              if (results.length > 0) setResults([]);
            }}
            placeholder={
              'Ben Thanh Market | Morning\nWar Remnants Museum\nIndependence Palace\nBui Vien Street | Dinner'
            }
            className="textarea"
          />
        </div>

        <div className="field-group">
          <label htmlFor={daySelectId} className="field-label">
            Assign imported places to
          </label>
          <select
            id={daySelectId}
            name="targetDay"
            value={targetDayId}
            onChange={(e) => setTargetDayId(e.target.value)}
            className="select"
          >
            <option value="unassigned">Backlog (Unassigned)</option>
            {days.map((d) => (
              <option key={d.id} value={d.id}>
                {d.label}
              </option>
            ))}
          </select>
        </div>

        {results.length > 0 && (
          <div className="resolve-results" aria-live="polite">
            <div className="resolve-results__heading">
              Matched {resolvedItems.length} of {results.length} places
            </div>
            <ul className="resolve-list">
              {results.map((item, idx) => (
                <li key={`${item.query}-${idx}`} className="resolve-item">
                  {item.status === 'pending' && (
                    <Loader2 size={15} className="spin muted" aria-hidden="true" />
                  )}
                  {item.status === 'resolved' && (
                    <CheckCircle2 size={15} className="text-success" aria-hidden="true" />
                  )}
                  {(item.status === 'not_found' || item.status === 'error') && (
                    <AlertCircle size={15} className="text-danger" aria-hidden="true" />
                  )}
                  <div className="resolve-item__body">
                    <div className="resolve-item__name">
                      {item.resolved ? item.resolved.name : item.query}
                    </div>
                    <div className="resolve-item__meta">
                      {item.status === 'pending' && 'Searching OpenStreetMap...'}
                      {item.status === 'resolved' && item.resolved?.address}
                      {item.status === 'not_found' &&
                        'Not found — try street name or paste a Google Maps URL / coordinates'}
                      {item.status === 'error' && (item.errorMsg ?? 'Lookup error')}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="modal-dialog__footer">
          <button
            type="button"
            className="btn btn--ghost"
            disabled={isResolving}
            onClick={onClose}
          >
            Cancel
          </button>
          {results.length === 0 ? (
            <button
              type="submit"
              className="btn btn--primary"
              disabled={isResolving || !rawText.trim()}
            >
              {isResolving ? 'Finding places...' : 'Find on Map'}
            </button>
          ) : (
            <>
              <button
                type="submit"
                className="btn btn--secondary"
                disabled={isResolving}
              >
                Re-check
              </button>
              <button
                type="button"
                className="btn btn--primary"
                disabled={isResolving || resolvedItems.length === 0}
                onClick={handleConfirmAdd}
              >
                Add {resolvedItems.length} Place{resolvedItems.length === 1 ? '' : 's'}
              </button>
            </>
          )}
        </div>
      </form>
    </dialog>
  );
};
