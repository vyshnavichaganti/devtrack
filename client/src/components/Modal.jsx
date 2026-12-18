import { useEffect } from 'react';

export function Modal({
  isOpen,
  title,
  onClose,
  children,
  size = 'md',
  disableEscape = false,
  elevated = false,
}) {
  useEffect(() => {
    if (!isOpen || disableEscape) return undefined;

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose, disableEscape]);

  if (!isOpen) return null;

  return (
    <div
      className={elevated ? 'modal-backdrop modal-backdrop-elevated' : 'modal-backdrop'}
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div className={`modal-card modal-${size}`}>
        <div className="modal-header">
          <h2 id="modal-title" className="modal-title">
            {title}
          </h2>
          <button
            type="button"
            className="icon-button"
            onClick={onClose}
            aria-label="Close modal"
          >
            ✕
          </button>
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  );
}
