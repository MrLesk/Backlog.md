import { useEffect, useEffectEvent, useRef, useState } from "react";
import { projectPageBase } from "../lib/workspace.ts";

interface BrowserConnectionOptions {
	enabled: boolean;
	projectId?: string;
	onMessage: (data: unknown) => void;
	onDisconnect: () => void;
	onReconnect: () => void;
}

export function useBrowserConnection({
	enabled,
	projectId,
	onMessage,
	onDisconnect,
	onReconnect,
}: BrowserConnectionOptions) {
	const [isOnline, setIsOnline] = useState(true);
	const retryRef = useRef<(() => void) | null>(null);
	const receive = useEffectEvent(onMessage);
	const disconnected = useEffectEvent(onDisconnect);
	const reconnected = useEffectEvent(onReconnect);

	useEffect(() => {
		if (!enabled) return;
		const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
		const path = projectId ? `${projectPageBase(projectId)}/ws` : "";
		const url = `${protocol}//${window.location.host}${path}`;
		let socket: WebSocket | null = null;
		let retryTimer: ReturnType<typeof setTimeout> | undefined;
		let needsCatchUp = false;

		function handleClose() {
			socket = null;
			needsCatchUp = true;
			setIsOnline(false);
			retryTimer = setTimeout(connect, 5000);
			disconnected();
		}

		function connect() {
			if (socket) return;
			clearTimeout(retryTimer);
			try {
				socket = new WebSocket(url);
			} catch (error) {
				console.error("Failed to create browser WebSocket:", error);
				handleClose();
				return;
			}

			socket.onmessage = ({ data }) => {
				if (!projectId) {
					receive(data);
					return;
				}
				let message: { projectId?: string; event?: unknown } | null;
				try {
					message = JSON.parse(data);
				} catch {
					return;
				}
				if (message?.projectId === projectId) receive(message.event);
			};
			socket.onclose = handleClose;
			socket.onopen = () => {
				setIsOnline(true);
				if (needsCatchUp) {
					needsCatchUp = false;
					reconnected();
				}
			};
		}

		retryRef.current = connect;
		connect();
		return () => {
			retryRef.current = null;
			clearTimeout(retryTimer);
			if (socket) {
				socket.onopen = null;
				socket.onmessage = null;
				socket.onclose = null;
				socket.close();
			}
		};
	}, [enabled, projectId]);

	return { isOnline, retry: () => retryRef.current?.() };
}
