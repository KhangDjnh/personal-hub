import type { FileItem } from '../../shared/types.ts';

export function formatBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes)) return '—';
  if (bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const exp = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / 1024 ** exp;
  return `${value >= 10 || exp === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[exp]}`;
}

export function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export type PreviewKind = 'image' | 'pdf' | 'video' | 'audio' | 'text' | null;

export function isEditableTextFile(item: Pick<FileItem, 'isFolder' | 'mimeType' | 'name'>): boolean {
  if (item.isFolder) return false;
  if (item.mimeType.startsWith('application/vnd.google-apps.')) return false;
  return (
    /\.(txt|md|markdown)$/i.test(item.name) ||
    item.mimeType === 'text/plain' ||
    item.mimeType === 'text/markdown'
  );
}

export function getPreviewKind(mimeType: string, name: string): PreviewKind {
  if (mimeType.startsWith('image/') && mimeType !== 'image/svg+xml') return 'image';
  if (
    mimeType === 'application/pdf' ||
    mimeType === 'application/vnd.google-apps.document' ||
    mimeType === 'application/vnd.google-apps.presentation'
  ) {
    return 'pdf';
  }
  if (mimeType.startsWith('video/')) return 'video';
  if (mimeType.startsWith('audio/')) return 'audio';
  if (
    (mimeType.startsWith('text/') && mimeType !== 'text/html') ||
    mimeType === 'application/json' ||
    /\.(txt|md|json|log|csv|xml|yml|yaml|ts|tsx|js|css)$/i.test(name)
  ) {
    return 'text';
  }
  return null;
}

export type FileCategory =
  | 'all'
  | 'folders'
  | 'images'
  | 'documents'
  | 'archives'
  | 'media'
  | 'other';

export type FileVisualTone =
  | 'folder'
  | 'image'
  | 'pdf'
  | 'sheet'
  | 'doc'
  | 'archive'
  | 'app'
  | 'media'
  | 'other';

export interface FileTypeMeta {
  category: Exclude<FileCategory, 'all'>;
  tone: FileVisualTone;
  badge: string;
}

export function splitFilename(name: string): { stem: string; ext: string } {
  const lastDot = name.lastIndexOf('.');
  if (lastDot <= 0 || lastDot === name.length - 1 || name.length - lastDot > 10) {
    return { stem: name, ext: '' };
  }
  return {
    stem: name.slice(0, lastDot),
    ext: name.slice(lastDot),
  };
}

export function getFileTypeMeta(item: FileItem): FileTypeMeta {
  if (item.isFolder) {
    return { category: 'folders', tone: 'folder', badge: 'Thư mục' };
  }

  const { ext } = splitFilename(item.name);
  const extClean = ext ? ext.slice(1).toUpperCase() : '';
  const lowerExt = ext.toLowerCase();
  const mime = item.mimeType.toLowerCase();

  if (mime.startsWith('image/') || /\.(png|jpe?g|gif|webp|bmp|ico|svg|avif)$/i.test(lowerExt)) {
    return { category: 'images', tone: 'image', badge: extClean || 'IMG' };
  }

  if (mime === 'application/pdf' || lowerExt === '.pdf') {
    return { category: 'documents', tone: 'pdf', badge: 'PDF' };
  }

  if (
    mime.includes('spreadsheet') ||
    mime.includes('excel') ||
    /\.(xlsx?|csv|ods)$/i.test(lowerExt)
  ) {
    return { category: 'documents', tone: 'sheet', badge: extClean || 'SHEET' };
  }

  if (
    mime.startsWith('text/') ||
    mime.includes('word') ||
    mime.includes('document') ||
    mime.includes('presentation') ||
    mime === 'application/json' ||
    /\.(md|txt|docx?|pptx?|rtf|json|yml|yaml|xml|ts|tsx|js|jsx|css|html|sql|log)$/i.test(lowerExt)
  ) {
    return { category: 'documents', tone: 'doc', badge: extClean || 'DOC' };
  }

  if (
    mime.includes('zip') ||
    mime.includes('rar') ||
    mime.includes('7z') ||
    mime.includes('tar') ||
    mime.includes('gzip') ||
    /\.(zip|rar|7z|tar|gz|bz2|xz)$/i.test(lowerExt)
  ) {
    return { category: 'archives', tone: 'archive', badge: extClean || 'ZIP' };
  }

  if (
    mime.includes('msdownload') ||
    mime.includes('x-executable') ||
    /\.(exe|msi|dmg|pkg|apk|deb|rpm|appimage|iso)$/i.test(lowerExt)
  ) {
    return { category: 'archives', tone: 'app', badge: extClean || 'APP' };
  }

  if (
    mime.startsWith('video/') ||
    mime.startsWith('audio/') ||
    /\.(mp4|mov|mkv|webm|avi|mp3|wav|flac|ogg|m4a)$/i.test(lowerExt)
  ) {
    return { category: 'media', tone: 'media', badge: extClean || 'MEDIA' };
  }

  return { category: 'other', tone: 'other', badge: extClean || 'FILE' };
}
