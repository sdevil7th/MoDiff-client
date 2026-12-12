import { formatRequestError, RequestError } from '../utils/requestJson';
import type { OptionalRuntimeJob } from './optionalRuntimes';

export type OptionalRuntimePollingFailure = {
  message: string;
  failures: number;
  retryDelayMs: number | null;
};

/** A lost status read never changes the durable job's outcome or identity. */
export function optionalRuntimePollingFailure(
  error: unknown,
  failures: number,
  job?: Pick<OptionalRuntimeJob, 'operation' | 'status'>,
): OptionalRuntimePollingFailure {
  const transient =
    error instanceof RequestError &&
    (error.kind === 'network' ||
      error.kind === 'timeout' ||
      // Proxies can return an HTML error while a worker is restarting.
      // The transport retains its HTTP status even when JSON parsing fails.
      ((error.kind === 'http' || error.kind === 'invalid_json') &&
        error.status !== undefined &&
        ([408, 425, 429].includes(error.status) || error.status >= 500)));
  // A cold worker can take over a minute to validate its packages. Give that
  // restart about three minutes of bounded status reads. Never replay activation.
  const replacing = job?.operation === 'activate' && ['restarting', 'verifying'].includes(job.status);
  const retryLimit = replacing ? 38 : 8;
  return {
    message: formatRequestError(error, 'Could not verify the setup status.'),
    failures,
    // Retry ordinary worker cutover failures, but stop a persistent outage
    // from polling forever. Explicit Retry status reads the same job again.
    retryDelayMs: transient && failures < retryLimit ? Math.min(750 * 2 ** Math.min(failures, 3), 5_000) : null,
  };
}
