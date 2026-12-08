import type React from "react";
import { useI18n } from "../contexts/I18nContext";
import { formatStoredDateForCompactDisplay, formatStoredDateForDisplay } from "../utils/date-display";

interface StoredDateProps {
	value?: string;
	dateFormat?: string;
	/** Dense lists render recent values relatively ("today", "3d ago"). */
	compact?: boolean;
	className?: string;
}

/**
 * Renders a stored UTC date as local time with the canonical UTC value on hover, in the mono face.
 * Every web surface showing a stored date goes through this, so no component converts on its own.
 */
const StoredDate: React.FC<StoredDateProps> = ({ value, dateFormat, compact = false, className }) => {
	const { locale } = useI18n();
	const { text, title } = compact
		? formatStoredDateForCompactDisplay(value, { dateFormat, locale })
		: formatStoredDateForDisplay(value, { dateFormat });

	return (
		<span className={className ? `font-mono ${className}` : "font-mono"} title={title}>
			{text}
		</span>
	);
};

export default StoredDate;
