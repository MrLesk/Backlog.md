import type { ReactNode } from "react";
import { useLocation } from "react-router-dom";
import { DECISION_SECTION_KEYS, decisionSectionTitle } from "../../markdown/structured-sections";
import type { Decision } from "../../types";
import { formatSourceQuestion } from "../../utils/decision-source-question";
import { useBrowserAccess } from "../contexts/BrowserAccessContext";
import { projectPageBase } from "../lib/workspace";
import { createUrlPath } from "../utils/urlHelpers";
import { ReplacementDecisionLink } from "./DecisionStatus";
import { ArchivedLabel } from "./RecordArchive";
import { RecordProperties, RecordReader } from "./RecordPage";
import SourceQuestionProperty from "./SourceQuestionProperty";
import StoredDate from "./StoredDate";

const sectionTitles = DECISION_SECTION_KEYS.map(decisionSectionTitle);

interface DecisionPageLayoutProps {
	/** The decision, or none while a new one is created. */
	record?: Decision;
	dateFormat?: string;
	/** The breadcrumb row's buttons: Edit, Open in editor and More actions, or Cancel and Save while editing. */
	actions?: ReactNode;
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
	title,
	status,
	outlineKey,
	children,
}: DecisionPageLayoutProps) {
	return (
		<RecordReader
			index={{ path: "/decisions", label: "Decisions" }}
			id={record?.id ?? "New decision"}
			closeLabel="Close decision"
			actions={actions}
			outlineKey={outlineKey}
			outlineTitles={sectionTitles}
			properties={<DecisionProperties record={record} status={status} dateFormat={dateFormat} />}
		>
			{title}
			{record && (
				<div className="record-meta">
					<span>{record.id}</span>
					<StoredDate value={record.date} dateFormat={dateFormat} />
					{record.archived && <ArchivedLabel />}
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
	const location = useLocation();
	const statusProperty = (
		<>
			<dt>Status</dt>
			<dd>{status}</dd>
		</>
	);
	if (!record) return <RecordProperties>{statusProperty}</RecordProperties>;

	const source = record.sourceQuestion;
	return (
		<RecordProperties>
			{statusProperty}
			<dt>Date</dt>
			<dd>
				<StoredDate value={record.date} dateFormat={dateFormat} />
			</dd>
			<dt>Updated</dt>
			<dd>{record.updatedDate ? <StoredDate value={record.updatedDate} dateFormat={dateFormat} /> : "Never"}</dd>
			{source && sections.tasks && (
				<SourceQuestionProperty
					key={`${record.id}/${formatSourceQuestion(source)}`}
					source={source}
					decisionId={record.id}
				/>
			)}
			{workspaceRecords && record.sourceProject && source && (
				<>
					<dt>Source question</dt>
					<dd>
						<a
							href={`${projectPageBase(record.sourceProject)}${createUrlPath("/tasks", source.taskId, "")}#q${source.index}`}
							className="rounded text-accent-text underline-offset-2 hover:underline focus-ring"
						>
							{record.sourceProject}/{formatSourceQuestion(source)}
						</a>
					</dd>
				</>
			)}
			<dt>Superseded by</dt>
			<dd>
				{record.supersededBy ? (
					<ReplacementDecisionLink id={record.supersededBy} indexSearch={location.state?.indexSearch} />
				) : (
					"None"
				)}
			</dd>
		</RecordProperties>
	);
}
