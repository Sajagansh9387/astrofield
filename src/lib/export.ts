import { Capacitor } from '@capacitor/core'
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'
import type { LogEntry } from '../types'

const COLUMNS: (keyof LogEntry)[] = ['date', 'location', 'sky_score', 'targets_spotted', 'gear_used', 'seeing_notes']

function csvCell(v: unknown): string {
  const s = Array.isArray(v) ? v.join('; ') : String(v ?? '')
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export function logToCsv(log: LogEntry[]): string {
  return [COLUMNS.join(','), ...log.map((e) => COLUMNS.map((c) => csvCell(e[c])).join(','))].join('\r\n') + '\r\n'
}

export function logToMarkdown(log: LogEntry[]): string {
  const esc = (s: string) => s.replace(/\|/g, '\\|').replace(/\n/g, ' ')
  const lines = [
    '# AstroField Observing Log',
    '',
    `Exported ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC · ${log.length} entries`,
    '',
    '| Date | Location | Sky score | Targets spotted | Gear | Seeing notes |',
    '|---|---|---:|---|---|---|',
    ...log.map((e) => `| ${e.date} | ${esc(e.location)} | ${e.sky_score} | ${esc(e.targets_spotted.join(', '))} | ${e.gear_used} | ${esc(e.seeing_notes)} |`),
    '',
  ]
  return lines.join('\n')
}

export function logToJson(log: LogEntry[]): string {
  return JSON.stringify({ app: 'AstroField', exportedAt: new Date().toISOString(), entries: log.map(({ id, createdAt, ...rest }) => ({ id, createdAt: new Date(createdAt).toISOString(), ...rest })) }, null, 2)
}

/** Save + share on Android (share sheet → Drive, email, Files…); download in the browser. */
export async function shareTextFile(filename: string, content: string, mime: string, dialogTitle = 'Export observing log'): Promise<string> {
  if (Capacitor.isNativePlatform()) {
    const res = await Filesystem.writeFile({ path: filename, data: content, directory: Directory.Cache, encoding: Encoding.UTF8 })
    try {
      await Share.share({ title: filename, text: `AstroField export: ${filename}`, url: res.uri, dialogTitle })
      return 'Shared'
    } catch {
      const doc = await Filesystem.writeFile({ path: filename, data: content, directory: Directory.Documents, encoding: Encoding.UTF8 })
      return `Saved to ${doc.uri}`
    }
  }
  const blob = new Blob([content], { type: `${mime};charset=utf-8` })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
  return 'Downloaded'
}
