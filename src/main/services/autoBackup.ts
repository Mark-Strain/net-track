import { mkdirSync, readdirSync, unlinkSync, writeFileSync } from 'fs'
import { mkdir, readdir, unlink, writeFile } from 'fs/promises'
import { join } from 'path'
import { AppStatePayload, ExportResult } from '../../shared/types'
import { serializeStateToJson } from './importExport'

const AUTO_BACKUP_PREFIX = 'net-track-auto-'
let backupSeq = 0

function buildAutoBackupFileName(now: Date): { fileName: string; isoStamp: string } {
  const isoStamp = now.toISOString()
  // Safe filename stamp: YYYY-MM-DDTHH-mm-ss-SSSZ-000
  const fileStamp = isoStamp.replace(/[:.]/g, '-')
  const seq = String(backupSeq++ % 1000).padStart(3, '0')
  return {
    fileName: `${AUTO_BACKUP_PREFIX}${fileStamp}-${seq}.json`,
    isoStamp
  }
}

/**
 * Writes a timestamped JSON backup into targetDir and prunes older `net-track-auto-*.json`
 * files so at most `keepCount` automatic snapshots are retained.
 */
export function performRollingAutoBackup(
  state: AppStatePayload,
  targetDir: string,
  keepCount: number
): ExportResult & { timestamp?: string } {
  if (!targetDir) {
    return { success: false, error: 'No backup directory configured.' }
  }

  try {
    mkdirSync(targetDir, { recursive: true })
    const { fileName, isoStamp } = buildAutoBackupFileName(new Date())
    const filePath = join(targetDir, fileName)

    const json = serializeStateToJson(state)
    writeFileSync(filePath, json, 'utf-8')

    // Prune older auto-backups beyond keepCount (touching ONLY net-track-auto-*.json files)
    const maxToKeep = Math.max(1, Math.min(200, Math.round(keepCount || 12)))
    const entries = readdirSync(targetDir)
      .filter((name) => name.startsWith(AUTO_BACKUP_PREFIX) && name.endsWith('.json'))
      .sort()
      .reverse()

    for (let i = maxToKeep; i < entries.length; i++) {
      try {
        unlinkSync(join(targetDir, entries[i]))
      } catch {
        // Ignore individual file deletion errors
      }
    }

    return {
      success: true,
      filePath,
      timestamp: isoStamp
    }
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : String(err)
    }
  }
}

/**
 * Async variant of performRollingAutoBackup that avoids blocking the Electron main thread.
 */
export async function performRollingAutoBackupAsync(
  state: AppStatePayload,
  targetDir: string,
  keepCount: number
): Promise<ExportResult & { timestamp?: string }> {
  if (!targetDir) {
    return { success: false, error: 'No backup directory configured.' }
  }

  try {
    await mkdir(targetDir, { recursive: true })
    const { fileName, isoStamp } = buildAutoBackupFileName(new Date())
    const filePath = join(targetDir, fileName)

    const json = serializeStateToJson(state)
    await writeFile(filePath, json, 'utf-8')

    const maxToKeep = Math.max(1, Math.min(200, Math.round(keepCount || 12)))
    const entries = (await readdir(targetDir))
      .filter((name) => name.startsWith(AUTO_BACKUP_PREFIX) && name.endsWith('.json'))
      .sort()
      .reverse()

    for (let i = maxToKeep; i < entries.length; i++) {
      try {
        await unlink(join(targetDir, entries[i]))
      } catch {
        // Ignore individual file deletion errors
      }
    }

    return {
      success: true,
      filePath,
      timestamp: isoStamp
    }
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : String(err)
    }
  }
}
