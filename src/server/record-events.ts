import { openWorkspaceRecords } from "../core/workspace-records.ts";
import { watchWorkspaceRecordFiles } from "../file-system/watch-project-records.ts";

/** A records tab follows its manifest. Closing the tab or stopping the server releases its watcher. */
export async function workspaceRecordEvents(file: string, signal: AbortSignal): Promise<Response> {
	const core = await openWorkspaceRecords(file);
	let release: (() => void) | undefined;
	const encoder = new TextEncoder();
	const stream = new ReadableStream<Uint8Array>({
		start(controller) {
			if (signal.aborted) {
				controller.close();
				return;
			}
			let timer: ReturnType<typeof setTimeout> | undefined;
			const close = () => {
				if (release) {
					release();
					controller.close();
				}
			};
			const stop = watchWorkspaceRecordFiles(
				core.filesystem,
				file,
				() => {
					clearTimeout(timer);
					timer = setTimeout(() => controller.enqueue(encoder.encode("data: changed\n\n")), 75);
				},
				close,
			);
			release = () => {
				release = undefined;
				stop();
				clearTimeout(timer);
				signal.removeEventListener("abort", close);
			};
			signal.addEventListener("abort", close, { once: true });
			controller.enqueue(encoder.encode(": connected\n\n"));
		},
		cancel() {
			release?.();
		},
	});
	return new Response(stream, { headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache" } });
}
