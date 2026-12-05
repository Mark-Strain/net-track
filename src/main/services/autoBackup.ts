import { mkdirSync, readdirSync, unlinkSync, writeFileSync } from 'fs'
import { join } from 'path'
import { AppStatePayload, ExportResult } from '../../shared/types'
import { serializeStateToJson } from './importExport'

const AUTO_BACKUP_PREFIX = 'net-track-auto-'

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
    const now = new Date()
    const isoStamp = now.toISOString()
    // Safe filename stamp: YYYY-MM-DDTHH-mm-ss-SSSZ
    const fileStamp = isoStamp.replace(/[:.]/g, '-')
    const fileName = `${AUTO_BACKUP_PREFIX}${fileStamp}.json`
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
