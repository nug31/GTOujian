-- Riwayat jeda ujian (mis. istirahat): array [{ "start": <ms>, "end": <ms|null> }]
-- Jeda dengan "end" = null berarti ujian sedang dijeda. Waktu jeda tidak dihitung sebagai waktu pengerjaan.
-- Jalankan script ini di Supabase SQL Editor

ALTER TABLE exams ADD COLUMN IF NOT EXISTS pauses JSONB NOT NULL DEFAULT '[]'::jsonb;

-- Refresh cache skema agar kolom baru langsung dikenali API
NOTIFY pgrst, 'reload schema';
