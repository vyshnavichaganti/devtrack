import { SLA_LABELS } from '../constants/issueOptions';
import { formatSlaCountdown } from '../utils/dateFormat';

export function SlaBadge({ sla, showCountdown = false }) {
  if (!sla || !sla.status) return null;

  const countdown = showCountdown ? formatSlaCountdown(sla) : '';

  return (
    <span className={`badge badge-sla-${sla.status}`} title={`SLA: ${SLA_LABELS[sla.status] || sla.status}`}>
      <span className="badge-dot" aria-hidden="true" />
      <span>{SLA_LABELS[sla.status] || sla.status}</span>
      {countdown && <span className="sla-countdown">· {countdown}</span>}
    </span>
  );
}
