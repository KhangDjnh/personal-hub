export interface AuthUser {
  username: string;
}

export interface FileItem {
  id: string;
  name: string;
  mimeType: string;
  isFolder: boolean;
  size: number | null;
  modifiedTime: string;
  parents?: string[];
}

export interface BreadcrumbItem {
  id: string;
  name: string;
}

export interface FileListResponse {
  folderId: string;
  breadcrumbs: BreadcrumbItem[];
  files: FileItem[];
  nextPageToken: string | null;
}

export interface QuotaInfo {
  limit: number | null;
  usage: number;
  usageInDrive: number;
}

export interface UploadSessionResponse {
  uploadUrl: string;
  fileName: string;
}

export interface TextFileContentResponse {
  file: FileItem;
  content: string;
}

export interface VaultEntry {
  id: string;
  appOrUrl: string;
  accountName: string;
  username: string;
  password: string;
  secretKey: string;
  createdAt: string;
  updatedAt: string;
}

export interface VaultEntryInput {
  appOrUrl: string;
  accountName: string;
  username: string;
  password: string;
  secretKey: string;
}

export interface VaultResponse {
  entries: VaultEntry[];
  updatedAt: string | null;
}

export interface ApiErrorResponse {
  error: string;
  retryAfterSeconds?: number;
}

export type SortField = 'name' | 'modifiedTime' | 'size';
export type SortDirection = 'asc' | 'desc';
