import { useCallback, useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  ChevronRight,
  FileArchive,
  FilePlus2,
  FileText,
  Film,
  Folder,
  FolderOpen,
  FolderPlus,
  HardDrive,
  Image,
  KeyRound,
  Layers,
  LayoutGrid,
  LayoutList,
  LogOut,
  Plus,
  RefreshCw,
  Search,
  UploadCloud,
  X,
} from 'lucide-react';
import type {
  AuthUser,
  BreadcrumbItem,
  FileItem,
  QuotaInfo,
  SortDirection,
  SortField,
} from '../../shared/types.ts';
import {
  ApiError,
  createFolder,
  createTextFile,
  deleteFile,
  getQuota,
  listFiles,
  logout,
  renameFile,
  uploadFileDirectToDrive,
} from '../api/client.ts';
import { getFileTypeMeta, isEditableTextFile, type FileCategory } from '../utils/format.ts';
import {
  CreateTextFileDialog,
  DeleteConfirmDialog,
  FolderDialog,
  PreviewDialog,
  RenameDialog,
} from './Dialogs.tsx';
import { FileTable, type ViewMode } from './FileTable.tsx';
import { PasswordVault } from './PasswordVault.tsx';
import { QuotaBar } from './QuotaBar.tsx';
import { TextEditorDialog } from './TextEditorDialog.tsx';
import { ThemeToggle } from './ThemeToggle.tsx';
import { UploadQueue, type UploadTask } from './UploadDropzone.tsx';

interface HubDashboardProps {
  user: AuthUser;
  onUnauthorized: () => void;
}

type ActiveSection = 'files' | 'vault';

const VIEW_MODE_KEY = 'hub-view-mode';

function readStoredViewMode(): ViewMode {
  try {
    return localStorage.getItem(VIEW_MODE_KEY) === 'grid' ? 'grid' : 'list';
  } catch {
    return 'list';
  }
}

const FILTER_ITEMS: Array<{
  id: FileCategory;
  label: string;
  icon: typeof Layers;
}> = [
  { id: 'all', label: 'Tất cả', icon: Layers },
  { id: 'folders', label: 'Thư mục', icon: Folder },
  { id: 'images', label: 'Hình ảnh', icon: Image },
  { id: 'documents', label: 'Tài liệu & Code', icon: FileText },
  { id: 'archives', label: 'Nén & Cài đặt', icon: FileArchive },
  { id: 'media', label: 'Video & Nhạc', icon: Film },
];

export function HubDashboard({ user, onUnauthorized }: HubDashboardProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const fileInputId = useId();
  const dragCounterRef = useRef(0);

  const [section, setSection] = useState<ActiveSection>('files');
  const [vaultAddTrigger, setVaultAddTrigger] = useState(0);

  const [folderId, setFolderId] = useState<string | undefined>(undefined);
  const [breadcrumbs, setBreadcrumbs] = useState<BreadcrumbItem[]>([]);
  const [files, setFiles] = useState<FileItem[]>([]);
  const [nextPageToken, setNextPageToken] = useState<string | null>(null);
  const [quota, setQuota] = useState<QuotaInfo | null>(null);

  const [searchInput, setSearchInput] = useState('');
  const [activeQuery, setActiveQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState<FileCategory>('all');
  const [sort, setSort] = useState<SortField>('modifiedTime');
  const [order, setOrder] = useState<SortDirection>('desc');
  const [viewMode, setViewMode] = useState<ViewMode>(() => readStoredViewMode());
  const [isWindowDragging, setIsWindowDragging] = useState(false);

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState('');

  const [uploadTasks, setUploadTasks] = useState<UploadTask[]>([]);
  const [folderModalOpen, setFolderModalOpen] = useState(false);
  const [createTextModalOpen, setCreateTextModalOpen] = useState(false);
  const [renameTarget, setRenameTarget] = useState<FileItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<FileItem | null>(null);
  const [previewTarget, setPreviewTarget] = useState<FileItem | null>(null);
  const [editorTarget, setEditorTarget] = useState<{
    file: FileItem;
    initialMode?: 'preview' | 'split' | 'edit';
  } | null>(null);

  const handleApiError = useCallback(
    (err: unknown, fallback: string) => {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setErrorMsg(err instanceof Error ? err.message : fallback);
    },
    [onUnauthorized]
  );

  const loadDirectory = useCallback(
    async (opts?: { appendPageToken?: string }) => {
      setLoading(true);
      setErrorMsg(null);
      try {
        const res = await listFiles({
          folderId,
          query: activeQuery || undefined,
          sort,
          order,
          pageToken: opts?.appendPageToken,
        });
        setBreadcrumbs(res.breadcrumbs);
        setNextPageToken(res.nextPageToken);
        setFiles((prev) => (opts?.appendPageToken ? [...prev, ...res.files] : res.files));
      } catch (err) {
        handleApiError(err, 'Không thể tải danh sách file.');
      } finally {
        setLoading(false);
      }
    },
    [activeQuery, folderId, handleApiError, order, sort]
  );

  const refreshQuota = useCallback(async () => {
    try {
      setQuota(await getQuota());
    } catch {
      // Non-critical indicator; avoid blocking dashboard if quota fails.
    }
  }, []);

  useEffect(() => {
    loadDirectory();
  }, [loadDirectory]);

  useEffect(() => {
    refreshQuota();
  }, [refreshQuota]);

  const handleViewModeChange = (mode: ViewMode) => {
    setViewMode(mode);
    try {
      localStorage.setItem(VIEW_MODE_KEY, mode);
    } catch {
      // Ignore storage errors.
    }
  };

  const handleSelectFiles = useCallback(
    (fileList: FileList | File[]) => {
      const incoming = Array.from(fileList);
      for (const file of incoming) {
        const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        const controller = new AbortController();

        const newTask: UploadTask = {
          id,
          fileName: file.name,
          size: file.size,
          percent: 0,
          status: 'preparing',
          controller,
        };
        setUploadTasks((prev) => [newTask, ...prev]);

        uploadFileDirectToDrive({
          file,
          parentId: folderId,
          signal: controller.signal,
          onPhaseChange: (phase) => {
            setUploadTasks((prev) =>
              prev.map((t) => (t.id === id ? { ...t, status: phase } : t))
            );
          },
          onProgress: (uploaded, total) => {
            const percent = Math.min(100, Math.round((uploaded / total) * 100));
            setUploadTasks((prev) =>
              prev.map((t) => (t.id === id ? { ...t, percent } : t))
            );
          },
        })
          .then(() => {
            setUploadTasks((prev) =>
              prev.map((t) => (t.id === id ? { ...t, status: 'done', percent: 100 } : t))
            );
            setStatusMsg(`Đã tải lên thành công ${file.name}`);
            loadDirectory();
            refreshQuota();
          })
          .catch((err) => {
            const aborted = err instanceof DOMException && err.name === 'AbortError';
            if (err instanceof ApiError && err.status === 401) {
              onUnauthorized();
              return;
            }
            setUploadTasks((prev) =>
              prev.map((t) =>
                t.id === id
                  ? {
                      ...t,
                      status: aborted ? 'aborted' : 'error',
                      errorMessage: aborted
                        ? undefined
                        : err instanceof Error
                          ? err.message
                          : 'Lỗi tải lên',
                    }
                  : t
              )
            );
          });
      }
    },
    [folderId, loadDirectory, onUnauthorized, refreshQuota]
  );

  useEffect(() => {
    if (section !== 'files') return;

    const hasFiles = (e: DragEvent) =>
      Array.from(e.dataTransfer?.types ?? []).includes('Files');

    const onDragEnter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      dragCounterRef.current += 1;
      setIsWindowDragging(true);
    };

    const onDragOver = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
    };

    const onDragLeave = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      dragCounterRef.current = Math.max(0, dragCounterRef.current - 1);
      if (dragCounterRef.current === 0) {
        setIsWindowDragging(false);
      }
    };

    const onDrop = (e: DragEvent) => {
      e.preventDefault();
      dragCounterRef.current = 0;
      setIsWindowDragging(false);
      if (e.dataTransfer?.files?.length) {
        handleSelectFiles(e.dataTransfer.files);
      }
    };

    window.addEventListener('dragenter', onDragEnter);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);

    return () => {
      window.removeEventListener('dragenter', onDragEnter);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, [handleSelectFiles, section]);

  const categoryCounts = useMemo(() => {
    const counts: Record<FileCategory, number> = {
      all: files.length,
      folders: 0,
      images: 0,
      documents: 0,
      archives: 0,
      media: 0,
      other: 0,
    };
    for (const item of files) {
      const cat = getFileTypeMeta(item).category;
      counts[cat] += 1;
    }
    return counts;
  }, [files]);

  const visibleFiles = useMemo(() => {
    if (activeCategory === 'all') return files;
    return files.filter((item) => getFileTypeMeta(item).category === activeCategory);
  }, [activeCategory, files]);

  const currentFolderName = breadcrumbs[breadcrumbs.length - 1]?.name ?? 'Thư mục gốc';
  const summaryText = useMemo(() => {
    const fCount = visibleFiles.filter((f) => f.isFolder).length;
    const tCount = visibleFiles.length - fCount;
    const parts: string[] = [];
    if (fCount > 0) parts.push(`${fCount} thư mục`);
    if (tCount > 0) parts.push(`${tCount} tệp tin`);
    if (parts.length === 0) return 'Trống';
    return parts.join(', ');
  }, [visibleFiles]);

  const handleOpenPreviewOrEditor = (file: FileItem) => {
    if (isEditableTextFile(file)) {
      const isMd = /\.(md|markdown)$/i.test(file.name);
      setEditorTarget({ file, initialMode: isMd ? 'preview' : 'edit' });
    } else {
      setPreviewTarget(file);
    }
  };

  const handleCancelUpload = (taskId: string) => {
    const target = uploadTasks.find((t) => t.id === taskId);
    target?.controller.abort();
  };

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    setActiveQuery(searchInput.trim());
  };

  const handleNavigateFolder = (nextFolderId: string | undefined) => {
    setFolderId(nextFolderId);
    setActiveCategory('all');
  };

  const handleLogout = async () => {
    await logout().catch(() => {});
    onUnauthorized();
  };

  const triggerFilePicker = () => fileInputRef.current?.click();

  return (
    <div className="app-shell">
      <label htmlFor={fileInputId} className="visually-hidden">
        Chọn file để tải lên
      </label>
      <input
        ref={fileInputRef}
        id={fileInputId}
        type="file"
        multiple
        className="visually-hidden"
        onChange={(e) => {
          if (e.target.files?.length) {
            handleSelectFiles(e.target.files);
            e.target.value = '';
          }
        }}
      />

      <aside className="sidebar" aria-label="Điều hướng và bộ lọc">
        <div className="sidebar-brand">
          <div className="brand-mark" aria-hidden="true">
            <HardDrive size={18} />
          </div>
          <div className="brand-text">
            <h1>Hub Cá Nhân</h1>
            <small>{user.username}</small>
          </div>
          <div className="sidebar-mobile-actions">
            <ThemeToggle />
            <button
              type="button"
              className="btn btn-icon"
              aria-label="Đăng xuất"
              title="Đăng xuất"
              onClick={handleLogout}
            >
              <LogOut size={16} aria-hidden="true" />
            </button>
          </div>
        </div>

        <nav className="workspace-nav" aria-label="Không gian làm việc">
          <button
            type="button"
            className={`workspace-nav-btn${section === 'files' ? ' is-active' : ''}`}
            aria-current={section === 'files' ? 'page' : undefined}
            onClick={() => setSection('files')}
          >
            <FolderOpen size={15} aria-hidden="true" />
            <span>Tệp tin</span>
          </button>
          <button
            type="button"
            className={`workspace-nav-btn${section === 'vault' ? ' is-active' : ''}`}
            aria-current={section === 'vault' ? 'page' : undefined}
            onClick={() => setSection('vault')}
          >
            <KeyRound size={15} aria-hidden="true" />
            <span>Mật khẩu</span>
          </button>
        </nav>

        {section === 'files' ? (
          <>
            <div className="sidebar-primary-actions">
              <button type="button" className="btn btn-primary btn-block" onClick={triggerFilePicker}>
                <UploadCloud size={17} aria-hidden="true" />
                Tải file lên
              </button>
              <div className="sidebar-secondary-pair">
                <button
                  type="button"
                  className="btn btn-block"
                  onClick={() => setCreateTextModalOpen(true)}
                >
                  <FilePlus2 size={15} aria-hidden="true" />
                  Tệp mới
                </button>
                <button
                  type="button"
                  className="btn btn-block"
                  onClick={() => setFolderModalOpen(true)}
                >
                  <FolderPlus size={15} aria-hidden="true" />
                  Thư mục
                </button>
              </div>
            </div>

            <nav className="sidebar-nav" aria-label="Lọc theo loại tệp">
              <span className="sidebar-section-label">Phân loại</span>
              <ul className="filter-list">
                {FILTER_ITEMS.map(({ id, label, icon: Icon }) => {
                  const count = categoryCounts[id];
                  const active = activeCategory === id;
                  return (
                    <li key={id}>
                      <button
                        type="button"
                        className={`filter-item${active ? ' is-active' : ''}`}
                        aria-pressed={active}
                        onClick={() => setActiveCategory(id)}
                      >
                        <span className="filter-item-left">
                          <Icon size={16} aria-hidden="true" />
                          <span>{label}</span>
                        </span>
                        <span className="filter-count tabular-nums">{count}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </nav>
          </>
        ) : (
          <div className="sidebar-primary-actions">
            <button
              type="button"
              className="btn btn-primary btn-block"
              onClick={() => setVaultAddTrigger((n) => n + 1)}
            >
              <Plus size={17} aria-hidden="true" />
              Thêm mật khẩu mới
            </button>
            <p className="vault-sidebar-note">
              Dữ liệu được mã hóa AES-256-GCM phía server và lưu an toàn dưới dạng tệp ẩn trên Google Drive của bạn.
            </p>
          </div>
        )}

        <div className="sidebar-footer">
          <QuotaBar quota={quota} />
          <div className="sidebar-account-row">
            <ThemeToggle />
            <button type="button" className="btn btn-logout" onClick={handleLogout}>
              <LogOut size={15} aria-hidden="true" />
              Đăng xuất
            </button>
          </div>
        </div>
      </aside>

      <main className="workspace">
        {section === 'vault' ? (
          <PasswordVault
            onUnauthorized={onUnauthorized}
            externalAddTrigger={vaultAddTrigger}
          />
        ) : (
          <>
            <header className="workspace-topbar">
              <div className="workspace-heading">
                <nav aria-label="Đường dẫn thư mục" className="breadcrumbs">
                  {breadcrumbs.length === 0 ? (
                    <span className="crumb-current" aria-current="page">
                      Thư mục gốc
                    </span>
                  ) : (
                    breadcrumbs.map((crumb, idx) => {
                      const isLast = idx === breadcrumbs.length - 1;
                      return (
                        <span key={crumb.id} className="crumb-segment">
                          {idx > 0 && (
                            <ChevronRight size={15} aria-hidden="true" className="crumb-sep" />
                          )}
                          {isLast ? (
                            <span className="crumb-current" aria-current="page">
                              {crumb.name}
                            </span>
                          ) : (
                            <button
                              type="button"
                              className="crumb-btn"
                              onClick={() =>
                                handleNavigateFolder(idx === 0 ? undefined : crumb.id)
                              }
                            >
                              {crumb.name}
                            </button>
                          )}
                        </span>
                      );
                    })
                  )}
                </nav>
                <span className="workspace-summary tabular-nums">
                  {loading && files.length === 0 ? 'Đang tải...' : summaryText}
                  {activeQuery ? ` cho "${activeQuery}"` : ''}
                </span>
              </div>

              <div className="toolbar-controls">
                <search>
                  <form className="search-box" onSubmit={handleSearchSubmit}>
                    <Search size={15} aria-hidden="true" className="search-box-icon" />
                    <label htmlFor="hub-search-input" className="visually-hidden">
                      Tìm kiếm file theo tên
                    </label>
                    <input
                      id="hub-search-input"
                      type="search"
                      className="search-box-input"
                      placeholder="Tìm tên tệp..."
                      value={searchInput}
                      autoCorrect="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      enterKeyHint="search"
                      onChange={(e) => {
                        setSearchInput(e.target.value);
                        if (!e.target.value && activeQuery) {
                          setActiveQuery('');
                        }
                      }}
                    />
                    {searchInput && (
                      <button
                        type="button"
                        className="search-clear"
                        aria-label="Xóa từ khóa tìm kiếm"
                        onClick={() => {
                          setSearchInput('');
                          setActiveQuery('');
                        }}
                      >
                        <X size={14} aria-hidden="true" />
                      </button>
                    )}
                  </form>
                </search>

                <label htmlFor="hub-sort-select" className="visually-hidden">
                  Sắp xếp theo
                </label>
                <select
                  id="hub-sort-select"
                  className="sort-select"
                  value={`${sort}:${order}`}
                  onChange={(e) => {
                    const [nextSort, nextOrder] = e.target.value.split(':') as [
                      SortField,
                      SortDirection,
                    ];
                    setSort(nextSort);
                    setOrder(nextOrder);
                  }}
                >
                  <option value="modifiedTime:desc">Mới cập nhật</option>
                  <option value="modifiedTime:asc">Cũ nhất</option>
                  <option value="name:asc">Tên A → Z</option>
                  <option value="name:desc">Tên Z → A</option>
                  <option value="size:desc">Dung lượng giảm dần</option>
                </select>

                <div className="segmented-control" role="group" aria-label="Chế độ hiển thị">
                  <button
                    type="button"
                    className={`seg-btn${viewMode === 'list' ? ' is-active' : ''}`}
                    aria-pressed={viewMode === 'list'}
                    aria-label="Hiển thị dạng danh sách"
                    title="Danh sách"
                    onClick={() => handleViewModeChange('list')}
                  >
                    <LayoutList size={16} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className={`seg-btn${viewMode === 'grid' ? ' is-active' : ''}`}
                    aria-pressed={viewMode === 'grid'}
                    aria-label="Hiển thị dạng lưới"
                    title="Lưới"
                    onClick={() => handleViewModeChange('grid')}
                  >
                    <LayoutGrid size={16} aria-hidden="true" />
                  </button>
                </div>

                <button
                  type="button"
                  className="btn btn-icon"
                  aria-label="Làm mới danh sách"
                  title="Làm mới"
                  onClick={() => loadDirectory()}
                  disabled={loading}
                >
                  <RefreshCw
                    size={16}
                    aria-hidden="true"
                    className={loading ? 'spin' : undefined}
                  />
                </button>
              </div>
            </header>

            <div className="workspace-body">
              <div role="status" aria-live="polite" className="visually-hidden">
                {statusMsg}
              </div>

              {errorMsg && (
                <div role="alert" className="alert-error">
                  {errorMsg}
                </div>
              )}

              <UploadQueue
                tasks={uploadTasks}
                onCancelTask={handleCancelUpload}
                onClearFinished={() =>
                  setUploadTasks((prev) =>
                    prev.filter((t) => t.status === 'preparing' || t.status === 'uploading')
                  )
                }
              />

              <FileTable
                files={visibleFiles}
                loading={loading}
                viewMode={viewMode}
                isFiltered={activeCategory !== 'all' || Boolean(activeQuery)}
                onResetFilter={() => {
                  setActiveCategory('all');
                  setSearchInput('');
                  setActiveQuery('');
                }}
                onTriggerUpload={triggerFilePicker}
                onTriggerCreateFolder={() => setFolderModalOpen(true)}
                onOpenFolder={(folder) => handleNavigateFolder(folder.id)}
                onPreview={handleOpenPreviewOrEditor}
                onRename={(file) => setRenameTarget(file)}
                onDelete={(file) => setDeleteTarget(file)}
              />

              {nextPageToken && (
                <div className="load-more-wrap">
                  <button
                    type="button"
                    className="btn"
                    disabled={loading}
                    onClick={() => loadDirectory({ appendPageToken: nextPageToken })}
                  >
                    {loading ? 'Đang tải...' : 'Tải thêm tệp'}
                  </button>
                </div>
              )}

              <p className="drop-hint">
                Mẹo: Kéo thả tệp trực tiếp vào cửa sổ trình duyệt để đẩy thẳng lên{' '}
                <strong>{currentFolderName}</strong>. Bấm vào tệp <strong>.md</strong> hoặc{' '}
                <strong>.txt</strong> để xem trước và chỉnh sửa trực tuyến.
              </p>
            </div>
          </>
        )}
      </main>

      {isWindowDragging && section === 'files' && (
        <div className="drag-overlay" aria-live="polite">
          <div className="drag-overlay-box">
            <UploadCloud size={36} aria-hidden="true" />
            <p>Thả tệp để tải lên "{currentFolderName}"</p>
            <small>Đẩy trực tiếp lên Google Drive theo từng phần 16 MB</small>
          </div>
        </div>
      )}

      <FolderDialog
        open={folderModalOpen}
        onClose={() => setFolderModalOpen(false)}
        onSubmit={async (name) => {
          await createFolder(name, folderId);
          setStatusMsg(`Đã tạo thư mục ${name}`);
          await loadDirectory();
        }}
      />

      <CreateTextFileDialog
        open={createTextModalOpen}
        onClose={() => setCreateTextModalOpen(false)}
        onCreate={async (fileName) => {
          const isMd = /\.md$/i.test(fileName);
          const initialContent = isMd ? `# ${fileName.replace(/\.md$/i, '')}\n\n` : '';
          const created = await createTextFile(fileName, initialContent, folderId);
          setStatusMsg(`Đã tạo tệp ${created.name}`);
          await loadDirectory();
          setEditorTarget({ file: created, initialMode: isMd ? 'split' : 'edit' });
        }}
      />

      <RenameDialog
        item={renameTarget}
        onClose={() => setRenameTarget(null)}
        onSubmit={async (id, newName) => {
          await renameFile(id, newName);
          setStatusMsg(`Đã đổi tên thành ${newName}`);
          await loadDirectory();
        }}
      />

      <DeleteConfirmDialog
        item={deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={async (id) => {
          await deleteFile(id);
          setStatusMsg('Đã chuyển vào thùng rác');
          await loadDirectory();
          await refreshQuota();
        }}
      />

      <PreviewDialog item={previewTarget} onClose={() => setPreviewTarget(null)} />

      <TextEditorDialog
        file={editorTarget?.file ?? null}
        initialMode={editorTarget?.initialMode}
        onClose={() => setEditorTarget(null)}
        onSaved={(updated) => {
          setFiles((prev) => prev.map((f) => (f.id === updated.id ? updated : f)));
          setStatusMsg(`Đã lưu ${updated.name}`);
          refreshQuota();
        }}
      />
    </div>
  );
}
