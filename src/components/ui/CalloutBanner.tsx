import type { ReactNode } from 'react';
import { AlertTriangle, CheckCircle2, Info, ShieldAlert } from 'lucide-react';

export type CalloutTone = 'info' | 'warning' | 'danger' | 'success';

export interface CalloutBannerProps {
  tone?: CalloutTone;
  title?: string;
  children: ReactNode;
  className?: string;
}

const TONE_STYLES: Record<CalloutTone, { container: string; icon: string }> = {
  info: {
    container: 'border-sky-200 bg-sky-50 text-sky-900',
    icon: 'text-sky-600',
  },
  warning: {
    container: 'border-amber-200 bg-amber-50 text-amber-900',
    icon: 'text-amber-600',
  },
  danger: {
    container: 'border-rose-200 bg-rose-50 text-rose-900',
    icon: 'text-rose-600',
  },
  success: {
    container: 'border-emerald-200 bg-emerald-50 text-emerald-900',
    icon: 'text-emerald-600',
  },
};

export function CalloutBanner({
  tone = 'info',
  title,
  children,
  className = '',
}: CalloutBannerProps) {
  const styles = TONE_STYLES[tone];
  const Icon =
    tone === 'warning'
      ? AlertTriangle
      : tone === 'danger'
        ? ShieldAlert
        : tone === 'success'
          ? CheckCircle2
          : Info;

  return (
    <div
      role={tone === 'danger' || tone === 'warning' ? 'alert' : 'note'}
      className={`flex items-start gap-2.5 rounded-lg border px-3.5 py-2.5 text-xs leading-relaxed ${styles.container} ${className}`.trim()}
    >
      <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${styles.icon}`} aria-hidden="true" />
      <div className="min-w-0 flex-1">
        {title && <div className="font-semibold">{title}</div>}
        <div className={title ? 'mt-0.5' : ''}>{children}</div>
      </div>
    </div>
  );
}
