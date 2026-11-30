import { useMemo, type ReactNode } from "react";
import { useLocation } from "react-router-dom";
import {
	DECISION_SECTION_KEYS,
	decisionSectionTitle,
	getAdditionalDecisionMarkdown,
} from "../../markdown/structured-sections";
import type { Decision } from "../../types";
import { formatSourceQuestion } from "../../utils/decision-source-question";
import { useBrowserAccess } from "../contexts/BrowserAccessContext";
import { useTheme } from "../contexts/ThemeContext";
import { projectPageBase } from "../lib/workspace";
import { collectReadingSections } from "../utils/reading-markdown";
import { createUrlPath } from "../utils/urlHelpers";
import { DecisionStatusBadge, DecisionStatusMark, ReplacementDecisionLink } from "./DecisionStatus";
import MermaidMarkdown from "./MermaidMarkdown";
import { ArchivedLabel } from "./RecordArchive";
import { RecordProperties, RecordReader } from "./RecordPage";
import SourceQuestionProperty from "./SourceQuestionProperty";
import StoredDate from "./StoredDate";

const sectionTitles = DECISION_SECTION_KEYS.map(decisionSectionTitle);

interface DecisionReaderProps {
	record: Decision;
	actions?: ReactNode;
	notice?: ReactNode;
	dateFormat?: string;
}

export default function DecisionReader({ record, actions, notice, dateFormat }: DecisionReaderProps) {
	const { theme } = useTheme();
	const { sections, workspaceRecords } = useBrowserAccess();
	const source = record.sourceQuestion;
	const location = useLocation();
	const markdown = useMemo(
		() =>
			collectReadingSections([
				...DECISION_SECTION_KEYS.map((key) => ({
					title: decisionSectionTitle(key),
					body: record[key]?.trim() || "Not recorded",
				})),
				{ body: getAdditionalDecisionMarkdown(record.rawContent) },
			]),
		[record],
	);
	return (
		<RecordReader
			index={{ path: "/decisions", label: "Decisions" }}
			id={record.id}
			closeLabel="Close decision"
			actions={actions}
			outlineKey={markdown.source}
			outlineTitles={sectionTitles}
			properties={
				<RecordProperties>
					<dt>Status</dt>
					<dd>
						<DecisionStatusBadge status={record.status} />
					</dd>
					<dt>Date</dt>
					<dd>
						<StoredDate value={record.date} dateFormat={dateFormat} />
					</dd>
					<dt>Updated</dt>
					<dd>{record.updatedDate ? <StoredDate value={record.updatedDate} dateFormat={dateFormat} /> : "Never"}</dd>
					{source && sections.tasks && (
						<SourceQuestionProperty key={`${record.id}/${formatSourceQuestion(source)}`} source={source} decisionId={record.id} />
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
			}
		>
			<h1 className="record-title">{record.title}</h1>
			<div className="record-meta">
				<span>{record.id}</span>
				<StoredDate value={record.date} dateFormat={dateFormat} />
				{record.archived && <ArchivedLabel />}
			</div>
			{notice}
			{record.status.toLowerCase() === "proposed" && (
				<div className="flex min-h-12 items-center gap-2.5 rounded-[10px] border border-you/30 bg-you-bg px-3.5 py-2.5 text-sm font-medium text-you">
					<DecisionStatusMark status={record.status} /> Proposed, not decided yet
				</div>
			)}
			<div className="record-markdown task-markdown" data-color-mode={theme} data-record-prose>
				<MermaidMarkdown source={markdown.source} sectionHeadings={markdown.headings} theme={theme} />
			</div>
		</RecordReader>
	);
}
