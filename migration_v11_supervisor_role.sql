-- Tambah peran (role) untuk akun guru: 'teacher' = akses penuh, 'supervisor' = pengawas (hanya monitor)
-- Jalankan script ini di Supabase SQL Editor

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                   WHERE table_name = 'teachers' AND column_name = 'role') THEN
        ALTER TABLE teachers ADD COLUMN role TEXT NOT NULL DEFAULT 'teacher'
            CHECK (role IN ('teacher', 'supervisor'));
    END IF;
END $$;

-- Refresh cache skema agar kolom baru langsung dikenali API
NOTIFY pgrst, 'reload schema';
