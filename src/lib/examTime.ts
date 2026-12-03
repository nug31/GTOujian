/** Satu periode jeda ujian (epoch ms). end = null berarti jeda masih berlangsung. */
export interface ExamPause {
    start: number;
    end: number | null;
}

/** Durasi ujian dalam detik dari teks seperti "120 Menit" / "2 Jam"; null jika "Tanpa Batas Waktu". */
export function getDurationSeconds(duration: string): number | null {
    const durationStr = duration.toLowerCase();
    if (durationStr.includes("tanpa batas waktu")) return null;
    const num = parseInt(durationStr.replace(/[^0-9]/g, "")) || 120;
    return durationStr.includes("jam") ? num * 3600 : num * 60;
}

/** Jeda yang sedang berlangsung, atau null jika ujian tidak dijeda. */
export function getActivePause(pauses: ExamPause[] | undefined | null): ExamPause | null {
    if (!pauses || pauses.length === 0) return null;
    const last = pauses[pauses.length - 1];
    return last && last.end === null ? last : null;
}

/** Total waktu jeda (ms) yang jatuh di antara startMs dan nowMs. */
export function getPausedMs(startMs: number, nowMs: number, pauses: ExamPause[] | undefined | null): number {
    if (!pauses) return 0;
    let total = 0;
    for (const p of pauses) {
        const from = Math.max(p.start, startMs);
        const to = Math.min(p.end ?? nowMs, nowMs);
        if (to > from) total += to - from;
    }
    return total;
}

/** Lama pengerjaan efektif (detik) sejak mulai, tanpa waktu jeda. */
export function getElapsedSeconds(startMs: number, nowMs: number, pauses: ExamPause[] | undefined | null): number {
    const elapsedMs = nowMs - startMs - getPausedMs(startMs, nowMs, pauses);
    return Math.max(0, Math.floor(elapsedMs / 1000));
}

/** Format detik menjadi "mm:ss" atau "h:mm:ss". */
export function formatSeconds(sec: number): string {
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    const pad = (n: number) => n.toString().padStart(2, "0");
    return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}
