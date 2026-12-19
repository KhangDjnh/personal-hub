import { CheckCircle2, AlertCircle, UploadCloud, X } from 'lucide-react';
import { formatBytes } from '../utils/format.ts';

export interface UploadTask {
  id: string;
  fileName: string;
  size: number;
  percent: number;
  status: 'preparing' | 'uploading' | 'done' | 'error' | 'aborted';
  errorMessage?: string;
  controller: AbortController;
}

interface UploadQueueProps {
  tasks: UploadTask[];
  onCancelTask: (taskId: string) => void;
  onClearFinished: () => void;
}

export function UploadQueue({ tasks, onCancelTask, onClearFinished }: UploadQueueProps) {
  if (tasks.length === 0) return null;

  const activeCount = tasks.filter(
    (t) => t.status === 'preparing' || t.status === 'uploading'
  ).length;
  const hasFinished = tasks.some(
    (t) => t.status === 'done' || t.status === 'error' || t.status === 'aborted'
  );

  return (
    <section className="upload-queue" aria-label="Tiến trình tải lên">
      <div className="upload-queue-header">
        <span className="upload-queue-title">
          <UploadCloud size={16} aria-hidden="true" />
          {activeCount > 0
            ? `Đang tải lên ${activeCount} tệp`
            : `Hàng đợi tải lên (${tasks.length})`}
        </span>
        {hasFinished && (
          <button type="button" className="btn-ghost btn-sm" onClick={onClearFinished}>
            Dọn danh sách xong
          </button>
        )}
      </div>

      <div className="upload-list">
        {tasks.map((task) => {
          const labelId = `upload-label-${task.id}`;
          const isIndeterminate = task.status === 'preparing';
          const isActive = task.status === 'preparing' || task.status === 'uploading';

          return (
            <div key={task.id} className="upload-item">
              <div className="upload-item-content">
                <div className="upload-item-meta">
                  <span id={labelId} className="upload-item-name" title={task.fileName}>
                    {task.fileName}
                    <span className="upload-item-size tabular-nums">
                      {' '}
                      ({formatBytes(task.size)})
                    </span>
                  </span>
                  <span
                    className={`upload-item-status tabular-nums${
                      task.status === 'error'
                        ? ' is-error'
                        : task.status === 'done'
                          ? ' is-done'
                          : ''
                    }`}
                  >
                    {task.status === 'preparing' && 'Đang khởi tạo...'}
                    {task.status === 'uploading' && `${task.percent}%`}
                    {task.status === 'done' && (
                      <>
                        <CheckCircle2 size={14} aria-hidden="true" /> Hoàn tất
                      </>
                    )}
                    {task.status === 'aborted' && 'Đã hủy'}
                    {task.status === 'error' && (
                      <>
                        <AlertCircle size={14} aria-hidden="true" />{' '}
                        {task.errorMessage || 'Lỗi tải lên'}
                      </>
                    )}
                  </span>
                </div>
                <progress
                  max={100}
                  value={isIndeterminate ? undefined : task.percent}
                  aria-labelledby={labelId}
                />
              </div>

              {isActive && (
                <button
                  type="button"
                  className="icon-action"
                  aria-label={`Hủy tải lên ${task.fileName}`}
                  title="Hủy tải lên"
                  onClick={() => onCancelTask(task.id)}
                >
                  <X size={15} aria-hidden="true" />
                </button>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
