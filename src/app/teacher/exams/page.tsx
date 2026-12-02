"use client";

import { useState, useEffect } from "react";
import { motion } from "framer-motion";
import { useRouter } from "next/navigation";
import { Wrench, LogOut, FileText, Search, Plus, Edit2, Trash2, Power, Loader2 } from "lucide-react";
import Link from "next/link";
import { useAppStore } from "@/lib/dataStore";
import { useUserRole } from "@/lib/useRole";

export default function TeacherExamsDashboard() {
    const router = useRouter();
    const [searchQuery, setSearchQuery] = useState("");
    const [teacherName, setTeacherName] = useState("Guru GTO");
    const { exams, deleteExam, updateExam, fetchExams, isLoading } = useAppStore();
    const [togglingId, setTogglingId] = useState<string | null>(null);
    const role = useUserRole();
    const isSupervisor = role === "supervisor";

    useEffect(() => {
        const info = localStorage.getItem("user_info");
        if (info) {
            const parsed = JSON.parse(info);
            if (parsed.role === "teacher" || parsed.role === "supervisor") setTeacherName(parsed.name);
        }
        fetchExams();
    }, [fetchExams]);

    const handleDelete = async (id: string) => {
        if (window.confirm("Apakah Anda yakin ingin menghapus soal ujian ini?")) {
            await deleteExam(id);
        }
    };

    const handleToggleStatus = async (id: string, currentStatus: string) => {
        const nextStatus = currentStatus === "Aktif" ? "Selesai" : "Aktif";
        setTogglingId(id);
        await updateExam(id, { status: nextStatus });
        setTogglingId(null);
        // updateExam tidak melempar error; cek apakah status benar-benar berubah
        const updated = useAppStore.getState().exams.find(e => e.id === id);
        if (updated?.status !== nextStatus) {
            alert("Gagal mengubah status soal. Silakan coba lagi.");
        }
    };

    const handleLogout = () => {
        router.push("/login");
    };

    const filteredExams = exams.filter((exam) => {
        return exam.title.toLowerCase().includes(searchQuery.toLowerCase());
    });

    return (
        <div className="min-h-screen glass-bg text-slate-800 font-sans selection:bg-slate-700/30">
            {/* Header */}
            <header className="bg-white/60 backdrop-blur-xl border-b border-white/70 sticky top-0 z-30 shadow-sm">
                <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 bg-gradient-to-br from-slate-700 to-slate-900 rounded-xl flex items-center justify-center shadow-lg shadow-slate-700/20">
                            <Wrench className="w-5 h-5 text-white" />
                        </div>
                        <div>
                            <span className="font-bold text-xl tracking-tighter text-slate-900 font-outfit text-primary-600">GTO</span>
                            <span className="ml-2 bg-slate-100 text-slate-900 border border-slate-300/60 text-[10px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wider">{isSupervisor ? "Dashboard Pengawas" : "Dashboard Guru"}</span>
                        </div>
                    </div>
                    <div className="flex items-center gap-5">
                        <div className="text-right hidden sm:block">
                            <p className="text-sm font-bold text-slate-800">{teacherName}</p>
                            <p className="text-xs text-slate-500 font-medium">{isSupervisor ? "Pengawas Ujian" : "Administrator Penilaian"}</p>
                        </div>
                        <div className="w-10 h-10 rounded-full bg-gradient-to-tr from-slate-900 to-slate-700 text-white flex items-center justify-center font-bold text-sm shadow-md ring-2 ring-white">
                            {teacherName.charAt(0)}
                        </div>
                        <div className="h-6 w-px bg-slate-200 mx-1"></div>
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

            <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
                {/* Tabs Navigation */}
                <div className="mb-8 border-b border-slate-200">
                    <nav className="-mb-px flex space-x-8 overflow-x-auto hidden-scrollbar">
                        {!isSupervisor && <Link href="/teacher" className="border-transparent text-slate-500 hover:text-slate-800 hover:border-slate-300 whitespace-nowrap pb-4 px-1 border-b-2 font-medium text-sm transition-colors">Validasi & Penilaian</Link>}
                        <Link href="/teacher/exams" className="border-slate-900 text-slate-900 whitespace-nowrap pb-4 px-1 border-b-2 font-bold text-sm tracking-wide">{isSupervisor ? "Monitor Ujian" : "Bank Soal Ujian"}</Link>
                        {!isSupervisor && <Link href="/teacher/students" className="border-transparent text-slate-500 hover:text-slate-800 hover:border-slate-300 whitespace-nowrap pb-4 px-1 border-b-2 font-medium text-sm transition-colors">Data Entitas Siswa</Link>}
                    </nav>
                </div>

                <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 mb-8">
                    <div>
                        <h1 className="text-3xl font-bold text-slate-900 tracking-tight font-outfit">{isSupervisor ? "Monitor Ujian" : "Manajemen Bank Soal"}</h1>
                        <p className="text-slate-500 mt-2 text-sm leading-relaxed max-w-xl">
                            {isSupervisor
                                ? "Pilih ujian yang sedang aktif lalu buka Live Monitor Radar untuk mengawasi peserta secara langsung."
                                : "Kelola _blueprint_ ujian praktik, tentukan durasi pengerjaan, dan pantau status soal sebelum diujikan secara serentak."}
                        </p>
                    </div>
                    {!isSupervisor && <button
                        onClick={() => router.push("/teacher/exams/new")}
                        className="bg-slate-900 hover:bg-slate-700 text-white px-5 py-3 rounded-xl shadow-[0_0_15px_rgba(15,23,42,0.3)] hover:shadow-[0_0_20px_rgba(15,23,42,0.4)] font-bold text-sm flex items-center transition-all uppercase tracking-wide border border-slate-700 mt-2 md:mt-0"
                    >
                        <Plus className="w-4 h-4 mr-2.5" /> Rakit Soal Baru
                    </button>}
                </div>

                {/* Filters and Search */}
                <div className="bg-white/60 backdrop-blur-xl p-2.5 rounded-2xl border border-white/70 shadow-[0_8px_30px_rgb(0,0,0,0.04)] mb-8 flex items-center relative z-10 w-full sm:w-96 group">
                    <div className="relative w-full">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 group-focus-within:text-slate-700 transition-colors" />
                        <input
                            type="text"
                            placeholder="Temukan soal berdasarkan judul..."
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 group-focus-within:bg-white rounded-xl focus:ring-2 focus:ring-slate-700/20 focus:border-slate-700 text-sm text-slate-900 transition-all outline-none shadow-inner group-focus-within:shadow-none placeholder-slate-400"
                        />
                    </div>
                </div>

                {/* Exams List */}
                <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
                    {isLoading ? (
                        <div className="col-span-full py-16 text-center text-slate-500">
                            <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-slate-700 mx-auto mb-4"></div>
                            <p className="font-medium text-sm">Menarik daftar bank soal...</p>
                        </div>
                    ) : filteredExams.length > 0 ? (
                        filteredExams.map((exam, index) => (
                            <motion.div
                                initial={{ opacity: 0, y: 10 }}
                                animate={{ opacity: 1, y: 0 }}
                                transition={{ delay: index * 0.05 }}
                                key={exam.id}
                                className="h-full"
                            >
                                <div className="bg-white/60 backdrop-blur-xl rounded-2xl border border-white/70 shadow-[0_8px_30px_rgb(0,0,0,0.04)] hover:shadow-xl hover:border-slate-300/60 transition-all flex flex-col h-full overflow-hidden group">
                                    <div className="p-6 flex-grow">
                                        <div className="flex justify-between items-start mb-4">
                                            <div className="flex items-center text-slate-900 bg-slate-100 px-3 py-1.5 rounded-lg text-xs font-bold border border-slate-200/50">
                                                <FileText className="w-4 h-4 mr-2" /> Paket Soal Praktik
                                            </div>
                                            {isSupervisor ? (
                                                <span className={`text-[10px] px-2.5 py-1 rounded-md font-bold uppercase tracking-wider border ${exam.status === "Aktif" ? "bg-green-50 text-green-700 border-green-200" : "bg-slate-100 text-slate-500 border-slate-200"}`}>
                                                    {exam.status === "Aktif" ? "Aktif" : "Non-Aktif"}
                                                </span>
                                            ) : (
                                            <button
                                                onClick={() => handleToggleStatus(exam.id, exam.status)}
                                                disabled={togglingId === exam.id}
                                                title={exam.status === "Aktif" ? "Klik untuk menonaktifkan soal" : "Klik untuk mengaktifkan soal"}
                                                className="flex items-center gap-2 group/toggle disabled:opacity-60 disabled:cursor-wait"
                                            >
                                                <span className={`text-[10px] font-bold uppercase tracking-wider ${exam.status === "Aktif" ? "text-green-700" : "text-slate-500"}`}>
                                                    {exam.status === "Aktif" ? "Aktif" : "Non-Aktif"}
                                                </span>
                                                <span className={`relative inline-flex h-5 w-9 flex-shrink-0 items-center rounded-full border transition-colors ${exam.status === "Aktif" ? "bg-green-500 border-green-500" : "bg-slate-200 border-slate-300"}`}>
                                                    <span className={`inline-flex h-4 w-4 items-center justify-center rounded-full bg-white shadow transition-transform ${exam.status === "Aktif" ? "translate-x-4" : "translate-x-0.5"}`}>
                                                        {togglingId === exam.id && <Loader2 className="w-3 h-3 animate-spin text-slate-400" />}
                                                    </span>
                                                </span>
                                            </button>
                                            )}
                                        </div>
                                        <h3 className="text-xl font-bold text-slate-900 mb-2.5 line-clamp-2 leading-tight font-outfit group-hover:text-slate-900 transition-colors">{exam.title}</h3>
                                        <p className="text-slate-500 text-sm mb-6 line-clamp-3 leading-relaxed">{exam.description || "Tidak ada deksripsi khusus untuk paket soal ini."}</p>

                                        <div className="text-xs text-slate-600 space-y-2.5 font-medium border-t border-slate-100 pt-4 mt-auto">
                                            <div className="flex items-center"><span className="w-20 text-slate-400">Target Kelas:</span> <span className="font-bold text-slate-900 bg-slate-100 px-2 py-0.5 rounded border border-slate-200/50">{exam.targetClass || "Semua"}</span></div>
                                            {exam.isRemedial && (
                                                <div className="flex items-center">
                                                    <span className="w-20 text-slate-400">Tipe:</span>
                                                    <span className="font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded border border-amber-100/50 flex items-center gap-1">
                                                        REMEDIAL
                                                    </span>
                                                </div>
                                            )}
                                            <div className="flex items-center"><span className="w-20 text-slate-400">Durasi:</span> <span className="font-bold text-slate-800">{exam.duration}</span></div>
                                            <div className="flex items-center"><span className="w-20 text-slate-400">Kode Hash:</span> <span className="font-mono bg-slate-100 text-slate-500 px-1.5 py-0.5 rounded text-[10px] uppercase border border-slate-200">{exam.id.split('-')[0]}</span></div>
                                        </div>
                                    </div>
                                    <div className="border-t border-slate-100 bg-slate-50/50 p-4 flex gap-2.5 items-center justify-between">
                                        {exam.status === "Aktif" ? (
                                            <button
                                                onClick={() => router.push(`/teacher/exams/${exam.id}/monitor`)}
                                                className="bg-slate-900 hover:bg-slate-700 text-white px-4 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center justify-center flex-1 shadow-[0_0_15px_rgba(15,23,42,0.3)] hover:shadow-[0_0_20px_rgba(15,23,42,0.4)] uppercase tracking-wide border border-slate-700"
                                            >
                                                Live Monitor Radar
                                            </button>
                                        ) : isSupervisor ? (
                                            <div className="flex-1 text-center text-xs font-bold text-slate-400 uppercase tracking-wide py-2.5">Soal Non-Aktif</div>
                                        ) : (
                                            <button
                                                onClick={() => handleToggleStatus(exam.id, exam.status)}
                                                disabled={togglingId === exam.id}
                                                className="bg-white/60 hover:bg-green-50 text-green-700 px-4 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center justify-center flex-1 uppercase tracking-wide border border-green-300 disabled:opacity-60"
                                            >
                                                <Power className="w-4 h-4 mr-2" /> Aktifkan Soal
                                            </button>
                                        )}
                                        {!isSupervisor && <>
                                        <button
                                            onClick={() => router.push(`/teacher/exams/${exam.id}/edit`)}
                                            className={`flex-none px-3 bg-slate-100 border border-slate-200 hover:bg-white hover:border-slate-400 hover:text-slate-900 hover:shadow-sm text-slate-600 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center justify-center`}
                                        >
                                            <Edit2 className="w-4 h-4" />
                                        </button>
                                        <button
                                            onClick={() => handleDelete(exam.id)}
                                            className="bg-slate-100 border border-slate-200 hover:border-red-300 hover:text-red-600 hover:bg-red-50 text-slate-400 hover:shadow-sm px-3 py-2.5 rounded-xl transition-all flex items-center justify-center flex-none"
                                            title="Bakar Payload Ujian"
                                        >
                                            <Trash2 className="w-4 h-4" />
                                        </button>
                                        </>}
                                    </div>
                                </div>
                            </motion.div>
                        ))
                    ) : (
                        <div className="col-span-full py-20 flex flex-col items-center justify-center text-slate-500 bg-white/60 backdrop-blur-xl border-2 border-white/70 rounded-2xl border-dashed">
                            <div className="w-16 h-16 bg-slate-100 rounded-full flex items-center justify-center mb-4 text-slate-300 border border-slate-200">
                                <FileText className="w-8 h-8" />
                            </div>
                            <p className="font-bold text-lg text-slate-700 mb-1">Pustaka Kosong</p>
                            <p className="text-sm">Anda belum merakit satupun soal materi ujian GTO.</p>
                        </div>
                    )}
                </div>
            </main>
        </div>
    );
}
