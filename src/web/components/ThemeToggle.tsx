import React from 'react';
import { useI18n } from '../contexts/I18nContext';
import { useOptionalTheme } from '../contexts/ThemeContext';

/**
 * The theme switch at the foot of the sidebar: an outline icon at the size of the sidebar's other icons, in a button as
 * tall as a sidebar row (a touch target in the drawer, compact from lg up).
 */
const ThemeToggle: React.FC = () => {
	const themeContext = useOptionalTheme();
	const { t } = useI18n();
	if (!themeContext) return null;
	const { theme, toggleTheme } = themeContext;
	const label = theme === 'light' ? t('theme.switchToDark') : t('theme.switchToLight');

	return (
		<button
			type="button"
			onClick={toggleTheme}
			className="flex size-11 shrink-0 items-center justify-center rounded-control text-ink-2 hover:bg-hover hover:text-ink transition-colors duration-200 focus-ring lg:size-8"
			aria-label={label}
			title={label}
		>
			<svg
				className="size-4"
				viewBox="0 0 16 16"
				fill="none"
				stroke="currentColor"
				strokeWidth="1.4"
				strokeLinecap="round"
				strokeLinejoin="round"
				aria-hidden="true"
			>
				{theme === 'light' ? (
					// A moon, to switch to dark.
					<path d="M13 9.5A5.5 5.5 0 0 1 6.5 3 5.5 5.5 0 1 0 13 9.5z" />
				) : (
					// A sun, to switch to light.
					<>
						<circle cx="8" cy="8" r="2.75" />
						<path d="M8 1.75v1.5M8 12.75v1.5M1.75 8h1.5M12.75 8h1.5M3.6 3.6l1.05 1.05M11.35 11.35l1.05 1.05M3.6 12.4l1.05-1.05M11.35 4.65l1.05-1.05" />
					</>
				)}
			</svg>
		</button>
	);
};

export default ThemeToggle;
