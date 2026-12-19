import { useCallback, useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  Dices,
  ExternalLink,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import type { VaultEntry, VaultEntryInput } from '../../shared/types.ts';
import {
  ApiError,
  createVaultEntry,
  deleteVaultEntry,
  listVaultEntries,
  updateVaultEntry,
} from '../api/client.ts';
import {
  generateStrongPassword,
  generateTotp,
  parseTotpSecret,
  type PasswordGenOptions,
  type TotpResult,
} from '../utils/totp.ts';
import { CopyButton } from './CopyButton.tsx';

interface PasswordVaultProps {
  onUnauthorized: () => void;
  externalAddTrigger: number;
}

function normalizeUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)+(\/.*)?$/i.test(trimmed)) {
    return `https://${trimmed}`;
  }
  return null;
}

function displayHostOrTitle(raw: string): string {
  const trimmed = raw.trim();
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      return new URL(trimmed).hostname.replace(/^www\./, '');
    } catch {
      return trimmed;
    }
  }
  return trimmed;
}

function TotpLiveBadge({ secretKey }: { secretKey: string }) {
  const [totp, setTotp] = useState<TotpResult | null>(null);

  useEffect(() => {
    let active = true;
    const refresh = () => {
      generateTotp(secretKey)
        .then((res) => {
          if (active) setTotp(res);
        })
        .catch(() => {
          if (active) setTotp(null);
        });
    };

    refresh();
    const interval = window.setInterval(refresh, 1000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [secretKey]);

  if (!totp) return null;

  const isLow = totp.remainingSeconds <= 5;
  return (
    <div className="totp-chip">
      <span className="totp-code tabular-nums">{totp.formattedCode}</span>
      <span className={`totp-timer tabular-nums${isLow ? ' is-low' : ''}`}>
        {totp.remainingSeconds}s
      </span>
      <CopyButton value={totp.code} label="Copy mã OTP 6 số" compact />
    </div>
  );
}

interface VaultEntryDialogProps {
  open: boolean;
  initial: VaultEntry | null;
  onClose: () => void;
  onSave: (input: VaultEntryInput, existingId?: string) => Promise<void>;
}

function VaultEntryDialog({ open, initial, onClose, onSave }: VaultEntryDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const appId = useId();
  const accountId = useId();
  const userId = useId();
  const passId = useId();
  const secretId = useId();
  const genLenId = useId();

  const [appOrUrl, setAppOrUrl] = useState('');
  const [accountName, setAccountName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [secretKey, setSecretKey] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [showGen, setShowGen] = useState(false);
  const [genOpts, setGenOpts] = useState<PasswordGenOptions>({
    length: 18,
    uppercase: true,
    lowercase: true,
    numbers: true,
    symbols: true,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const handleClose = () => {
      dialog.returnValue = '';
      onClose();
    };
    dialog.addEventListener('close', handleClose);
    return () => dialog.removeEventListener('close', handleClose);
  }, [onClose]);

  useEffect(() => {
    if (open) {
      setAppOrUrl(initial?.appOrUrl ?? '');
      setAccountName(initial?.accountName ?? '');
      setUsername(initial?.username ?? '');
      setPassword(initial?.password ?? '');
      setSecretKey(initial?.secretKey ?? '');
      setShowPass(false);
      setShowGen(false);
      setBusy(false);
      setError(null);
    }
  }, [open, initial]);

  const handleGenerate = () => {
    setPassword(generateStrongPassword(genOpts));
    setShowPass(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!appOrUrl.trim()) {
      setError('Vui lòng nhập URL trang web hoặc tên ứng dụng.');
      return;
    }
    if (!accountName.trim() && !username.trim()) {
      setError('Vui lòng nhập Tên tài khoản hoặc Username đăng nhập.');
      return;
    }

    setBusy(true);
    setError(null);
    try {
      await onSave(
        {
          appOrUrl: appOrUrl.trim(),
          accountName: accountName.trim(),
          username: username.trim(),
          password,
          secretKey: secretKey.trim(),
        },
        initial?.id
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể lưu mục mật khẩu.');
    } finally {
      setBusy(false);
    }
  };

  const isTotpDetected = useMemo(() => Boolean(parseTotpSecret(secretKey)), [secretKey]);

  return (
    <dialog ref={dialogRef} aria-labelledby={titleId} className="dialog-vault">
      <div className="dialog-inner">
        <div className="dialog-header">
          <h2 id={titleId}>{initial ? 'Cập nhật mật khẩu' : 'Thêm tài khoản mới'}</h2>
          <button
            type="button"
            className="btn btn-icon"
            aria-label="Đóng hộp thoại"
            onClick={() => dialogRef.current?.close()}
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        {open && (
          <form onSubmit={handleSubmit} className="vault-form">
            {error && (
              <div role="alert" className="alert-error">
                {error}
              </div>
            )}

            <div className="field">
              <label htmlFor={appId}>
                URL trang web / Tên ứng dụng <span aria-hidden="true">*</span>
              </label>
              <input
                id={appId}
                type="text"
                className="input-control"
                autoFocus
                required
                placeholder="Ví dụ: https://github.com hoặc Facebook"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                value={appOrUrl}
                onChange={(e) => setAppOrUrl(e.target.value)}
              />
            </div>

            <div className="vault-form-grid">
              <div className="field">
                <label htmlFor={accountId}>Tên tài khoản</label>
                <input
                  id={accountId}
                  type="text"
                  className="input-control"
                  placeholder="Ví dụ: GitHub Cá nhân"
                  value={accountName}
                  onChange={(e) => setAccountName(e.target.value)}
                />
              </div>

              <div className="field">
                <label htmlFor={userId}>Username đăng nhập</label>
                <input
                  id={userId}
                  type="text"
                  className="input-control"
                  placeholder="email@domain.com hoặc username"
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                />
              </div>
            </div>

            <div className="field">
              <div className="field-label-row">
                <label htmlFor={passId}>Mật khẩu</label>
                <button
                  type="button"
                  className="btn-ghost"
                  aria-expanded={showGen}
                  onClick={() => setShowGen((prev) => !prev)}
                >
                  <Dices size={14} aria-hidden="true" />
                  Tạo mật khẩu mạnh
                </button>
              </div>
              <div className="password-wrap">
                <input
                  id={passId}
                  type={showPass ? 'text' : 'password'}
                  className="input-control mono-input"
                  autoComplete="off"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <button
                  type="button"
                  className="password-toggle"
                  aria-pressed={showPass}
                  aria-label={showPass ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                  onClick={() => setShowPass((prev) => !prev)}
                >
                  {showPass ? (
                    <EyeOff size={17} aria-hidden="true" />
                  ) : (
                    <Eye size={17} aria-hidden="true" />
                  )}
                </button>
              </div>

              {showGen && (
                <div className="pass-gen-panel">
                  <div className="pass-gen-row">
                    <label htmlFor={genLenId} className="tabular-nums">
                      Độ dài: <strong>{genOpts.length}</strong> ký tự
                    </label>
                    <input
                      id={genLenId}
                      type="range"
                      min={10}
                      max={32}
                      value={genOpts.length}
                      onChange={(e) =>
                        setGenOpts((prev) => ({ ...prev, length: Number(e.target.value) }))
                      }
                    />
                  </div>
                  <div className="pass-gen-checks">
                    <label>
                      <input
                        type="checkbox"
                        checked={genOpts.uppercase}
                        onChange={(e) =>
                          setGenOpts((prev) => ({ ...prev, uppercase: e.target.checked }))
                        }
                      />
                      A–Z
                    </label>
                    <label>
                      <input
                        type="checkbox"
                        checked={genOpts.lowercase}
                        onChange={(e) =>
                          setGenOpts((prev) => ({ ...prev, lowercase: e.target.checked }))
                        }
                      />
                      a–z
                    </label>
                    <label>
                      <input
                        type="checkbox"
                        checked={genOpts.numbers}
                        onChange={(e) =>
                          setGenOpts((prev) => ({ ...prev, numbers: e.target.checked }))
                        }
                      />
                      0–9
                    </label>
                    <label>
                      <input
                        type="checkbox"
                        checked={genOpts.symbols}
                        onChange={(e) =>
                          setGenOpts((prev) => ({ ...prev, symbols: e.target.checked }))
                        }
                      />
                      Ký tự đặc biệt
                    </label>
                  </div>
                  <button type="button" className="btn btn-primary btn-sm" onClick={handleGenerate}>
                    <Dices size={15} aria-hidden="true" />
                    Sinh và điền mật khẩu
                  </button>
                </div>
              )}
            </div>

            <div className="field">
              <label htmlFor={secretId}>Secret key (2FA / khóa bí mật)</label>
              <input
                id={secretId}
                type="text"
                className="input-control mono-input"
                placeholder="Dán mã 2FA Base32 (ví dụ JBSWY3DPEHPK3PXP) hoặc khóa bí mật"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                value={secretKey}
                onChange={(e) => setSecretKey(e.target.value)}
              />
              {isTotpDetected && (
                <small className="totp-hint">
                  <ShieldCheck size={14} aria-hidden="true" />
                  Đã nhận diện mã 2FA TOTP — sẽ tự động sinh mã OTP 6 số theo chu kỳ 30 giây.
                </small>
              )}
            </div>

            <div className="dialog-actions">
              <button type="button" className="btn" onClick={onClose} disabled={busy}>
                Hủy
              </button>
              <button type="submit" className="btn btn-primary" disabled={busy}>
                {busy ? 'Đang mã hóa & lưu...' : initial ? 'Lưu thay đổi' : 'Lưu vào kho'}
              </button>
            </div>
          </form>
        )}
      </div>
    </dialog>
  );
}

interface DeleteVaultDialogProps {
  entry: VaultEntry | null;
  onClose: () => void;
  onConfirm: (id: string) => Promise<void>;
}

function DeleteVaultDialog({ entry, onClose, onConfirm }: DeleteVaultDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (entry && !dialog.open) dialog.showModal();
    else if (!entry && dialog.open) dialog.close();
  }, [entry]);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const handleClose = () => {
      dialog.returnValue = '';
      onClose();
    };
    dialog.addEventListener('close', handleClose);
    return () => dialog.removeEventListener('close', handleClose);
  }, [onClose]);

  return (
    <dialog ref={ref} aria-labelledby={titleId}>
      <div className="dialog-inner">
        <div className="dialog-header">
          <h2 id={titleId}>Xóa mục mật khẩu</h2>
          <button
            type="button"
            className="btn btn-icon"
            aria-label="Đóng hộp thoại"
            onClick={() => ref.current?.close()}
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>
        {entry && (
          <>
            <p style={{ margin: 0 }}>
              Xóa vĩnh viễn thông tin đăng nhập{' '}
              <strong>{entry.accountName || entry.appOrUrl}</strong> khỏi kho mật khẩu?
            </p>
            <div className="dialog-actions">
              <button type="button" className="btn" autoFocus onClick={onClose} disabled={busy}>
                Hủy
              </button>
              <button
                type="button"
                className="btn btn-danger"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await onConfirm(entry.id);
                    onClose();
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                {busy ? 'Đang xóa...' : 'Xóa mật khẩu'}
              </button>
            </div>
          </>
        )}
      </div>
    </dialog>
  );
}

export function PasswordVault({ onUnauthorized, externalAddTrigger }: PasswordVaultProps) {
  const [entries, setEntries] = useState<VaultEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [revealedPass, setRevealedPass] = useState<Record<string, boolean>>({});
  const [revealedSecret, setRevealedSecret] = useState<Record<string, boolean>>({});

  const [editorOpen, setEditorOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<VaultEntry | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<VaultEntry | null>(null);

  const loadVault = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await listVaultEntries();
      setEntries(res.entries);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setErrorMsg(err instanceof Error ? err.message : 'Không thể tải kho mật khẩu.');
    } finally {
      setLoading(false);
    }
  }, [onUnauthorized]);

  useEffect(() => {
    loadVault();
  }, [loadVault]);

  useEffect(() => {
    if (externalAddTrigger > 0) {
      setEditTarget(null);
      setEditorOpen(true);
    }
  }, [externalAddTrigger]);

  const filteredEntries = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter(
      (e) =>
        e.appOrUrl.toLowerCase().includes(q) ||
        e.accountName.toLowerCase().includes(q) ||
        e.username.toLowerCase().includes(q)
    );
  }, [entries, search]);

  const handleSave = async (input: VaultEntryInput, existingId?: string) => {
    if (existingId) {
      const updated = await updateVaultEntry(existingId, input);
      setEntries((prev) => prev.map((item) => (item.id === existingId ? updated : item)));
    } else {
      const created = await createVaultEntry(input);
      setEntries((prev) => [created, ...prev]);
    }
  };

  const handleDelete = async (id: string) => {
    await deleteVaultEntry(id);
    setEntries((prev) => prev.filter((item) => item.id !== id));
  };

  return (
    <>
      <header className="workspace-topbar">
        <div className="workspace-heading">
          <div className="breadcrumbs">
            <span className="crumb-current" aria-current="page">
              Quản lý mật khẩu
            </span>
          </div>
          <span className="workspace-summary tabular-nums">
            {loading && entries.length === 0
              ? 'Đang giải mã kho mật khẩu...'
              : `${filteredEntries.length} mục đã mã hóa AES-256-GCM trên Google Drive`}
          </span>
        </div>

        <div className="toolbar-controls">
          <search>
            <div className="search-box">
              <Search size={15} aria-hidden="true" className="search-box-icon" />
              <label htmlFor="vault-search-input" className="visually-hidden">
                Tìm ứng dụng, tên tài khoản hoặc username
              </label>
              <input
                id="vault-search-input"
                type="search"
                className="search-box-input"
                placeholder="Tìm ứng dụng, username..."
                value={search}
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                onChange={(e) => setSearch(e.target.value)}
              />
              {search && (
                <button
                  type="button"
                  className="search-clear"
                  aria-label="Xóa tìm kiếm"
                  onClick={() => setSearch('')}
                >
                  <X size={14} aria-hidden="true" />
                </button>
              )}
            </div>
          </search>

          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              setEditTarget(null);
              setEditorOpen(true);
            }}
          >
            <Plus size={16} aria-hidden="true" />
            Thêm mật khẩu
          </button>

          <button
            type="button"
            className="btn btn-icon"
            aria-label="Làm mới kho mật khẩu"
            title="Làm mới"
            disabled={loading}
            onClick={loadVault}
          >
            <RefreshCw size={16} aria-hidden="true" className={loading ? 'spin' : undefined} />
          </button>
        </div>
      </header>

      <div className="workspace-body">
        {errorMsg && (
          <div role="alert" className="alert-error">
            {errorMsg}
          </div>
        )}

        {loading && entries.length === 0 ? (
          <div className="skeleton-list" aria-label="Đang tải danh sách mật khẩu">
            {Array.from({ length: 4 }).map((_, idx) => (
              <div key={idx} className="skeleton-row">
                <div className="skeleton-tile" />
                <div className="skeleton-lines">
                  <div className="skeleton-bar" style={{ width: '48%' }} />
                  <div className="skeleton-bar is-short" />
                </div>
                <div className="skeleton-bar is-meta" />
              </div>
            ))}
          </div>
        ) : filteredEntries.length === 0 ? (
          <div className="empty-panel">
            <div className="empty-icon">
              <KeyRound size={26} aria-hidden="true" />
            </div>
            <h2>
              {search ? 'Không tìm thấy tài khoản phù hợp' : 'Kho mật khẩu đang trống'}
            </h2>
            <p>
              {search
                ? 'Thử xóa từ khóa tìm kiếm để xem toàn bộ danh sách đã lưu.'
                : 'Lưu tập trung thông tin đăng nhập, mật khẩu và mã 2FA Secret Key (tự mã hóa AES-256-GCM trong Google Drive của bạn).'}
            </p>
            <div className="empty-actions">
              {search ? (
                <button type="button" className="btn btn-primary" onClick={() => setSearch('')}>
                  Hiển thị tất cả
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => {
                    setEditTarget(null);
                    setEditorOpen(true);
                  }}
                >
                  <Plus size={16} aria-hidden="true" />
                  Thêm tài khoản đầu tiên
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="table-card">
            <div
              tabIndex={0}
              role="region"
              aria-labelledby="vault-table-caption"
              className="table-wrapper"
            >
              <table className="vault-table">
                <caption id="vault-table-caption" className="visually-hidden">
                  Danh sách tài khoản và mật khẩu đã lưu
                </caption>
                <colgroup>
                  <col className="vcol-app" />
                  <col className="vcol-account" />
                  <col className="vcol-user" />
                  <col className="vcol-pass" />
                  <col className="vcol-secret" />
                  <col className="vcol-actions" />
                </colgroup>
                <thead>
                  <tr>
                    <th scope="col">Ứng dụng / URL</th>
                    <th scope="col">Tên tài khoản</th>
                    <th scope="col">Username</th>
                    <th scope="col">Password</th>
                    <th scope="col">Secret key</th>
                    <th scope="col" className="is-actions">
                      Thao tác
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {filteredEntries.map((entry) => {
                    const href = normalizeUrl(entry.appOrUrl);
                    const isPassVisible = Boolean(revealedPass[entry.id]);
                    const isSecretVisible = Boolean(revealedSecret[entry.id]);
                    const isTotp = Boolean(parseTotpSecret(entry.secretKey));

                    return (
                      <tr key={entry.id}>
                        <th scope="row">
                          <div className="vault-app-cell">
                            <span className="file-icon-tile tone-doc">
                              {href ? (
                                <Globe size={17} aria-hidden="true" />
                              ) : (
                                <KeyRound size={17} aria-hidden="true" />
                              )}
                            </span>
                            <div className="vault-app-text">
                              <span className="vault-app-name" title={entry.appOrUrl}>
                                {displayHostOrTitle(entry.appOrUrl)}
                              </span>
                              {href && (
                                <a
                                  href={href}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="vault-url-link"
                                  title={href}
                                >
                                  Mở trang
                                  <ExternalLink size={11} aria-hidden="true" />
                                </a>
                              )}
                            </div>
                          </div>
                        </th>

                        <td>
                          <span className="vault-cell-text" title={entry.accountName}>
                            {entry.accountName || '—'}
                          </span>
                        </td>

                        <td>
                          {entry.username ? (
                            <div className="vault-inline-secret">
                              <span className="vault-cell-text mono-text" title={entry.username}>
                                {entry.username}
                              </span>
                              <CopyButton
                                value={entry.username}
                                label={`Copy username của ${entry.accountName || entry.appOrUrl}`}
                                compact
                              />
                            </div>
                          ) : (
                            <span className="cell-muted">—</span>
                          )}
                        </td>

                        <td>
                          {entry.password ? (
                            <div className="vault-inline-secret">
                              <span className="vault-cell-text mono-text">
                                {isPassVisible ? entry.password : '••••••••••••'}
                              </span>
                              <button
                                type="button"
                                className="icon-action is-compact"
                                aria-pressed={isPassVisible}
                                aria-label={isPassVisible ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                                title={isPassVisible ? 'Ẩn' : 'Hiện'}
                                onClick={() =>
                                  setRevealedPass((prev) => ({
                                    ...prev,
                                    [entry.id]: !prev[entry.id],
                                  }))
                                }
                              >
                                {isPassVisible ? (
                                  <EyeOff size={14} aria-hidden="true" />
                                ) : (
                                  <Eye size={14} aria-hidden="true" />
                                )}
                              </button>
                              <CopyButton
                                value={entry.password}
                                label={`Copy mật khẩu của ${entry.accountName || entry.appOrUrl}`}
                                compact
                              />
                            </div>
                          ) : (
                            <span className="cell-muted">—</span>
                          )}
                        </td>

                        <td>
                          {entry.secretKey ? (
                            <div className="vault-secret-col">
                              {isTotp && <TotpLiveBadge secretKey={entry.secretKey} />}
                              <div className="vault-inline-secret">
                                <span className="vault-cell-text mono-text">
                                  {isSecretVisible ? entry.secretKey : '••••••••'}
                                </span>
                                <button
                                  type="button"
                                  className="icon-action is-compact"
                                  aria-pressed={isSecretVisible}
                                  aria-label={
                                    isSecretVisible ? 'Ẩn secret key' : 'Hiện secret key'
                                  }
                                  title={isSecretVisible ? 'Ẩn secret key' : 'Hiện secret key'}
                                  onClick={() =>
                                    setRevealedSecret((prev) => ({
                                      ...prev,
                                      [entry.id]: !prev[entry.id],
                                    }))
                                  }
                                >
                                  {isSecretVisible ? (
                                    <EyeOff size={14} aria-hidden="true" />
                                  ) : (
                                    <Eye size={14} aria-hidden="true" />
                                  )}
                                </button>
                                <CopyButton
                                  value={entry.secretKey}
                                  label={`Copy secret key của ${entry.accountName || entry.appOrUrl}`}
                                  compact
                                />
                              </div>
                            </div>
                          ) : (
                            <span className="cell-muted">—</span>
                          )}
                        </td>

                        <td className="is-actions">
                          <div className="row-actions">
                            <button
                              type="button"
                              className="icon-action"
                              aria-label={`Sửa ${entry.accountName || entry.appOrUrl}`}
                              title="Chỉnh sửa"
                              onClick={() => {
                                setEditTarget(entry);
                                setEditorOpen(true);
                              }}
                            >
                              <Pencil size={15} aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              className="icon-action is-danger"
                              aria-label={`Xóa ${entry.accountName || entry.appOrUrl}`}
                              title="Xóa"
                              onClick={() => setDeleteTarget(entry)}
                            >
                              <Trash2 size={15} aria-hidden="true" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      <VaultEntryDialog
        open={editorOpen}
        initial={editTarget}
        onClose={() => {
          setEditorOpen(false);
          setEditTarget(null);
        }}
        onSave={handleSave}
      />

      <DeleteVaultDialog
        entry={deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
      />
    </>
  );
}
