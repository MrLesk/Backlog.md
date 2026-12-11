import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { subtreeProjectsOfScope } from "../../utils/subproject-tree";
import { useBrowserAccess } from "../contexts/BrowserAccessContext";
import { useI18n } from "../contexts/I18nContext";
import { useTheme } from "../contexts/ThemeContext";
import { useWorkspace } from "../contexts/WorkspaceContext";
import { fetchGromaStatus, type GromaStatusResponse, installGromaGlobal } from "../lib/api";
import { readTaskRouteState, taskRouteOf } from "../lib/task-links";
import { PRIMARY_BUTTON, QUIET_CONTROL, SECONDARY_BUTTON } from "./ui/controls";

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
	targetEntry: { treePath?: string } | undefined,
	projectId: string | undefined,
	taskId: string,
	projectKey: string | undefined,
): string | undefined {
	if (projectKey === "root" || projectKey === ".") return projectId ?? ".";
	const scope = subtreeProjectsOfScope(workspace.projectsWithRoot, projectId);
	if (projectKey) {
		const scopedTreePath = targetEntry?.treePath ? `${targetEntry.treePath}/${projectKey}` : projectKey;
		const matches = scope.filter(
			(item) => item.id === projectKey || item.treePath === scopedTreePath || item.treePath === projectKey,
		);
		return matches.length === 1 ? matches[0]?.id : undefined;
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
			<svg aria-hidden="true" viewBox="0 0 16 16" className="size-5 fill-none stroke-current" strokeWidth="1.4">
				<rect x="2" y="2" width="4.5" height="3.5" rx="0.8" />
				<rect x="9.5" y="2" width="4.5" height="3.5" rx="0.8" />
				<rect x="5.75" y="10.5" width="4.5" height="3.5" rx="0.8" />
				<path d="M4.25 5.5V8h7.5V5.5M8 8v2.5" strokeLinecap="round" strokeLinejoin="round" />
			</svg>
		</div>
	);
}

function MissingGromaCard({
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
	const installLabel = installing ? t("architecture.installing") : t("architecture.installAction");

	return (
		<div className="flex h-full min-h-[calc(100dvh-3rem)] w-full flex-1 items-center justify-center bg-surface p-6">
			<div className="w-full max-w-lg rounded-panel border border-line bg-surface p-6">
				<ArchitectureBadgeIcon />
				<h1 className="text-base font-semibold text-ink">{t("architecture.installTitle")}</h1>
				<p className="mt-1.5 text-[13px] leading-relaxed text-ink-2">{t("architecture.installBody")}</p>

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
						<p className="font-medium">{t("architecture.installFailed")}</p>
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
							{installLabel}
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

export default function ArchitecturePage({ projectId }: ArchitecturePageProps) {
	const { theme } = useTheme();
	const { t } = useI18n();
	const { canWrite } = useBrowserAccess();
	const workspace = useWorkspace();
	const location = useLocation();
	const navigate = useNavigate();
	const iframeRef = useRef<HTMLIFrameElement>(null);
	const initialThemeRef = useRef(theme);
	const openTask = taskRouteOf(location);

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

	const targetEntry = useMemo(
		() => (projectId ? workspace?.projects.find((item) => item.id === projectId) : undefined),
		[projectId, workspace],
	);

	const shouldShowIframe =
		status === null ? !loadingStatus : status.cliInstalled && (status.architectureInitialized || setupStarted);

	const iframeSrc = useMemo(() => {
		const gromaKey = targetEntry?.treePath ?? projectId;
		const path =
			workspace && gromaKey
				? `${GROMA_PLUGIN_PREFIX}/projects/${encodeURIComponent(gromaKey)}/`
				: `${GROMA_PLUGIN_PREFIX}/`;
		const params = new URLSearchParams({
			embed: "backlog",
			theme: gromaThemeId(initialThemeRef.current),
		});
		return `${path}?${params.toString()}`;
	}, [projectId, targetEntry, workspace, setupStarted]);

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
		if (!openTask) {
			iframeRef.current?.contentWindow?.postMessage({ gromaClearTask: true }, window.location.origin);
		}
	}, [openTask]);

	useEffect(() => {
		const handleMessage = (event: MessageEvent<GromaOpenTaskMessage>) => {
			if (event.origin !== window.location.origin || !event.data || typeof event.data !== "object") return;

			if (event.data.gromaOpenTask) {
				const { taskId, projectKey } = event.data.gromaOpenTask;
				if (!taskId) return;
				const params = new URLSearchParams(location.search);
				if (workspace && !workspace.selectedId) {
					const resolvedProject = resolveWorkspaceTaskProjectId(workspace, targetEntry, projectId, taskId, projectKey);
					if (resolvedProject) params.set("project", resolvedProject);
					else params.delete("project");
				}
				params.set("task", taskId);
				const origin = { pathname: location.pathname, search: "" };
				navigate(
					{ pathname: location.pathname, search: `?${params.toString()}` },
					{
						replace: Boolean(openTask),
						state: openTask ? readTaskRouteState(location.state) : { background: origin },
					},
				);
				return;
			}

			if (event.data.gromaCloseTask && openTask) {
				const params = new URLSearchParams(location.search);
				params.delete("task");
				if (workspace && !workspace.selectedId) params.delete("project");
				const query = params.toString();
				navigate({ pathname: location.pathname, search: query ? `?${query}` : "" }, { replace: true });
			}
		};

		window.addEventListener("message", handleMessage);
		return () => window.removeEventListener("message", handleMessage);
	}, [location, navigate, openTask, projectId, targetEntry, workspace]);

	if (loadingStatus && status === null) {
		return (
			<div className="flex h-full min-h-[calc(100dvh-3rem)] w-full flex-1 items-center justify-center bg-surface text-xs text-ink-3">
				{t("architecture.loadingStatus")}
			</div>
		);
	}

	if (status && !status.cliInstalled) {
		return (
			<MissingGromaCard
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

	if (status && !status.architectureInitialized && !setupStarted) {
		return <UninitializedGromaCard onStartSetup={handleStartSetup} />;
	}

	return (
		<div className="flex h-full min-h-[calc(100dvh-3rem)] w-full flex-1 flex-col bg-surface">
			<iframe
				ref={iframeRef}
				title={t("nav.architectureMap")}
				src={iframeSrc}
				onLoad={syncIframeTheme}
				className="h-full w-full flex-1 border-0"
			/>
		</div>
	);
}
