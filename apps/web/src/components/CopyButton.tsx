import { Check, Copy } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from './ui/primitives';

interface CopyButtonProps {
  label: string;
  getText: () => string;
  onCopied?: (message: string) => void;
  size?: 'sm' | 'default';
}

function legacyExecCopy(text: string): boolean {
  const prevFocus = document.activeElement as HTMLElement | null;
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.cssText = 'position:fixed;inset-block-start:0;opacity:0';
  document.body.append(textarea);
  textarea.select();
  try {
    return document.execCommand('copy');
  } finally {
    textarea.remove();
    prevFocus?.focus({ preventScroll: true });
  }
}

/**
 * Accessible clipboard copy button with navigator.clipboard + execCommand fallback and live-region feedback.
 */
export function CopyButton({ label, getText, onCopied, size = 'sm' }: CopyButtonProps) {
  const [status, setStatus] = useState<'idle' | 'copied' | 'failed'>('idle');
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const handleCopy = async () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    const text = getText();
    let ok = false;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        ok = true;
      } else {
        ok = legacyExecCopy(text);
      }
    } catch {
      ok = legacyExecCopy(text);
    }

    setStatus(ok ? 'copied' : 'failed');
    onCopied?.(ok ? `${label} copied to clipboard` : 'Unable to copy to clipboard');
    timerRef.current = window.setTimeout(() => {
      setStatus('idle');
    }, 2000);
  };

  return (
    <Button
      type="button"
      variant="outline"
      size={size}
      onClick={handleCopy}
      className="min-h-6 min-w-6 gap-1.5 text-xs"
      aria-label={label}
    >
      {status === 'copied' ? (
        <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
      ) : (
        <Copy className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
      )}
      <span>{status === 'copied' ? 'Copied' : status === 'failed' ? 'Failed' : label}</span>
    </Button>
  );
}
