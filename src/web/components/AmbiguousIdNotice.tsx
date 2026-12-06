import { memo } from 'react';

const AmbiguousIdNotice = memo(function AmbiguousIdNotice({ message }: { message: string }) {
    return (
        <div className="flex-1 flex items-center justify-center p-8">
            <div
                role="alert"
                className="w-full max-w-xl rounded-control border border-you bg-you-bg p-6 transition-colors duration-200"
            >
                <h2 className="text-lg font-semibold text-you">
                    This ID matches more than one file
                </h2>
                <pre className="mt-3 whitespace-pre-wrap break-words font-mono text-sm text-you">
                    {message}
                </pre>
            </div>
        </div>
    );
});

export default AmbiguousIdNotice;
