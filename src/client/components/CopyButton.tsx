import { useEffect, useRef, useState } from 'react';
import { Check, Copy, AlertCircle } from 'lucide-react';

interface CopyButtonProps {
  value: string;
  label: string;
  compact?: boolean;
}

let lastAnnouncedMessage = '';

function legacyCopy(text: string): boolean {
  const previousFocus = document.activeElement as HTMLElement | null;
  const field = Object.assign(document.createElement('textarea'), { value: text });
  field.setAttribute('readonly', '');
  field.style.cssText = 'position:fixed;inset-block-start:0;opacity:0';
  document.body.append(field);
  field.select();
  try {
    return document.execCommand('copy');
  } finally {
    field.remove();
    previousFocus?.focus?.({ preventScroll: true });
  }
}

export function CopyButton({ value, label, compact = false }: CopyButtonProps) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const [tipText, setTipText] = useState('');
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const handleCopy = async () => {
    if (!value) return;
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }

    let ok = false;
    try {
      await navigator.clipboard.writeText(value);
      ok = true;
    } catch {
      ok = legacyCopy(value);
    }

    let message = ok ? 'Đã copy' : 'Lỗi copy';
    if (message === lastAnnouncedMessage) {
      message += '\u00A0';
    }
    lastAnnouncedMessage = message;

    setState(ok ? 'copied' : 'failed');
    setTipText('');
    requestAnimationFrame(() => setTipText(message));

    timerRef.current = window.setTimeout(() => {
      setState('idle');
      setTipText('');
      timerRef.current = null;
    }, 1800);
  };

  return (
    <span className="copy-wrap">
      <button
        type="button"
        className={`icon-action copy-btn${compact ? ' is-compact' : ''}`}
        aria-label={label}
        title={label}
        data-copied={state === 'copied' ? '' : undefined}
        data-failed={state === 'failed' ? '' : undefined}
        onClick={handleCopy}
      >
        {state === 'copied' ? (
          <Check size={14} aria-hidden="true" />
        ) : state === 'failed' ? (
          <AlertCircle size={14} aria-hidden="true" />
        ) : (
          <Copy size={14} aria-hidden="true" />
        )}
      </button>
      <span
        className={`copy-tip${state !== 'idle' ? ' is-visible' : ''}${
          state === 'failed' ? ' is-failed' : ''
        }`}
        role="status"
      >
        {tipText}
      </span>
    </span>
  );
}
