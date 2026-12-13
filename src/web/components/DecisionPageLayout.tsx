import { type ReactNode, useMemo } from "react";
import { useLocation } from "react-router-dom";
import { DECISION_SECTION_KEYS } from "../../markdown/structured-sections";
import { formatSourceQuestion, questionOwner } from "../../utils/decision-source-question";
import { useBrowserAccess } from "../contexts/BrowserAccessContext";
import { useI18n } from "../contexts/I18nContext";
import type { TranslationKey } from "../i18n";
import type { DecisionWithDetail } from "../lib/api";
import { projectPageBase } from "../lib/workspace";
import { createUrlPath } from "../utils/urlHelpers";
import { ReplacementDecisionLink } from "./DecisionStatus";
import { ArchivedLabel } from "./RecordArchive";
import { RecordBacklinksSection, RecordProperties, RecordReader } from "./RecordPage";
import SourceQuestionProperty from "./SourceQuestionProperty";
import StoredDate from "./StoredDate";

interface DecisionPageLayoutProps {
	/** The decision, or none while a new one is created. */
	record?: DecisionWithDetail;
	dateFormat?: string;
	/** The breadcrumb row's buttons: Edit, Open in editor and More actions, or Cancel and Save while editing. */
	actions?: ReactNode;
	reviewActions?: ReactNode;
	/** The heading while reading, the field while editing. */
	title: ReactNode;
	/** The value of the Status property: the Status control, or the badge alone when the decision cannot change. */
	status: ReactNode;
	/** The Markdown whose sections the outline lists. Only the reading page has an outline. */
	outlineKey?: string;
	/** The rest of the reading column, below the title and its line of ID and date. */
	children: ReactNode;
}

/**
 * The decision page in either mode, as TaskPageLayout is for tasks: DecisionReader and DecisionEditor pass what differs
 * between reading and editing, and the record page's frame, the line of ID and date and the Properties stay the same.
 */
export default function DecisionPageLayout({
	record,
	dateFormat,
	actions,
	reviewActions,
	title,
	status,
	outlineKey,
	children,
}: DecisionPageLayoutProps) {
	const { t } = useI18n();
	const sectionTitles = useMemo(
		() => DECISION_SECTION_KEYS.map((key) => t(`decisions.section.${key}` as TranslationKey)),
		[t],
	);
	return (
		<RecordReader
			index={{ path: "/decisions", label: t("nav.decisions") }}
			id={record?.id ?? t("decisions.newDecision")}
			closeLabel={t("decisions.closeDecision")}
			actions={actions}
			outlineKey={outlineKey}
			outlineTitles={sectionTitles}
			properties={
				<>
					<DecisionProperties record={record} status={status} dateFormat={dateFormat} />
					{outlineKey !== undefined && <RecordBacklinksSection referencedBy={record?.referencedBy} />}
				</>
			}
		>
			{title}
			{record && (
				<div className="flex flex-wrap items-center gap-3">
					<div className="record-meta">
						<span>{record.id}</span>
						<StoredDate value={record.date} dateFormat={dateFormat} />
						{record.archived && <ArchivedLabel />}
					</div>
					{reviewActions}
				</div>
			)}
			{children}
		</RecordReader>
	);
}

/** The Properties of the decision page. A new decision has no date or history yet, so it has only the Status. */
function DecisionProperties({
	record,
	status,
	dateFormat,
}: Pick<DecisionPageLayoutProps, "record" | "status" | "dateFormat">) {
	const { sections, workspaceRecords } = useBrowserAccess();
	const { t } = useI18n();
	const location = useLocation();
	const statusProperty = (
		<>
			<dt>{t("common.status")}</dt>
			<dd>{status}</dd>
		</>
	);
	if (!record) return <RecordProperties>{statusProperty}</RecordProperties>;

	const source = record.sourceQuestion;
	const origin = questionOwner(record) ?? (workspaceRecords ? "." : undefined);
	return (
		<RecordProperties>
			{statusProperty}
			<dt>{t("common.date")}</dt>
			<dd>
				<StoredDate value={record.date} dateFormat={dateFormat} />
			</dd>
			<dt>{t("common.updated")}</dt>
			<dd>{record.updatedDate ? <StoredDate value={record.updatedDate} dateFormat={dateFormat} /> : t("common.never")}</dd>
			{source && !origin && sections.tasks && (
				<SourceQuestionProperty
					key={`${record.id}/${formatSourceQuestion(source)}`}
					source={source}
					decisionId={record.id}
				/>
			)}
			{origin && source && (
				<>
					<dt>{t("decisions.sourceQuestion")}</dt>
					<dd>
						<a
							href={`${projectPageBase(origin)}${createUrlPath("/tasks", source.taskId, "")}#q${source.index}`}
							className="rounded text-accent-text underline-offset-2 hover:underline focus-ring"
						>
							{formatSourceQuestion({ ...source, projectId: origin })}
						</a>
					</dd>
				</>
			)}
			{(record.lineage?.supersedes?.length ?? 0) > 0 && (
				<>
					<dt>{t("decisions.supersedes")}</dt>
					<dd>
						{record.lineage?.supersedes.map((item) => (
							<ReplacementDecisionLink key={item.id} id={item.id} indexSearch={location.state?.indexSearch} />
						))}
					</dd>
				</>
			)}
			<dt>{t("decisions.supersededBy")}</dt>
			<dd>
				{record.supersededBy ? (
					<ReplacementDecisionLink id={record.supersededBy} indexSearch={location.state?.indexSearch} />
				) : (
					t("common.none")
				)}
			</dd>
		</RecordProperties>
	);
}
