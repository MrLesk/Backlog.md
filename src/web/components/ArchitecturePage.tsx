import { type RefObject, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import type { GromaProjectLink, GromaStatusResponse } from "../../types/groma";
import { subtreeProjectsOfScope } from "../../utils/subproject-tree";
import { useAddressBarLocation } from "../contexts/AddressBarLocationContext";
import { useBrowserAccess } from "../contexts/BrowserAccessContext";
import { useI18n } from "../contexts/I18nContext";
import { useTheme } from "../contexts/ThemeContext";
import { useWorkspace } from "../contexts/WorkspaceContext";
import { fetchGromaStatus, installGromaGlobal } from "../lib/api";
import { gromaElementSearch } from "../lib/groma-links";
import { overviewTaskProject, pageBeneath, readTaskRouteState, taskRouteOf } from "../lib/task-links";
import { useCloseTaskRoute } from "./TaskLink";
import { PRIMARY_BUTTON, QUIET_CONTROL, SECONDARY_BUTTON } from "./ui/controls";
import { ArchitectureIcon } from "./ui/icons";

const GROMA_PLUGIN_PREFIX = "/plugins/groma";

function gromaThemeId(theme: "light" | "dark"): string {
	return theme === "dark" ? "backlog-dark" : "backlog-light";
}

interface ArchitecturePageProps {
	projectId?: string;
}

interface GromaOpenTaskMessage {
	gromaOpenTask?: {
		taskId: string;
		projectKey?: string;
	};
	gromaCloseTask?: boolean;
}

function resolveWorkspaceTaskProjectId(
	workspace: NonNullable<ReturnType<typeof useWorkspace>>,
	links: GromaProjectLink[] | undefined,
	projectId: string | undefined,
	taskId: string,
	projectKey: string | undefined,
): string | undefined {
	if (projectKey === "root" || projectKey === ".") return projectId ?? ".";
	const scope = subtreeProjectsOfScope(workspace.projectsWithRoot, projectId);
	if (projectKey) {
		const link = links?.find((item) => item.gromaKey === projectKey);
		return scope.find((item) => item.id === link?.backlogId)?.id;
	}
	// A bare ID is only unambiguous once every project in the map has supplied its tasks.
	if (scope.some((item) => !item.allTasks)) return undefined;
	const owners = scope.filter((item) =>
		item.allTasks?.some((itemTask) => itemTask.id.toLowerCase() === taskId.toLowerCase()),
	);
	return owners.length === 1 ? owners[0]?.id : undefined;
}

function ArchitectureBadgeIcon() {
	return (
		<div className="mb-4 flex size-10 items-center justify-center rounded-control border border-line bg-surface-2 text-accent-text">
			<ArchitectureIcon className="size-5" />
		</div>
	);
}

function GromaInstallCard({
	status,
	canWrite,
	installing,
	installFailed,
	installOutput,
	onInstall,
	onCheckAgain,
}: {
	status: GromaStatusResponse;
	canWrite: boolean;
	installing: boolean;
	installFailed: boolean;
	installOutput: string;
	onInstall: () => void;
	onCheckAgain: () => void;
}) {
	const { t } = useI18n();
	const [copied, setCopied] = useState(false);
	const command = status.installer.command;

	const handleCopy = async () => {
		if (!command) return;
		await navigator.clipboard?.writeText(command).catch(() => {});
		setCopied(true);
		window.setTimeout(() => setCopied(false), 1800);
	};

	const showInstallButton = canWrite && status.canInstall && Boolean(command);
	const { needsUpgrade } = status;
	const action = needsUpgrade ? t("architecture.upgradeAction") : t("architecture.installAction");
	const progress = needsUpgrade ? t("architecture.upgrading") : t("architecture.installing");

	return (
		<div className="flex h-full min-h-[calc(100dvh-3rem)] w-full flex-1 items-center justify-center bg-surface p-6">
			<div className="w-full max-w-lg rounded-panel border border-line bg-surface p-6">
				<ArchitectureBadgeIcon />
				<h1 className="text-base font-semibold text-ink">
					{needsUpgrade ? t("architecture.upgradeTitle") : t("architecture.installTitle")}
				</h1>
				<p className="mt-1.5 text-[13px] leading-relaxed text-ink-2">
					{needsUpgrade ? t("architecture.upgradeBody") : t("architecture.installBody")}
				</p>

				{command && (
					<div className="mt-4">
						<div className="mb-1.5 text-[11px] font-medium uppercase tracking-wide text-ink-3">
							{t("architecture.detectedCommand", { manager: status.installer.manager ?? "cli" })}
						</div>
						<div className="flex items-center justify-between gap-2 rounded-control border border-line bg-surface-2 px-3 py-1.5">
							<code className="overflow-x-auto font-mono text-xs text-ink">{command}</code>
							<button type="button" onClick={handleCopy} className={QUIET_CONTROL}>
								{copied ? t("architecture.copiedCommand") : t("architecture.copyCommand")}
							</button>
						</div>
					</div>
				)}

				{installFailed && (
					<div role="alert" className="mt-4 rounded-control border border-blocked/40 bg-blocked-bg p-3 text-xs text-blocked">
						<p className="font-medium">
							{needsUpgrade ? t("architecture.upgradeFailed") : t("architecture.installFailed")}
						</p>
						{installOutput && (
							<pre className="mt-2 max-h-32 overflow-auto whitespace-pre-wrap font-mono text-[11px] text-ink">
								{installOutput}
							</pre>
						)}
					</div>
				)}

				<div className="mt-5 flex flex-wrap items-center gap-2">
					{showInstallButton && (
						<button type="button" onClick={onInstall} disabled={installing} className={PRIMARY_BUTTON}>
							{installing ? progress : action}
						</button>
					)}
					{!command && (
						<a href={status.releasesUrl} target="_blank" rel="noopener noreferrer" className={PRIMARY_BUTTON}>
							{t("architecture.downloadRelease")}
						</a>
					)}
					<button type="button" onClick={onCheckAgain} disabled={installing} className={SECONDARY_BUTTON}>
						{t("architecture.checkAgain")}
					</button>
				</div>
			</div>
		</div>
	);
}

function UninitializedGromaCard({ onStartSetup }: { onStartSetup: () => void }) {
	const { t } = useI18n();
	return (
		<div className="flex h-full min-h-[calc(100dvh-3rem)] w-full flex-1 items-center justify-center bg-surface p-6">
			<div className="w-full max-w-lg rounded-panel border border-line bg-surface p-6">
				<ArchitectureBadgeIcon />
				<h1 className="text-base font-semibold text-ink">{t("architecture.setupTitle")}</h1>
				<p className="mt-1.5 text-[13px] leading-relaxed text-ink-2">{t("architecture.setupBody")}</p>
				<div className="mt-5">
					<button type="button" onClick={onStartSetup} className={PRIMARY_BUTTON}>
						{t("architecture.setupAction")}
					</button>
				</div>
			</div>
		</div>
	);
}

/** Groma owns the responsive details column. Its same-origin iframe can sit below a workspace breadcrumb. */
function useGromaTaskDock(iframeRef: RefObject<HTMLIFrameElement | null>, dock: HTMLElement | null, open: boolean) {
	useLayoutEffect(() => {
		const iframe = iframeRef.current;
		const main = iframe?.closest("main");
		if (!iframe || !dock || !main) return;
		const position = () => {
			const page = main.getBoundingClientRect();
			const frame = iframe.getBoundingClientRect();
			const panel = dock.getBoundingClientRect();
			const top = frame.top + panel.top - page.top;
			const right = page.right - frame.left - panel.right;
			const bottom = page.bottom - frame.top - panel.bottom;
			main.style.setProperty("--groma-task-inset", `${top}px ${right}px ${bottom}px auto`);
			main.style.setProperty("--groma-task-width", `${panel.width}px`);
		};
		position();
		main.setAttribute("data-groma-dock", "");
		const observer = new ResizeObserver(position);
		observer.observe(iframe);
		observer.observe(dock);
		return () => {
			observer.disconnect();
			main.removeAttribute("data-groma-dock");
			main.style.removeProperty("--groma-task-inset");
			main.style.removeProperty("--groma-task-width");
		};
	}, [iframeRef, dock]);

	useLayoutEffect(() => {
		dock?.toggleAttribute("data-backlog-task", open);
	}, [dock, open]);
}

export default function ArchitecturePage({ projectId }: ArchitecturePageProps) {
	const { theme } = useTheme();
	const { t } = useI18n();
	const { canWrite, canSearch } = useBrowserAccess();
	const workspace = useWorkspace();
	const location = useAddressBarLocation();
	const navigate = useNavigate();
	const mapEntry = useRef<string | null>(null);
	const iframeRef = useRef<HTMLIFrameElement>(null);
	const [loadedFrame, setLoadedFrame] = useState<{ src: string; dock: HTMLElement | null }>();
	const initialThemeRef = useRef(theme);

	const openTask = taskRouteOf(location);
	const overviewProject = workspace && !workspace.selectedId ? overviewTaskProject(location) : undefined;
	const closeTask = useCloseTaskRoute(overviewProject);
	const mapPage = openTask ? pageBeneath(location, overviewProject) : location;

	const [status, setStatus] = useState<GromaStatusResponse | null>(null);
	const [loadingStatus, setLoadingStatus] = useState(true);
	const [installing, setInstalling] = useState(false);
	const [installFailed, setInstallFailed] = useState(false);
	const [installOutput, setInstallOutput] = useState("");
	const [setupStarted, setSetupStarted] = useState(false);

	const loadStatus = useCallback(async () => {
		setLoadingStatus(true);
		try {
			const next = await fetchGromaStatus(projectId);
			setStatus(next);
		} catch {
			// Keep previous status if available; allow fallback to iframe if status endpoint is unreachable.
		} finally {
			setLoadingStatus(false);
		}
	}, [projectId]);

	useEffect(() => {
		setSetupStarted(false);
		setInstallFailed(false);
		setInstallOutput("");
		void loadStatus();
	}, [loadStatus]);

	const handleInstall = async () => {
		setInstalling(true);
		setInstallFailed(false);
		setInstallOutput("");
		try {
			const result = await installGromaGlobal(projectId);
			setStatus(result.status);
			if (!result.success) {
				setInstallFailed(true);
				setInstallOutput(result.output || result.error || "");
			}
		} catch (error) {
			setInstallFailed(true);
			setInstallOutput(error instanceof Error ? error.message : String(error));
		} finally {
			setInstalling(false);
		}
	};

	const handleStartSetup = () => {
		initialThemeRef.current = theme;
		setSetupStarted(true);
	};

	const mountKey = status?.mountKey;
	const projectLinks = status?.projectLinks;
	const elementSearch = gromaElementSearch(mapPage.search, projectLinks);
	const loading = loadingStatus && status === null;
	const needsInstall = status && (!status.cliInstalled || status.needsUpgrade);
	const missingProject = (workspace && projectId && projectId !== "." && !mountKey) || elementSearch === undefined;
	const needsSetup = status && !status.architectureInitialized && !setupStarted;
	const shouldShowIframe = !loading && !needsInstall && !missingProject && !needsSetup;

	const iframeSrc = useMemo(() => {
		const path = mountKey
			? `${GROMA_PLUGIN_PREFIX}/projects/${encodeURIComponent(mountKey)}/`
			: `${GROMA_PLUGIN_PREFIX}/`;
		const params = new URLSearchParams({
			embed: "backlog",
			...(canSearch && { search: "backlog" }),
			theme: gromaThemeId(initialThemeRef.current),
		});
		return `${path}?${params}${elementSearch ? `&${elementSearch}` : ""}`;
	}, [mountKey, setupStarted, elementSearch, canSearch]);

	// Safari paints the iframe white before its styles arrive. Keep the themed panel visible and the map sized.
	const frameReady = loadedFrame?.src === iframeSrc;
	useGromaTaskDock(iframeRef, frameReady ? loadedFrame.dock : null, openTask?.presentation === "panel");

	const syncIframeTheme = useCallback(() => {
		iframeRef.current?.contentWindow?.postMessage({ gromaTheme: gromaThemeId(theme) }, window.location.origin);
	}, [theme]);

	useEffect(() => {
		if (!shouldShowIframe) {
			initialThemeRef.current = theme;
			return;
		}
		syncIframeTheme();
	}, [shouldShowIframe, syncIframeTheme, theme]);

	useEffect(() => {
		if (openTask) return;
		// The frame already has the initial view, even when a shared link starts with a task open.
		// Back returns to the same entry. An explicit element link creates a new one even for the same URL.
		const newEntry = mapEntry.current !== null && location.key !== mapEntry.current;
		mapEntry.current = location.key;
		const message = elementSearch && newEntry ? { gromaView: `?${elementSearch}` } : { gromaClearTask: true };
		iframeRef.current?.contentWindow?.postMessage(message, window.location.origin);
	}, [openTask, elementSearch, location.key]);

	useEffect(() => {
		const handleMessage = (event: MessageEvent<GromaOpenTaskMessage>) => {
			if (event.origin !== window.location.origin || !event.data || typeof event.data !== "object") return;

			if (event.data.gromaOpenTask) {
				const { taskId, projectKey } = event.data.gromaOpenTask;
				if (!taskId) return;
				const params = new URLSearchParams(location.search);
				if (workspace && !workspace.selectedId) {
					const resolvedProject = resolveWorkspaceTaskProjectId(workspace, projectLinks, projectId, taskId, projectKey);
					if (resolvedProject) params.set("project", resolvedProject);
					else params.delete("project");
				}
				params.set("task", taskId);
				const origin = { pathname: location.pathname, search: location.search };
				navigate(
					{ pathname: location.pathname, search: `?${params.toString()}` },
					{
						replace: Boolean(openTask),
						state: openTask ? readTaskRouteState(location.state) : { background: origin },
					},
				);
				return;
			}

			if (event.data.gromaCloseTask && openTask) closeTask();
		};

		window.addEventListener("message", handleMessage);
		return () => window.removeEventListener("message", handleMessage);
	}, [location, navigate, openTask, closeTask, projectId, projectLinks, workspace]);

	if (loading) {
		return (
			<div className="flex h-full min-h-[calc(100dvh-3rem)] w-full flex-1 items-center justify-center bg-surface text-xs text-ink-3">
				{t("architecture.loadingStatus")}
			</div>
		);
	}

	if (status && needsInstall) {
		return (
			<GromaInstallCard
				status={status}
				canWrite={canWrite}
				installing={installing}
				installFailed={installFailed}
				installOutput={installOutput}
				onInstall={() => void handleInstall()}
				onCheckAgain={() => void loadStatus()}
			/>
		);
	}

	if (missingProject) {
		return (
			<div className="flex h-full flex-col items-center justify-center gap-3 bg-surface text-sm text-ink">
				<p role="alert">{t("architecture.projectUnavailable")}</p>
				<button type="button" onClick={() => void loadStatus()} disabled={loadingStatus} className={SECONDARY_BUTTON}>
					{t("architecture.checkAgain")}
				</button>
			</div>
		);
	}

	if (needsSetup) {
		return <UninitializedGromaCard onStartSetup={handleStartSetup} />;
	}

	return (
		<iframe
			ref={iframeRef}
			data-groma-map
			title={t("nav.architectureMap")}
			src={iframeSrc}
			style={{ visibility: frameReady ? "visible" : "hidden" }}
			onLoad={({ currentTarget }) => {
				const dock = currentTarget.contentDocument?.getElementById("details-dock") ?? null;
				setLoadedFrame({ src: iframeSrc, dock });
				syncIframeTheme();
			}}
			className="architecture-map block h-full w-full border-0"
		/>
	);
}
