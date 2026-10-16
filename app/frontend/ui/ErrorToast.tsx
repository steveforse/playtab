import { useEffect, useRef, type ReactNode } from 'react';

export function ErrorToast({ message, onDismiss, children }: {
  message: string;
  onDismiss: () => void;
  children?: ReactNode;
}) {
  const dismissRef = useRef(onDismiss);
  dismissRef.current = onDismiss;

  useEffect(() => {
    const timer = window.setTimeout(() => dismissRef.current(), 5000);
    return () => window.clearTimeout(timer);
  }, [message]);

  return <div className="alert score-error-toast" role="alert">
    <span className="score-error-toast-message">{message}</span>
    {children}
    <button type="button" className="score-error-toast-dismiss" aria-label="Dismiss error" onClick={onDismiss}>×</button>
  </div>;
}
