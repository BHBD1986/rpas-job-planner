import { AlertTriangle, CheckCircle2, CloudOff, Loader2 } from 'lucide-react';
import { Badge } from '../ui';
import type { SaveStatus } from '../../store/useWorkspaceStore';

interface SaveStatusBadgeProps {
  status: SaveStatus;
  error: string | null;
}

export function SaveStatusBadge({ status, error }: SaveStatusBadgeProps) {
  if (status === 'saving') {
    return (
      <Badge tone="sky">
        <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
        Saving...
      </Badge>
    );
  }
  if (status === 'error') {
    return (
      <Badge tone="rose" className="max-w-[200px] truncate">
        <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
        <span className="truncate" title={error ?? 'Storage error'}>
          Save error
        </span>
      </Badge>
    );
  }
  if (status === 'saved') {
    return (
      <Badge tone="emerald">
        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
        Saved to browser
      </Badge>
    );
  }
  return (
    <Badge tone="neutral">
      <CloudOff className="h-3 w-3" aria-hidden="true" />
      Local mode
    </Badge>
  );
}
