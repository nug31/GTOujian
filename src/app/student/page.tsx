"use client";

import { useState, useEffect } from "react";
import { motion } from "framer-motion";
import { useRouter } from "next/navigation";
import { Wrench, Clock, FileText, CheckCircle2, ChevronRight, LogOut, RotateCw } from "lucide-react";
import { useAppStore } from "@/lib/dataStore";

export default function StudentDashboard() {
    const router = useRouter();
    const { exams, fetchExams, submissions, fetchSubmissions, isLoading } = useAppStore();

    useEffect(() => {
        fetchExams();
        fetchSubmissions();

        // Subscribe to real-time changes
        const unsubscribe = useAppStore.getState().subscribeSubmissions();

        // Auto refresh when window is focused
        const onFocus = () => {
            fetchExams();
            fetchSubmissions();
        };
        window.addEventListener("focus", onFocus);
        return () => {
            unsubscribe();
            window.removeEventListener("focus", onFocus);
        };
    }, [fetchExams, fetchSubmissions]);

    const [userInfo, setUserInfo] = useState<{ name: string, nisn: string, class: string } | null>(null);
    // Jam berjalan untuk menghitung sisa waktu ujian yang sudah dibuka (null sampai di browser, hindari hydration mismatch)
    const [now, setNow] = useState<number | null>(null);

    useEffect(() => {
        setNow(Date.now());
        const timer = setInterval(() => setNow(Date.now()), 1000);
        return () => clearInterval(timer);
    }, []);

    // Sisa waktu (detik) untuk ujian yang sudah dibuka di perangkat ini; null jika belum dibuka / tanpa batas waktu
    const getRemainingSeconds = (examId: string, duration: string): number | null => {
        if (now === null) return null;
        const durationStr = duration.toLowerCase();
        if (durationStr.includes('tanpa batas waktu')) return null;
        let stored: string | null = null;
        try { stored = localStorage.getItem(`exam_start_${examId}`); } catch { return null; }
        if (!stored) return null;
        const num = parseInt(durationStr.replace(/[^0-9]/g, '')) || 120;
        const totalSeconds = durationStr.includes('jam') ? num * 3600 : num * 60;
        const elapsed = Math.floor((now - parseInt(stored)) / 1000);
        return Math.max(0, totalSeconds - elapsed);
    };

    const formatRemaining = (sec: number) => {
        const h = Math.floor(sec / 3600);
        const m = Math.floor((sec % 3600) / 60);
        const sVal = sec % 60;
        const pad = (n: number) => n.toString().padStart(2, '0');
        return h > 0 ? `${h}:${pad(m)}:${pad(sVal)}` : `${pad(m)}:${pad(sVal)}`;
    };

    useEffect(() => {
        const info = localStorage.getItem("user_info");
        if (info) {
            setUserInfo(JSON.parse(info));
        } else {
            router.push("/login");
        }
    }, [router]);

    // Check if user has submitted this exam
    const hasSubmitted = (examId: string) => {
        if (!userInfo) return false;
        const normalizedUserNisn = userInfo.nisn.trim().toLowerCase();

        // Debugging log to help find why "Soal Latihan" might fail
        const isMatch = submissions.some(sub => {
            const subExamMatch = sub.examId === examId;
            const subNisMatch = sub.nis.trim().toLowerCase() === normalizedUserNisn;
            return subExamMatch && subNisMatch;
        });

        return isMatch;
    };

    // Helper to find score if completed
    const getExamScore = (examId: string) => {
        if (!userInfo) return null;
        const normalizedUserNisn = userInfo.nisn.trim().toLowerCase();
        const sub = submissions.find(sub =>
            sub.examId === examId && sub.nis.trim().toLowerCase() === normalizedUserNisn
        );
        return sub && sub.score !== null ? sub.score : 'Pending';
    };

    const handleLogout = () => {
        router.push("/login");
    };

    const handleRefresh = async () => {
        await fetchExams();
        await fetchSubmissions();
    };

    return (
        <div className="min-h-screen glass-bg text-slate-800 font-sans selection:bg-slate-700/30">
            {/* Header */}
            <header className="bg-white/60 backdrop-blur-xl border-b border-white/70 sticky top-0 z-30 shadow-sm">
                <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 bg-gradient-to-br from-slate-700 to-slate-900 rounded-xl flex items-center justify-center shadow-lg shadow-slate-700/20">
                            <Wrench className="w-5 h-5 text-white" />
                        </div>
                        <div>
                            <span className="font-bold text-xl tracking-tighter text-slate-900 font-outfit">GTO</span>
                            <span className="ml-2 bg-slate-100 text-slate-900 border border-slate-300/60 text-[10px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wider">Portal Siswa</span>
                        </div>
                    </div>
                    <div className="flex items-center gap-5">
                        <div className="text-right hidden sm:block">
                            <p className="text-sm font-bold text-slate-800">{userInfo?.name || "Memuat..."}</p>
                            <p className="text-xs text-slate-500 font-medium">Peserta Ujian • {userInfo?.class || "..."}</p>
                        </div>
                        <div className="w-10 h-10 rounded-full bg-gradient-to-tr from-slate-900 to-slate-700 text-white flex items-center justify-center font-bold text-sm shadow-md ring-2 ring-white">
                            {userInfo?.name?.charAt(0) || "S"}
                        </div>
                        <div className="h-6 w-px bg-slate-200 mx-1"></div>
                        <button
                            onClick={handleRefresh}
                            className={`p-2 text-slate-400 hover:text-slate-900 hover:bg-slate-100 rounded-xl transition-all ${isLoading ? 'animate-spin text-slate-700' : ''}`}
                            title="Segarkan Penugasan"
                            disabled={isLoading}
                        >
                            <RotateCw className="w-5 h-5" />
                        </button>
                        <button
                            onClick={handleLogout}
                            className="p-2 text-slate-400 hover:text-red-500 hover:bg-red-50 rounded-xl transition-all"
                            title="Keluar / Logout"
                        >
                            <LogOut className="w-5 h-5" />
                        </button>
                    </div>
                </div>
            </header>

            {/* Main Content */}
            <main className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
                <div className="mb-10">
                    <h1 className="text-3xl font-bold text-slate-900 font-outfit tracking-tight">Daftar Penugasan Ujian</h1>
                    <p className="text-slate-500 mt-2 text-sm max-w-xl leading-relaxed">
                        Pilih modul ujian praktik yang tersedia, pelajari blueprint yang diberikan, dan kerjakan desain menggunakan terminal CAD Onshape Anda.
                    </p>
                </div>

                <div className="grid gap-6 md:grid-cols-2">
                    {isLoading ? (
                        <div className="col-span-full py-16 text-center text-slate-500 flex flex-col items-center">
                            <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-slate-900 mb-4"></div>
                            <p className="font-medium text-sm">Menarik data penugasan dari server...</p>
                        </div>
                    ) : (
                        exams
                            .filter(exam => {
                                // 0. Soal non-aktif disembunyikan, kecuali siswa sudah mengumpulkan (agar nilai tetap terlihat)
                                if (exam.status !== "Aktif" && !hasSubmitted(exam.id)) return false;

                                // 1. Basic class filter
                                if (exam.targetClass && exam.targetClass !== "Semua Kelas" && exam.targetClass !== userInfo?.class) return false;

                                // 2. Remedial logic
                                if (exam.isRemedial && exam.parentExamId) {
                                    // Only show if student failed the parent exam (score < 75)
                                    const parentSubmission = submissions.find(s =>
                                        s.examId === exam.parentExamId &&
                                        s.nis.trim().toLowerCase() === userInfo?.nisn.trim().toLowerCase() &&
                                        s.status === 'graded'
                                    );

                                    // If no parent submission or parent score >= 75, don't show remedial
                                    if (!parentSubmission || (parentSubmission.score !== null && parentSubmission.score >= 75)) {
                                        return false;
                                    }
                                }

                                // 3. Final Exam logic: Only show if all other exams are submitted
                                if (exam.isFinalExam) {
                                    const otherExams = exams.filter(e => 
                                        e.id !== exam.id && 
                                        !e.isFinalExam && 
                                        e.status === "Aktif" && 
                                        (e.targetClass === "Semua Kelas" || !e.targetClass || e.targetClass === userInfo?.class)
                                    );
                                    
                                    const allOtherSubmitted = otherExams.every(e => hasSubmitted(e.id));
                                    if (!allOtherSubmitted) return false;
                                }

                                return true;
                            })
                            .map((exam, index) => {
                                const submitted = hasSubmitted(exam.id);
                                const isActive = exam.status === "Aktif" && !submitted;
                                const remaining = !submitted ? getRemainingSeconds(exam.id, exam.duration) : null;

                                return (
                                    <motion.div
                                        initial={{ opacity: 0, y: 15 }}
                                        animate={{ opacity: 1, y: 0 }}
                                        transition={{ delay: index * 0.05 }}
                                        key={exam.id}
                                        className="h-full"
                                    >
                                        <div
                                            className={`bg-white/60 backdrop-blur-xl rounded-2xl border ${isActive
                                                ? "border-slate-300 shadow-[0_8px_30px_rgb(0,0,0,0.06)] hover:shadow-xl hover:border-slate-400"
                                                : "border-slate-200 opacity-90 shadow-sm"
                                                } transition-all duration-300 overflow-hidden flex flex-col h-full group relative`}
                                        >
                                            <div className="p-7 flex-grow">
                                                <div className="flex justify-between items-start mb-5">
                                                    <h2 className="text-xl font-bold text-slate-900 line-clamp-2 leading-tight font-outfit group-hover:text-slate-900 transition-colors pr-4">{exam.title}</h2>
                                                    <div className="flex flex-col gap-1 items-end">
                                                        {submitted ? (
                                                            <span className="flex items-center text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200/60 px-2.5 py-1 rounded-md uppercase tracking-wider whitespace-nowrap shadow-sm">
                                                                <CheckCircle2 className="w-3.5 h-3.5 mr-1" /> Sukses
                                                            </span>
                                                        ) : (
                                                            <span className="flex items-center text-[10px] font-bold text-slate-900 bg-slate-100 border border-slate-300/60 px-2.5 py-1 rounded-md uppercase tracking-wider whitespace-nowrap shadow-sm">
                                                                {remaining !== null ? "Sedang Dikerjakan" : "Belum Dikerjakan"}
                                                            </span>
                                                        )}
                                                        {exam.isRemedial && (
                                                            <span className="text-[9px] font-black text-amber-700 bg-amber-50 border border-amber-200/60 px-2 py-0.5 rounded uppercase tracking-tighter">
                                                                Tugas Remedial
                                                            </span>
                                                        )}
                                                    </div>
                                                </div>

                                                <p className="text-sm text-slate-500 mb-6 line-clamp-2 leading-relaxed font-medium">
                                                    {exam.description || "Instruksi pengerjaan lebih detail akan ditampilkan setelah Anda memulai ujian."}
                                                </p>

                                                {remaining !== null ? (
                                                    <div className={`flex items-center px-3 py-2 rounded-lg border col-span-2 justify-center font-bold ${remaining === 0 ? "text-red-700 bg-red-50 border-red-200" : remaining <= 600 ? "text-amber-700 bg-amber-50 border-amber-200" : "text-slate-900 bg-slate-100 border-slate-300"}`}>
                                                        <Clock className="w-4 h-4 mr-2" />
                                                        {remaining === 0 ? (
                                                            <span>Waktu Habis — segera kirim jawaban</span>
                                                        ) : (
                                                            <span>Sisa Waktu: <span className="font-mono tabular-nums">{formatRemaining(remaining)}</span></span>
                                                        )}
                                                    </div>
                                                ) : (
                                                    <div className="flex items-center text-slate-600 bg-slate-50 px-3 py-2 rounded-lg border border-slate-100 col-span-2 justify-center">
                                                        <Clock className="w-4 h-4 mr-2 text-slate-700" />
                                                        <span>Waktu Pengerjaan: {exam.duration}</span>
                                                    </div>
                                                )}
                                            </div>

                                            <div className={`p-5 flex-none ${isActive ? "bg-white/60 border-t border-slate-100" : "bg-slate-50 border-t border-slate-200"}`}>
                                                {isActive ? (
                                                    <button
                                                        onClick={() => router.push(`/student/exam/${exam.id}`)}
                                                        className="w-full flex items-center justify-center gap-2 bg-slate-900 hover:bg-slate-700 text-white py-3.5 px-4 rounded-xl font-bold transition-all shadow-[0_0_15px_rgba(15,23,42,0.3)] hover:shadow-[0_0_20px_rgba(15,23,42,0.4)] uppercase tracking-wide text-sm border border-slate-700"
                                                    >
                                                        {remaining !== null ? "Lanjutkan Misi Praktik" : "Mulai Misi Praktik"} <ChevronRight className="w-4 h-4" />
                                                    </button>
                                                ) : (
                                                    <div className="flex justify-between items-center w-full px-2 py-1.5 bg-white/60 rounded-xl border border-slate-200 shadow-sm">
                                                        <span className="text-slate-500 font-bold justify-center px-4 py-2 uppercase tracking-wide text-[10px]">Predikat Nilai Terakhir</span>
                                                        <div className="px-5 py-2 border-l border-slate-200">
                                                            <span className={`text-xl font-bold tracking-tight font-outfit ${getExamScore(exam.id) === 'Pending' ? 'text-amber-500 text-lg' : 'text-slate-900'}`}>
                                                                {getExamScore(exam.id) || '-'}
                                                            </span>
                                                        </div>
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                    </motion.div>
                                );
                            })
                    )}
                </div>
            </main>
        </div>
    );
}
