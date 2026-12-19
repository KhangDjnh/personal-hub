import {
  Download,
  Eye,
  File,
  FileArchive,
  FileCode2,
  FileImage,
  FileSpreadsheet,
  FileText,
  Film,
  Folder,
  FolderPlus,
  Package,
  Pencil,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import type { FileItem } from '../../shared/types.ts';
import { getDownloadUrl } from '../api/client.ts';
import {
  formatBytes,
  formatDate,
  getFileTypeMeta,
  getPreviewKind,
  isEditableTextFile,
  splitFilename,
  type FileVisualTone,
} from '../utils/format.ts';

export type ViewMode = 'list' | 'grid';

interface FileTableProps {
  files: FileItem[];
  loading: boolean;
  viewMode: ViewMode;
  isFiltered: boolean;
  onResetFilter: () => void;
  onTriggerUpload: () => void;
  onTriggerCreateFolder: () => void;
  onOpenFolder: (folder: FileItem) => void;
  onPreview: (file: FileItem) => void;
  onRename: (file: FileItem) => void;
  onDelete: (file: FileItem) => void;
}

function renderToneIcon(tone: FileVisualTone, size = 18) {
  switch (tone) {
    case 'folder':
      return <Folder size={size} aria-hidden="true" />;
    case 'image':
      return <FileImage size={size} aria-hidden="true" />;
    case 'pdf':
      return <FileText size={size} aria-hidden="true" />;
    case 'sheet':
      return <FileSpreadsheet size={size} aria-hidden="true" />;
    case 'doc':
      return <FileCode2 size={size} aria-hidden="true" />;
    case 'archive':
      return <FileArchive size={size} aria-hidden="true" />;
    case 'app':
      return <Package size={size} aria-hidden="true" />;
    case 'media':
      return <Film size={size} aria-hidden="true" />;
    default:
      return <File size={size} aria-hidden="true" />;
  }
}

function FilenameDisplay({ name }: { name: string }) {
  const { stem, ext } = splitFilename(name);
  return (
    <span className="filename" title={name}>
      <span>{stem}</span>
      {ext && <span className="filename-ext">{ext}</span>}
    </span>
  );
}

export function FileTable({
  files,
  loading,
  viewMode,
  isFiltered,
  onResetFilter,
  onTriggerUpload,
  onTriggerCreateFolder,
  onOpenFolder,
  onPreview,
  onRename,
  onDelete,
}: FileTableProps) {
  if (loading && files.length === 0) {
    return (
      <div className="skeleton-list" aria-label="Đang tải danh sách file">
        {Array.from({ length: 6 }).map((_, idx) => (
          <div key={idx} className="skeleton-row">
            <div className="skeleton-tile" />
            <div className="skeleton-lines">
              <div className="skeleton-bar" style={{ width: `${55 - (idx % 3) * 12}%` }} />
              <div className="skeleton-bar is-short" />
            </div>
            <div className="skeleton-bar is-meta" />
          </div>
        ))}
      </div>
    );
  }

  if (files.length === 0) {
    return (
      <div className="empty-panel">
        <div className="empty-icon">
          {isFiltered ? <File size={26} aria-hidden="true" /> : <UploadCloud size={26} aria-hidden="true" />}
        </div>
        <h2>{isFiltered ? 'Không tìm thấy mục phù hợp' : 'Thư mục này đang trống'}</h2>
        <p>
          {isFiltered
            ? 'Thử xóa bộ lọc loại tệp hoặc đổi từ khóa tìm kiếm.'
            : 'Kéo thả tệp vào bất kỳ đâu trên màn hình, hoặc bấm nút bên dưới để đẩy lên Google Drive.'}
        </p>
        <div className="empty-actions">
          {isFiltered ? (
            <button type="button" className="btn btn-primary" onClick={onResetFilter}>
              Hiển thị tất cả
            </button>
          ) : (
            <>
              <button type="button" className="btn btn-primary" onClick={onTriggerUpload}>
                <UploadCloud size={16} aria-hidden="true" />
                Tải file lên
              </button>
              <button type="button" className="btn" onClick={onTriggerCreateFolder}>
                <FolderPlus size={16} aria-hidden="true" />
                Tạo thư mục
              </button>
            </>
          )}
        </div>
      </div>
    );
  }

  const folders = files.filter((item) => item.isFolder);
  const regularFiles = files.filter((item) => !item.isFolder);

  return (
    <div className="explorer-sections">
      {folders.length > 0 && (
        <section className="explorer-section" aria-labelledby="folders-heading">
          <div className="section-header">
            <h2 id="folders-heading" className="section-title">
              Thư mục
            </h2>
            <span className="section-count tabular-nums">{folders.length}</span>
          </div>

          <div className="folder-grid">
            {folders.map((folder) => (
              <div key={folder.id} className="folder-card">
                <button
                  type="button"
                  className="folder-card-main"
                  onClick={() => onOpenFolder(folder)}
                >
                  <span className="file-icon-tile tone-folder">
                    <Folder size={18} aria-hidden="true" />
                  </span>
                  <span className="folder-card-info">
                    <span className="folder-card-name" title={folder.name}>
                      {folder.name}
                    </span>
                    <span className="folder-card-meta tabular-nums">
                      {formatDate(folder.modifiedTime)}
                    </span>
                  </span>
                </button>
                <div className="folder-card-actions">
                  <button
                    type="button"
                    className="icon-action"
                    aria-label={`Đổi tên ${folder.name}`}
                    title="Đổi tên"
                    onClick={() => onRename(folder)}
                  >
                    <Pencil size={15} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className="icon-action is-danger"
                    aria-label={`Xóa ${folder.name}`}
                    title="Chuyển vào thùng rác"
                    onClick={() => onDelete(folder)}
                  >
                    <Trash2 size={15} aria-hidden="true" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {regularFiles.length > 0 && (
        <section className="explorer-section" aria-labelledby="files-heading">
          <div className="section-header">
            <h2 id="files-heading" className="section-title">
              Tệp tin
            </h2>
            <span className="section-count tabular-nums">{regularFiles.length}</span>
          </div>

          {viewMode === 'list' ? (
            <div className="table-card">
              <div
                tabIndex={0}
                role="region"
                aria-labelledby="files-table-caption"
                className="table-wrapper"
              >
                <table className="files-table">
                  <caption id="files-table-caption" className="visually-hidden">
                    Danh sách tệp tin trong thư mục hiện tại
                  </caption>
                  <colgroup>
                    <col className="col-name" />
                    <col className="col-size" />
                    <col className="col-date" />
                    <col className="col-actions" />
                  </colgroup>
                  <thead>
                    <tr>
                      <th scope="col">Tên tệp</th>
                      <th scope="col" className="is-num">
                        Dung lượng
                      </th>
                      <th scope="col" className="is-num">
                        Cập nhật
                      </th>
                      <th scope="col" className="is-actions">
                        Thao tác
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {regularFiles.map((item) => {
                      const meta = getFileTypeMeta(item);
                      const editableText = isEditableTextFile(item);
                      const previewKind = getPreviewKind(item.mimeType, item.name);
                      const previewable = editableText || previewKind !== null;

                      return (
                        <tr key={item.id}>
                          <th scope="row">
                            <div className="file-row-primary">
                              <span className={`file-icon-tile tone-${meta.tone}`}>
                                {renderToneIcon(meta.tone, 18)}
                              </span>
                              <div className="file-row-text">
                                {previewable ? (
                                  <button
                                    type="button"
                                    className="file-name-trigger"
                                    onClick={() => onPreview(item)}
                                  >
                                    <FilenameDisplay name={item.name} />
                                  </button>
                                ) : (
                                  <div className="file-name-static">
                                    <FilenameDisplay name={item.name} />
                                  </div>
                                )}
                                <div className="file-row-sub">
                                  <span className={`ext-pill tone-${meta.tone}`}>{meta.badge}</span>
                                  {editableText && (
                                    <span className="editable-hint">Xem & sửa trực tuyến</span>
                                  )}
                                </div>
                              </div>
                            </div>
                          </th>
                          <td className="is-num tabular-nums">{formatBytes(item.size)}</td>
                          <td className="is-num tabular-nums cell-muted">
                            {formatDate(item.modifiedTime)}
                          </td>
                          <td className="is-actions">
                            <div className="row-actions is-aligned">
                              <a
                                className="icon-action is-primary"
                                href={getDownloadUrl(item.id, false)}
                                download={item.name}
                                aria-label={`Tải về ${item.name}`}
                                title="Tải về"
                              >
                                <Download size={15} aria-hidden="true" />
                              </a>
                              {previewable ? (
                                <button
                                  type="button"
                                  className="icon-action"
                                  aria-label={
                                    editableText
                                      ? `Xem & chỉnh sửa ${item.name}`
                                      : `Xem trước ${item.name}`
                                  }
                                  title={editableText ? 'Xem & chỉnh sửa' : 'Xem trước'}
                                  onClick={() => onPreview(item)}
                                >
                                  <Eye size={15} aria-hidden="true" />
                                </button>
                              ) : (
                                <span className="icon-slot-spacer" aria-hidden="true" />
                              )}
                              <button
                                type="button"
                                className="icon-action"
                                aria-label={`Đổi tên ${item.name}`}
                                title="Đổi tên"
                                onClick={() => onRename(item)}
                              >
                                <Pencil size={15} aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                className="icon-action is-danger"
                                aria-label={`Xóa ${item.name}`}
                                title="Chuyển vào thùng rác"
                                onClick={() => onDelete(item)}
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
          ) : (
            <div className="file-grid">
              {regularFiles.map((item) => {
                const meta = getFileTypeMeta(item);
                const previewKind = getPreviewKind(item.mimeType, item.name);
                const previewable = previewKind !== null;
                const isImageThumb = previewKind === 'image';

                return (
                  <article key={item.id} className="file-card">
                    <button
                      type="button"
                      className={`file-card-preview tone-${meta.tone}`}
                      onClick={() => {
                        if (previewable) {
                          onPreview(item);
                        } else {
                          window.location.href = getDownloadUrl(item.id, false);
                        }
                      }}
                      aria-label={
                        previewable ? `Xem trước ${item.name}` : `Tải về ${item.name}`
                      }
                    >
                      {isImageThumb ? (
                        <img
                          src={getDownloadUrl(item.id, true)}
                          alt={item.name}
                          loading="lazy"
                        />
                      ) : (
                        <div className="file-card-icon-hero">
                          {renderToneIcon(meta.tone, 28)}
                          <span className={`ext-pill tone-${meta.tone}`}>{meta.badge}</span>
                        </div>
                      )}
                    </button>

                    <div className="file-card-body">
                      <div className="file-card-title">
                        <FilenameDisplay name={item.name} />
                      </div>
                      <div className="file-card-meta tabular-nums">
                        <span>{formatBytes(item.size)}</span>
                        <span>{formatDate(item.modifiedTime)}</span>
                      </div>
                    </div>

                    <div className="file-card-footer">
                      <a
                        className="btn-download-sm"
                        href={getDownloadUrl(item.id, false)}
                        download={item.name}
                      >
                        <Download size={14} aria-hidden="true" />
                        Tải về
                      </a>
                      <div className="row-actions">
                        {previewable && (
                          <button
                            type="button"
                            className="icon-action"
                            aria-label={`Xem trước ${item.name}`}
                            title="Xem trước"
                            onClick={() => onPreview(item)}
                          >
                            <Eye size={15} aria-hidden="true" />
                          </button>
                        )}
                        <button
                          type="button"
                          className="icon-action"
                          aria-label={`Đổi tên ${item.name}`}
                          title="Đổi tên"
                          onClick={() => onRename(item)}
                        >
                          <Pencil size={15} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          className="icon-action is-danger"
                          aria-label={`Xóa ${item.name}`}
                          title="Chuyển vào thùng rác"
                          onClick={() => onDelete(item)}
                        >
                          <Trash2 size={15} aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
