import initRequired from "./init-required.md" with { type: "text" };
import overview from "./overview.md" with { type: "text" };
import taskCreation from "./task-creation.md" with { type: "text" };
import taskExecution from "./task-execution.md" with { type: "text" };
import taskFinalization from "./task-finalization.md" with { type: "text" };
import workspace from "./workspace.md" with { type: "text" };

export const CLI_WORKFLOW_OVERVIEW = overview.trim();
export const CLI_WORKSPACE_OVERVIEW = workspace.trim();
export const CLI_TASK_CREATION_GUIDE = taskCreation.trim();
export const CLI_TASK_EXECUTION_GUIDE = taskExecution.trim();
export const CLI_TASK_FINALIZATION_GUIDE = taskFinalization.trim();
export const CLI_INIT_REQUIRED_GUIDE = initRequired.trim();

export const WORKFLOW_GUIDE_KEYS = ["overview", "task-creation", "task-execution", "task-finalization"] as const;
export const INSTRUCTION_GUIDE_KEYS = [...WORKFLOW_GUIDE_KEYS, "init-required"] as const;

export type WorkflowGuideKey = (typeof WORKFLOW_GUIDE_KEYS)[number];
export type InstructionGuideKey = (typeof INSTRUCTION_GUIDE_KEYS)[number];

export interface WorkflowGuideDefinition<Key extends InstructionGuideKey = InstructionGuideKey> {
	key: Key;
	name: string;
	description: string;
	resourceText: string;
}

export const INSTRUCTION_GUIDES: WorkflowGuideDefinition[] = [
	{
		key: "overview",
		name: "Backlog Workflow Overview",
		description: "When to create tasks and the core Backlog workflow",
		resourceText: CLI_WORKFLOW_OVERVIEW,
	},
	{
		key: "task-creation",
		name: "Task Creation Guide",
		description: "How to search, scope, and create tasks",
		resourceText: CLI_TASK_CREATION_GUIDE,
	},
	{
		key: "task-execution",
		name: "Task Execution Guide",
		description: "How to plan, update, and work through tasks",
		resourceText: CLI_TASK_EXECUTION_GUIDE,
	},
	{
		key: "task-finalization",
		name: "Task Finalization Guide",
		description: "How to verify, summarize, and finish work",
		resourceText: CLI_TASK_FINALIZATION_GUIDE,
	},
	{
		key: "init-required",
		name: "Backlog Init Required Guide",
		description: "How to initialize Backlog.md in this directory",
		resourceText: CLI_INIT_REQUIRED_GUIDE,
	},
];

export function getInstructionGuideByKey(key: InstructionGuideKey): WorkflowGuideDefinition | undefined {
	return INSTRUCTION_GUIDES.find((guide) => guide.key === key);
}
