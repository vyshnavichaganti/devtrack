export function formatDate(isoString) {
  if (!isoString) return '—';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function formatDateTime(isoString) {
  if (!isoString) return '—';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function toDateInputValue(isoString) {
  if (!isoString) return '';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '';
  return date.toISOString().slice(0, 10);
}

export function toDateTimeLocalValue(isoString) {
  if (!isoString) return '';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  const year = date.getFullYear();
  const month = pad(date.getMonth() + 1);
  const day = pad(date.getDate());
  const hours = pad(date.getHours());
  const minutes = pad(date.getMinutes());
  return `${year}-${month}-${day}T${hours}:${minutes}`;
}

export function formatSlaCountdown(sla) {
  if (!sla) return '';
  if (sla.status === 'met') {
    return sla.resolutionHours !== null && sla.resolutionHours !== undefined
      ? `Met (${sla.resolutionHours}h)`
      : 'Met';
  }
  if (sla.remainingMs === null || sla.remainingMs === undefined) {
    return '';
  }

  const absHours = Math.abs(sla.remainingMs) / (1000 * 60 * 60);
  const label =
    absHours >= 48
      ? `${Math.round(absHours / 24)}d`
      : absHours >= 1
        ? `${Math.round(absHours)}h`
        : `${Math.max(1, Math.round(absHours * 60))}m`;

  if (sla.status === 'breached') {
    return `${label} overdue`;
  }
  return `${label} left`;
}
