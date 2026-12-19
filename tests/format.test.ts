import { describe, expect, it } from 'vitest';
import { getFileTypeMeta, splitFilename } from '../src/client/utils/format.ts';
import type { FileItem } from '../src/shared/types.ts';

function makeItem(overrides: Partial<FileItem>): FileItem {
  return {
    id: 'id-1',
    name: 'sample.txt',
    mimeType: 'text/plain',
    isFolder: false,
    size: 1024,
    modifiedTime: '2026-12-19T08:00:00.000Z',
    ...overrides,
  };
}

describe('format helpers', () => {
  it('splits filename stem and extension cleanly while preserving dotfiles', () => {
    expect(splitFilename('profile-screening-approval-api-docs.md')).toEqual({
      stem: 'profile-screening-approval-api-docs',
      ext: '.md',
    });
    expect(splitFilename('scrcpy-win64-v3.3.4.zip')).toEqual({
      stem: 'scrcpy-win64-v3.3.4',
      ext: '.zip',
    });
    expect(splitFilename('.env')).toEqual({ stem: '.env', ext: '' });
    expect(splitFilename('README')).toEqual({ stem: 'README', ext: '' });
  });

  it('classifies folders and common file types into visual tones and categories', () => {
    expect(
      getFileTypeMeta(
        makeItem({ name: 'Tài khoản VIP', isFolder: true, mimeType: 'application/vnd.google-apps.folder' })
      )
    ).toEqual({ category: 'folders', tone: 'folder', badge: 'Thư mục' });

    expect(
      getFileTypeMeta(
        makeItem({ name: 'Lũng Cú.png', mimeType: 'image/png' })
      )
    ).toEqual({ category: 'images', tone: 'image', badge: 'PNG' });

    expect(
      getFileTypeMeta(
        makeItem({
          name: 'MSALE_MSOP.xlsx',
          mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        })
      )
    ).toEqual({ category: 'documents', tone: 'sheet', badge: 'XLSX' });

    expect(
      getFileTypeMeta(
        makeItem({ name: 'workflow.zip', mimeType: 'application/zip' })
      )
    ).toEqual({ category: 'archives', tone: 'archive', badge: 'ZIP' });

    expect(
      getFileTypeMeta(
        makeItem({ name: 'glab_installer.exe', mimeType: 'application/octet-stream' })
      )
    ).toEqual({ category: 'archives', tone: 'app', badge: 'EXE' });
  });
});
