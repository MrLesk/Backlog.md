import { isCompletionConflict } from "./api";

/**
 * Saves a task. When its open items refuse the final status, asks `question` and saves again with force.
 * Resolves undefined when the person declines, with nothing saved.
 */
export async function saveWithCompletionPrompt<T>(
	question: string,
	save: (force: boolean) => Promise<T>,
): Promise<T | undefined> {
	try {
		return await save(false);
	} catch (error) {
		if (!isCompletionConflict(error)) throw error;
		return window.confirm(question) ? save(true) : undefined;
	}
}
