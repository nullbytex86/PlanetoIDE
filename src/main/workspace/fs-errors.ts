/** Turns Node errors into results. Their messages contain absolute paths and are never used. */
import { failure } from '../core/ipc-guard'

export function errorCode(error: unknown): string {
  return typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : ''
}

export function fsFailure(error: unknown): ReturnType<typeof failure> {
  switch (errorCode(error)) {
    case 'ENOENT':
    case 'ENOTDIR':
      return failure('NOT_FOUND', 'The file or folder no longer exists.')
    case 'EEXIST':
    case 'ENOTEMPTY':
      return failure('ALREADY_EXISTS', 'A file or folder with that name already exists.')
    case 'EACCES':
    case 'EPERM':
    case 'EROFS':
      return failure('PERMISSION_DENIED', 'Permission was denied.')
    default:
      return failure('IO_ERROR', 'The file operation failed.')
  }
}
