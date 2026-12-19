import { useCallback, useEffect, useId, useRef, useState } from 'react';
import {
  Check,
  Columns2,
  Download,
  Eye,
  FileCode2,
  Pencil,
  Save,
  X,
} from 'lucide-react';
import type { FileItem } from '../../shared/types.ts';
import { getDownloadUrl, getTextContent, updateTextContent } from '../api/client.ts';
import { safeRenderMarkdown } from '../utils/sanitize.ts';
import { CopyButton } from './CopyButton.tsx';

type EditorMode = 'preview' | 'split' | 'edit';

interface TextEditorDialogProps {
  file: FileItem | null;
  initialMode?: EditorMode;
  onClose: () => void;
  onSaved: (updated: FileItem) => void;
}

export function TextEditorDialog({
  file,
  initialMode,
  onClose,
  onSaved,
}: TextEditorDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  const discardBtnRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const dirtyMsgId = useId();

  const isMarkdown = Boolean(file && /\.(md|markdown)$/i.test(file.name));

  const [mode, setMode] = useState<EditorMode>('preview');
  const [originalContent, setOriginalContent] = useState('');
  const [draft, setDraft] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  const isDirty = !loading && draft !== originalContent;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (file && !dialog.open) {
      dialog.showModal();
    } else if (!file && dialog.open) {
      dialog.close();
    }
  }, [file]);

  useEffect(() => {
    if (!file) return;
    let active = true;
    const defaultMode: EditorMode =
      initialMode ?? (/\.(md|markdown)$/i.test(file.name) ? 'preview' : 'edit');
    setMode(defaultMode);
    setLoading(true);
    setError(null);
    setSavedNotice(null);
    setConfirmDiscard(false);
    setOriginalContent('');
    setDraft('');

    getTextContent(file.id)
      .then((res) => {
        if (!active) return;
        setOriginalContent(res.content);
        setDraft(res.content);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Không thể đọc nội dung tệp.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [file, initialMode]);

  useEffect(() => {
    if (!file || !isMarkdown || loading || mode === 'edit') return;
    const el = previewRef.current;
    if (!el) return;
    let cancelled = false;
    safeRenderMarkdown(el, draft || '*Tệp trống — chuyển sang chế độ Chỉnh sửa để viết nội dung.*').catch(
      () => {
        if (!cancelled && el) {
          el.textContent = draft;
        }
      }
    );
    return () => {
      cancelled = true;
    };
  }, [draft, file, isMarkdown, loading, mode]);

  const handleSave = useCallback(async () => {
    if (!file || saving || !isDirty) return;
    setSaving(true);
    setError(null);
    setConfirmDiscard(false);
    try {
      const updated = await updateTextContent(file.id, draft);
      setOriginalContent(draft);
      const time = new Intl.DateTimeFormat('vi-VN', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      }).format(new Date());
      setSavedNotice(`Đã lưu lúc ${time}`);
      onSaved(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể lưu tệp lên Google Drive.');
    } finally {
      setSaving(false);
    }
  }, [draft, file, isDirty, onSaved, saving]);

  const requestSafeClose = useCallback(() => {
    if (isDirty) {
      setConfirmDiscard(true);
      requestAnimationFrame(() => discardBtnRef.current?.focus());
      return;
    }
    dialogRef.current?.close();
  }, [isDirty]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleCancel = (e: Event) => {
      if (isDirty) {
        e.preventDefault();
        setConfirmDiscard(true);
        requestAnimationFrame(() => discardBtnRef.current?.focus());
      }
    };

    const handleClose = () => {
      dialog.returnValue = '';
      setConfirmDiscard(false);
      onClose();
    };

    dialog.addEventListener('cancel', handleCancel);
    dialog.addEventListener('close', handleClose);
    return () => {
      dialog.removeEventListener('cancel', handleCancel);
      dialog.removeEventListener('close', handleClose);
    };
  }, [isDirty, onClose]);

  useEffect(() => {
    if (!file) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleSave();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [file, handleSave]);

  const lineCount = draft ? draft.split(/\r?\n/).length : 0;
  const charCount = draft.length;

  const closedByProps = ({ closedby: isDirty ? 'none' : 'closerequest' }) as Record<string, string>;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      className="dialog-editor"
      {...closedByProps}
    >
      <div className="editor-shell">
        <div className="editor-header">
          <div className="editor-title-group">
            <span className="file-icon-tile tone-doc">
              <FileCode2 size={17} aria-hidden="true" />
            </span>
            <div className="editor-title-text">
              <h2 id={titleId} title={file?.name}>
                {file?.name ?? 'Trình soạn thảo'}
              </h2>
              <span className="editor-status-line">
                {isDirty ? (
                  <span className="status-dirty">Có thay đổi chưa lưu</span>
                ) : savedNotice ? (
                  <span className="status-saved">
                    <Check size={13} aria-hidden="true" /> {savedNotice}
                  </span>
                ) : (
                  <span>{isMarkdown ? 'Markdown (.md)' : 'Văn bản thuần (.txt)'}</span>
                )}
              </span>
            </div>
          </div>

          <div className="editor-header-controls">
            <div className="segmented-control" role="group" aria-label="Chế độ xem và chỉnh sửa">
              <button
                type="button"
                className={`seg-btn-labeled${mode === 'preview' ? ' is-active' : ''}`}
                aria-pressed={mode === 'preview'}
                onClick={() => setMode('preview')}
              >
                <Eye size={14} aria-hidden="true" />
                <span>Xem trước</span>
              </button>
              {isMarkdown && (
                <button
                  type="button"
                  className={`seg-btn-labeled seg-split-only${mode === 'split' ? ' is-active' : ''}`}
                  aria-pressed={mode === 'split'}
                  onClick={() => setMode('split')}
                >
                  <Columns2 size={14} aria-hidden="true" />
                  <span>Chia đôi</span>
                </button>
              )}
              <button
                type="button"
                className={`seg-btn-labeled${mode === 'edit' ? ' is-active' : ''}`}
                aria-pressed={mode === 'edit'}
                onClick={() => setMode('edit')}
              >
                <Pencil size={14} aria-hidden="true" />
                <span>Chỉnh sửa</span>
              </button>
            </div>

            <CopyButton value={draft} label="Copy toàn bộ nội dung tệp" />

            {file && (
              <a
                className="btn btn-icon"
                href={getDownloadUrl(file.id, false)}
                download={file.name}
                aria-label={`Tải về ${file.name}`}
                title="Tải về"
              >
                <Download size={16} aria-hidden="true" />
              </a>
            )}

            <button
              type="button"
              className="btn btn-icon"
              aria-label="Đóng trình soạn thảo"
              onClick={requestSafeClose}
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>
        </div>

        {error && (
          <div role="alert" className="alert-error" style={{ margin: '0.75rem 1.25rem 0' }}>
            {error}
          </div>
        )}

        <div className={`editor-body mode-${mode}`}>
          {loading ? (
            <div className="editor-loading">Đang tải nội dung từ Google Drive...</div>
          ) : (
            <>
              {(mode === 'edit' || mode === 'split') && (
                <div className="editor-pane editor-pane-input">
                  <label htmlFor="hub-text-editor-area" className="visually-hidden">
                    Nội dung tệp {file?.name}
                  </label>
                  <textarea
                    id="hub-text-editor-area"
                    className="editor-textarea"
                    value={draft}
                    spellCheck={false}
                    placeholder={
                      isMarkdown
                        ? '# Tiêu đề ghi chú\n\nViết nội dung Markdown ở đây...'
                        : 'Nhập nội dung văn bản...'
                    }
                    onChange={(e) => {
                      setDraft(e.target.value);
                      setSavedNotice(null);
                      if (confirmDiscard) setConfirmDiscard(false);
                    }}
                  />
                </div>
              )}

              {(mode === 'preview' || mode === 'split') && (
                <div className="editor-pane editor-pane-preview">
                  {isMarkdown ? (
                    <div ref={previewRef} className="markdown-prose" />
                  ) : (
                    <pre className="plain-text-preview">{draft || '(Tệp trống)'}</pre>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        <div className="editor-footer">
          <div className="editor-footer-meta tabular-nums">
            <span>{lineCount} dòng</span>
            <span>{charCount} ký tự</span>
            <span className="shortcut-hint">Ctrl+S để lưu</span>
          </div>

          <div className="editor-footer-actions">
            <span
              id={dirtyMsgId}
              className="dirty-warning"
              style={{ visibility: confirmDiscard ? 'visible' : 'hidden' }}
            >
              Nội dung chưa được lưu. Đóng mà không lưu?
            </span>

            {confirmDiscard && (
              <button
                ref={discardBtnRef}
                type="button"
                className="btn btn-danger"
                aria-describedby={dirtyMsgId}
                onClick={() => {
                  setConfirmDiscard(false);
                  dialogRef.current?.close();
                }}
              >
                Bỏ thay đổi
              </button>
            )}

            <button type="button" className="btn" onClick={requestSafeClose} disabled={saving}>
              Đóng
            </button>

            <button
              type="button"
              className="btn btn-primary"
              disabled={saving || loading || !isDirty}
              onClick={handleSave}
            >
              <Save size={15} aria-hidden="true" />
              {saving ? 'Đang lưu...' : 'Lưu lên Drive'}
            </button>
          </div>
        </div>
      </div>
    </dialog>
  );
}
