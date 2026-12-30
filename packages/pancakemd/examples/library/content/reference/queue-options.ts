type Duration = number | `${number} ${"seconds" | "minutes" | "hours" | "days"}`;

export interface QueueOptions {
	/**
	 * How often a job is tried before it counts as failed.
	 * @default 5
	 */
	attempts?: number;
	/** Milliseconds to wait, from the number of the attempt. See [retries](../guide/retries.md) for the default. */
	backoff?: (attempt: number) => number;
	/**
	 * A handler that takes longer is stopped and tried again.
	 * @default "5 minutes"
	 */
	timeout?: Duration;
	/** How long finished jobs stay in the table. */
	keep?: {
		/**
		 * Jobs that succeeded.
		 * @default "1 day"
		 */
		done?: Duration;
		/**
		 * Jobs that gave up.
		 * @default "30 days"
		 */
		failed?: Duration;
	};
	/**
	 * Runs jobs in the order in which they were added.
	 * @deprecated Use one queue per order with `concurrency: 1`.
	 */
	ordered?: boolean;
}

export interface WorkOptions {
	/**
	 * Jobs that run at the same moment in this process.
	 * @default 1
	 */
	concurrency?: number;
	/** Gets every job that failed for good. */
	onFailed?: (job: Job, error: Error) => void;
	/** Stops the worker, after the jobs that it has. */
	signal?: AbortSignal;
}
