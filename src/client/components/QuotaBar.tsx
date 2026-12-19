import { useId } from 'react';
import { HardDrive } from 'lucide-react';
import type { QuotaInfo } from '../../shared/types.ts';
import { formatBytes } from '../utils/format.ts';

interface QuotaBarProps {
  quota: QuotaInfo | null;
}

export function QuotaBar({ quota }: QuotaBarProps) {
  const labelId = useId();
  if (!quota) {
    return (
      <div className="quota-card" aria-hidden="true">
        <div className="quota-head">
          <span>Google Drive</span>
          <span className="tabular-nums">—</span>
        </div>
        <div className="skeleton-bar" />
      </div>
    );
  }

  const limit = quota.limit;
  const pct =
    limit && limit > 0 ? Math.min(100, Math.round((quota.usage / limit) * 100)) : null;

  return (
    <div className="quota-card">
      <div className="quota-head">
        <span id={labelId} className="quota-title">
          <HardDrive size={14} aria-hidden="true" />
          Dung lượng Drive
        </span>
        {pct !== null && <span className="quota-pct tabular-nums">{pct}%</span>}
      </div>
      {limit !== null && (
        <progress max={100} value={pct ?? 0} aria-labelledby={labelId} />
      )}
      <div className="quota-detail tabular-nums">
        Đã dùng <strong>{formatBytes(quota.usage)}</strong>
        {limit ? ` / ${formatBytes(limit)}` : ''}
      </div>
    </div>
  );
}
