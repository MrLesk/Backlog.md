import MDEditor from "@uiw/react-md-editor";
import { useTheme } from "../contexts/ThemeContext";

interface MarkdownEditorProps {
	value: string;
	onChange: (value: string) => void;
	/** In pixels, or a CSS length such as "65vh". The person can drag the editor taller. */
	height: number | string;
	/** The accessible name of the text, such as "Context". Without one, the library names it "Markdown editor". */
	label?: string;
	placeholder?: string;
}

/**
 * The Markdown editor of the task, document and decision pages: the source with the library's toolbar. It takes the
 * shared colors of the active theme (task-markdown in source.css) and the app's sans type, which source.css sets for
 * every editor.
 */
export default function MarkdownEditor({ value, onChange, height, label, placeholder }: MarkdownEditorProps) {
	const { theme } = useTheme();
	return (
		<div className="task-markdown overflow-hidden rounded-control border border-line">
			<MDEditor
				value={value}
				onChange={(next) => onChange(next ?? "")}
				preview="edit"
				height={height}
				data-color-mode={theme}
				textareaProps={{ "aria-label": label, placeholder }}
			/>
		</div>
	);
}
