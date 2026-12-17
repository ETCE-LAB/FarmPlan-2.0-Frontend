import { useCallback, useEffect, useState } from 'react';
import type { ApiFailure } from '@farm/lib/api/client';
import { getImport, isFinished, type ImportJob } from '@farm/lib/api/catalogImport';

export const JOB_POLL_MS = 2000;

export interface ImportJobState {
  job: ImportJob | null;
  error: ApiFailure | null;
  /** Replaces the job after an action such as cancel, without waiting for the next poll. */
  update: (job: ImportJob) => void;
}

interface PollState {
  id: string | null;
  job: ImportJob | null;
  error: ApiFailure | null;
  /** Number of answered polls; every answer schedules the next one. */
  polls: number;
}

/** Loads a job and polls it until it has finished; stops on unmount or when the id changes. */
export function useImportJob(jobId: string | null): ImportJobState {
  const [state, setState] = useState<PollState>({ id: jobId, job: null, error: null, polls: 0 });
  if (state.id !== jobId) setState({ id: jobId, job: null, error: null, polls: 0 });

  const finished = state.job ? isFinished(state.job) : false;
  const { polls } = state;

  useEffect(() => {
    if (!jobId || finished) return;
    const controller = new AbortController();
    const timer = setTimeout(
      async () => {
        const result = await getImport(jobId, controller.signal);
        if (controller.signal.aborted) return;
        setState((current) =>
          current.id !== jobId
            ? current
            : {
                ...current,
                ...(result.ok ? { job: result.data, error: null } : { error: result }),
                polls: current.polls + 1,
              },
        );
      },
      polls === 0 ? 0 : JOB_POLL_MS,
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [jobId, finished, polls]);

  const update = useCallback((job: ImportJob) => {
    setState((current) => (current.id === job.id ? { ...current, job, error: null } : current));
  }, []);

  return { job: state.job, error: state.error, update };
}
