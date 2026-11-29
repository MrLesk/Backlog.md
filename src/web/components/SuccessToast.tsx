import React from 'react';

interface SuccessToastProps {
	message: string;
	onDismiss: () => void;
	icon?: React.ReactNode;
}

export function SuccessToast({ message, onDismiss, icon }: SuccessToastProps) {
	return (
		<div className="fixed top-4 right-4 bg-ink text-on-ink px-6 py-4 rounded-control shadow-xl flex items-center gap-3 animate-slide-in-right z-50 border border-ink transition-colors duration-200">
			{icon || <div className="w-2 h-2 bg-on-ink rounded-circle" />}
			{/* pre-line keeps a multi-line message, such as a cleanup result, on separate lines. */}
			<span className="font-medium whitespace-pre-line">{message}</span>
				<button
					onClick={onDismiss}
					className="ml-2 text-on-ink hover:opacity-90 transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-on-ink rounded-control p-1"
					aria-label="Dismiss"
				>
					<svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
						<path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
				</svg>
			</button>
		</div>
	);
}
