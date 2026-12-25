import React from 'react';
import { useI18n } from '../contexts/I18nContext';
import { useOptionalTheme } from '../contexts/ThemeContext';
import { IconButton } from './ui';

/**
 * The theme switch at the foot of the sidebar: an outline icon at the size of the sidebar's other icons, sharing the
 * 32px IconButton box with an invisible mobile touch region.
 */
const ThemeToggle: React.FC = () => {
	const themeContext = useOptionalTheme();
	const { t } = useI18n();
	if (!themeContext) return null;
	const { theme, toggleTheme } = themeContext;
	const label = theme === 'light' ? t('theme.switchToDark') : t('theme.switchToLight');

	return (
		<IconButton label={label} touchTarget onClick={toggleTheme}>
			<svg
				className="size-4"
				viewBox="0 0 16 16"
				fill="none"
				stroke="currentColor"
				strokeWidth="1.5"
				strokeLinecap="round"
				strokeLinejoin="round"
				aria-hidden="true"
			>
				{theme === 'light' ? (
					<path d="M13 9.5A5.5 5.5 0 0 1 6.5 3 5.5 5.5 0 1 0 13 9.5z" />
				) : (
					<>
						<circle cx="8" cy="8" r="2.75" />
						<path d="M8 1.75v1.5M8 12.75v1.5M1.75 8h1.5M12.75 8h1.5M3.6 3.6l1.05 1.05M11.35 11.35l1.05 1.05M3.6 12.4l1.05-1.05M11.35 4.65l1.05-1.05" />
					</>
				)}
			</svg>
		</IconButton>
	);
};

export default ThemeToggle;
