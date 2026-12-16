import { RecordRefusedError } from "../utils/entity-id.ts";

/**
 * Runs one step of a CLI command. Core and the option readers throw RecordRefusedError when they
 * refuse a request; its message is the command's answer. This prints it to stderr, sets exit code 1
 * and gives undefined. Any other error propagates.
 */
export async function reportRefusal<T>(step: () => T | Promise<T>): Promise<T | undefined> {
	try {
		return await step();
	} catch (error) {
		if (!(error instanceof RecordRefusedError)) throw error;
		console.error(error.message);
		process.exitCode = 1;
		return undefined;
	}
}
