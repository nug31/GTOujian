"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

export type UserRole = "student" | "teacher" | "supervisor";

/** Membaca role pengguna yang login dari localStorage (null sampai komponen ter-mount). */
export function useUserRole(): UserRole | null {
    const [role, setRole] = useState<UserRole | null>(null);

    useEffect(() => {
        try {
            const info = localStorage.getItem("user_info");
            if (info) setRole(JSON.parse(info).role ?? null);
        } catch {
            setRole(null);
        }
    }, []);

    return role;
}

/** Pengawas hanya boleh melihat daftar ujian & Live Monitor; halaman lain dialihkan. */
export function useSupervisorGuard() {
    const router = useRouter();
    const role = useUserRole();

    useEffect(() => {
        if (role === "supervisor") router.replace("/teacher/exams");
    }, [role, router]);

    return role;
}
