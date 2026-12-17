export function Toast({ notice, onDismiss }) {
  if (!notice) return null;

  return (
    <div
      className={`toast toast-${notice.type}`}
      role={notice.type === 'error' ? 'alert' : 'status'}
    >
      <span className="toast-text">{notice.message}</span>
      <button
        type="button"
        className="toast-close"
        onClick={onDismiss}
        aria-label="Dismiss notification"
      >
        ✕
      </button>
    </div>
  );
}
