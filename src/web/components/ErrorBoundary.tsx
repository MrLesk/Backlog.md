import React from 'react';
import { useI18n } from '../contexts/I18nContext';
import { PRIMARY_BUTTON } from './ui/controls';

interface ErrorBoundaryState {
	hasError: boolean;
	error?: Error;
	errorInfo?: React.ErrorInfo;
}

interface ErrorBoundaryProps {
	children: React.ReactNode;
	fallback?: React.ComponentType<{ error?: Error; resetError: () => void }>;
	onError?: (error: Error, errorInfo: React.ErrorInfo) => void;
}

const DefaultErrorFallback: React.FC<{ error?: Error; resetError: () => void }> = ({ error, resetError }) => {
	const { t } = useI18n();
	return (
	<div className="flex min-h-80 flex-col items-center justify-center rounded-panel border border-line bg-surface p-8 transition-colors duration-200">
		<div className="max-w-md text-center">
			<svg className="mx-auto mb-3 size-8 text-blocked" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
				<path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.732-.833-2.464 0L4.35 16.5c-.77.833.192 2.5 1.732 2.5z" />
			</svg>
			<h3 className="mb-1.5 text-sm font-semibold text-ink">{t("error.somethingWentWrong")}</h3>
			<p className="mb-4 text-[13px] text-ink-2">
				{t("error.unexpectedError")}
			</p>
			{error && process.env.NODE_ENV === 'development' && (
				<details className="mt-3 text-left">
					<summary className="cursor-pointer text-xs font-medium text-ink-2 focus-ring">{t("error.technicalDetails")}</summary>
					<pre className="mt-2 overflow-auto rounded-control border border-line-soft bg-surface-2 p-2.5 font-mono text-xs text-ink-2 transition-colors duration-200">
						{error.message}
					</pre>
				</details>
			)}
			<button
				type="button"
				onClick={resetError}
				className={`mt-4 ${PRIMARY_BUTTON}`}
			>
				{t("common.tryAgain")}
			</button>
		</div>
	</div>
	);
};

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
	constructor(props: ErrorBoundaryProps) {
		super(props);
		this.state = { hasError: false };
	}

	static getDerivedStateFromError(error: Error): ErrorBoundaryState {
		return {
			hasError: true,
			error,
		};
	}

	override componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
		this.setState({
			error,
			errorInfo,
		});

		// Log error to console in development
		if (process.env.NODE_ENV === 'development') {
			console.error('ErrorBoundary caught an error:', error, errorInfo);
		}

		// Call optional error handler
		this.props.onError?.(error, errorInfo);
	}

	resetError = () => {
		this.setState({
			hasError: false,
			error: undefined,
			errorInfo: undefined,
		});
	};

	override render() {
		if (this.state.hasError) {
			const FallbackComponent = this.props.fallback || DefaultErrorFallback;
			return <FallbackComponent error={this.state.error} resetError={this.resetError} />;
		}

		return this.props.children;
	}
}

export default ErrorBoundary;
