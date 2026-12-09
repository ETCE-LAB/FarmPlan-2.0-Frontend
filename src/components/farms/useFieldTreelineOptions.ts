import { useCallback, useEffect, useRef, useState } from 'react';
import { DEFAULT_TREELINE_OPTIONS, isWithinTreelineRanges } from '@farm/lib/treelines';
import * as farmSync from '@farm/store/farmSync';
import type { Field, FieldTreelineOptions } from '@farm/types';

export const TREELINE_SAVE_DELAY_MS = 600;

interface Draft {
  fieldId: string;
  options: FieldTreelineOptions;
}

/**
 * Treeline preview settings of one field, persisted on the field (`treelineOptions`).
 *
 * Edits show immediately. Values inside the server's ranges are saved after a short pause, and right
 * away when the field changes or the page unmounts. Out-of-range input stays a local draft and is not
 * sent, so the server never rejects a half-typed number. Sync errors are reported by `farmSync`.
 */
export function useFieldTreelineOptions(field: Field | null) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const pending = useRef<{ draft: Draft; timer: ReturnType<typeof setTimeout> } | null>(null);

  const flush = useCallback(() => {
    const job = pending.current;
    if (!job) return;
    clearTimeout(job.timer);
    pending.current = null;
    void farmSync.updateField(job.draft.fieldId, { treelineOptions: job.draft.options });
  }, []);

  const fieldId = field?.id ?? null;
  
  useEffect(() => flush, [fieldId, flush]);

  const options =
    draft && draft.fieldId === fieldId ? draft.options : (field?.treelineOptions ?? DEFAULT_TREELINE_OPTIONS);

  const change = useCallback(
    (next: FieldTreelineOptions, immediate = false) => {
      if (!fieldId) return;
      const nextDraft = { fieldId, options: next };
      setDraft(nextDraft);
      if (pending.current) clearTimeout(pending.current.timer);
      pending.current = null;
      if (!isWithinTreelineRanges(next)) return;
      pending.current = { draft: nextDraft, timer: setTimeout(flush, TREELINE_SAVE_DELAY_MS) };
      if (immediate) flush();
    },
    [fieldId, flush],
  );

  return {
    options,
    setOptions: (next: FieldTreelineOptions) => change(next),
    setShowOnMap: (showOnMap: boolean) => change({ ...options, showOnMap }, true),
  };
}
