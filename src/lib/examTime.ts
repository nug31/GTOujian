/** Durasi ujian dalam detik dari teks seperti "120 Menit" / "2 Jam"; null jika "Tanpa Batas Waktu". */
export function getDurationSeconds(duration: string): number | null {
    const durationStr = duration.toLowerCase();
    if (durationStr.includes("tanpa batas waktu")) return null;
    const num = parseInt(durationStr.replace(/[^0-9]/g, "")) || 120;
    return durationStr.includes("jam") ? num * 3600 : num * 60;
}

/** Format detik menjadi "mm:ss" atau "h:mm:ss". */
export function formatSeconds(sec: number): string {
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    const pad = (n: number) => n.toString().padStart(2, "0");
    return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}
