"use client";

import { useState, useEffect, use } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Users, AlertCircle, Send, Loader2, Search, X, RotateCw, Clock, Hourglass, Pause, Play, Coffee } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { useAppStore } from "@/lib/dataStore";
import { supabase } from "@/lib/supabase";
import { getDurationSeconds, formatSeconds, getActivePause, getElapsedSeconds, type ExamPause } from "@/lib/examTime";

interface ActiveStudent {
    nisn: string;
    name: string;
    class: string;
    onlineAt: string;
    startedAt: number | null;
}

export default function ExamMonitorPage({ params: paramsPromise }: { params: Promise<{ id: string }> }) {
    const params = use(paramsPromise);
    const router = useRouter();
    const { exams, fetchExams, setExamPaused } = useAppStore();
    const exam = exams.find(e => e.id === params.id);

    const [activeStudents, setActiveStudents] = useState<ActiveStudent[]>([]);
    const [searchQuery, setSearchQuery] = useState("");
    const [classFilter, setClassFilter] = useState("all");
    // Jam berjalan untuk lama pengerjaan & sisa waktu (null sampai di browser)
    const [now, setNow] = useState<number | null>(null);

    useEffect(() => {
        setNow(Date.now());
        const timer = setInterval(() => setNow(Date.now()), 1000);
        return () => clearInterval(timer);
    }, []);
    const [lastSync, setLastSync] = useState<Date | null>(null);
    const [isTogglingPause, setIsTogglingPause] = useState(false);

    // Warning Modal State
    const [isWarningModalOpen, setIsWarningModalOpen] = useState(false);
    const [warningTarget, setWarningTarget] = useState<{ nisn: string, name: string, class?: string } | null>(null); // null means broadcast to ALL
    const [warningMessage, setWarningMessage] = useState("");
    const [isSending, setIsSending] = useState(false);

    // Supabase Channel Reference
    const [channel, setChannel] = useState<any>(null);

    const initChannel = () => {
        if (!exam) return;

        if (channel) channel.unsubscribe();

        const roomExamId = exam.id;
        const roomName = `exam-${roomExamId}`;
        const newChannel = supabase.channel(roomName);

        newChannel
            // Jeda/lanjut dari pengawas lain: perbarui data ujian di layar ini
            .on('broadcast', { event: 'pause' }, (payload: any) => {
                const pauses = payload?.payload?.pauses;
                if (!Array.isArray(pauses)) return;
                useAppStore.setState(state => ({
                    exams: state.exams.map(e => e.id === roomExamId ? { ...e, pauses } : e)
                }));
            })
            .on('presence', { event: 'sync' }, () => {
                const newState = newChannel.presenceState();
                console.log("Sync Presence:", newState);
                const students: ActiveStudent[] = [];

                for (const key in newState) {
                    const presences = newState[key] as any[];
                    if (presences && presences.length > 0) {
                        const presenceData = presences[0];
                        if (presenceData && (presenceData.nisn || presenceData.name)) {
                            students.push({
                                nisn: presenceData.nisn || "N/A",
                                name: presenceData.name || "Unknown",
                                class: presenceData.class || "N/A",
                                onlineAt: presenceData.onlineAt || new Date().toISOString(),
                                startedAt: typeof presenceData.startedAt === "number" ? presenceData.startedAt : null
                            });
                        }
                    }
                }

                students.sort((a, b) => a.class.localeCompare(b.class) || a.name.localeCompare(b.name));
                setActiveStudents(students);
                setLastSync(new Date());
            })
            .subscribe(async (status, err) => {
                console.log("Monitor channel status:", status, err);
            });

        setChannel(newChannel);
    };

    useEffect(() => {
        if (exams.length === 0) fetchExams();
    }, [exams, fetchExams]);

    useEffect(() => {
        if (exam && !channel) {
            initChannel();
        }
        return () => {
            if (channel) channel.unsubscribe();
        };
    }, [exam]);

    const activePause = getActivePause(exam?.pauses);

    const handleTogglePause = async () => {
        if (!exam || isTogglingPause) return;
        const willPause = !activePause;
        if (willPause && !confirm("Jeda ujian ini untuk istirahat?\n\nWaktu semua siswa akan berhenti dan layar ujian mereka ditutup sampai ujian dilanjutkan.")) return;

        setIsTogglingPause(true);
        const result = await setExamPaused(exam.id, willPause);
        if (result.success && result.pauses) {
            // Beri tahu siswa & pengawas lain secara langsung
            try {
                await channel?.send({ type: 'broadcast', event: 'pause', payload: { pauses: result.pauses } });
            } catch (err) {
                console.error("Failed to broadcast pause:", err);
            }
        } else {
            alert(`Gagal ${willPause ? "menjeda" : "melanjutkan"} ujian: ${result.error || "kesalahan tidak diketahui"}.\n\nPastikan migration_v12_exam_pauses.sql sudah dijalankan di Supabase.`);
        }
        setIsTogglingPause(false);
    };

    const handleSendWarning = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!channel || !warningMessage.trim()) return;

        setIsSending(true);

        try {
            const message = warningMessage.trim();
            if (warningTarget) {
                await channel.send({ type: 'broadcast', event: 'warning', payload: { message, targetNisn: warningTarget.nisn } });
            } else if (classFilter !== "all") {
                // Peringatan per kelas: kirim ke tiap siswa di kelas tersebut
                for (const s of studentsInClass) {
                    await channel.send({ type: 'broadcast', event: 'warning', payload: { message, targetNisn: s.nisn } });
                }
            } else {
                await channel.send({ type: 'broadcast', event: 'warning', payload: { message, targetNisn: null } }); // null = semua siswa aktif
            }

            // Reset after sending
            setTimeout(() => {
                setIsSending(false);
                setIsWarningModalOpen(false);
                setWarningMessage("");
                setWarningTarget(null);
            }, 500);

        } catch (error) {
            console.error("Failed to send warning:", error);
            alert("Gagal mengirim peringatan.");
            setIsSending(false);
        }
    };

    const openWarningModal = (student?: ActiveStudent) => {
        if (student) {
            setWarningTarget({ nisn: student.nisn, name: student.name, class: student.class });
        } else {
            setWarningTarget(null); // All
        }
        setWarningMessage("");
        setIsWarningModalOpen(true);
    };

    const totalSeconds = exam ? getDurationSeconds(exam.duration) : null;

    const classCounts = activeStudents.reduce<Record<string, number>>((acc, s) => {
        acc[s.class] = (acc[s.class] || 0) + 1;
        return acc;
    }, {});
    const classOptions = Object.keys(classCounts).sort((a, b) => a.localeCompare(b));
    // Kelas yang dipilih tapi siswanya sudah offline tetap dipakai sebagai filter (hasil kosong)
    const studentsInClass = classFilter === "all" ? activeStudents : activeStudents.filter(s => s.class === classFilter);

    const filteredStudents = studentsInClass.filter(s =>
        s.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        s.nisn.includes(searchQuery) ||
        s.class.toLowerCase().includes(searchQuery.toLowerCase())
    );

    if (!exam) {
        return (
            <div className="min-h-screen glass-bg flex items-center justify-center">
                <Loader2 className="w-8 h-8 animate-spin text-slate-900" />
            </div>
        );
    }

    return (
        <div className="min-h-screen glass-bg flex flex-col items-center py-8">
            <div className="w-full max-w-5xl px-4 sm:px-6">

                {/* Header */}
                <div className="bg-white/60 backdrop-blur-xl rounded-2xl shadow-sm border border-white/70 p-6 mb-6">
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                        <div className="flex items-center gap-4">
                            <button
                                onClick={() => router.back()}
                                className="p-2 -ml-2 text-slate-400 hover:text-slate-600 transition-colors rounded-full hover:bg-slate-100"
                            >
                                <ArrowLeft className="w-5 h-5" />
                            </button>
                            <div>
                                <h1 className="text-xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
                                    Live Monitor <span className="relative flex h-3 w-3"><span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span><span className="relative inline-flex rounded-full h-3 w-3 bg-red-500"></span></span>
                                </h1>
                                <div className="flex items-center gap-2 mt-1">
                                    <p className="text-sm text-slate-500">{exam.title}</p>
                                    {lastSync && (
                                        <>
                                            <span className="text-slate-300">•</span>
                                            <span className="text-[10px] text-slate-400 font-medium bg-slate-100 px-1.5 py-0.5 rounded">
                                                Update Terakhir: {lastSync.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                                            </span>
                                        </>
                                    )}
                                </div>
                            </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 sm:gap-3 [&_button]:whitespace-nowrap [&>div]:whitespace-nowrap">
                            <button
                                onClick={handleTogglePause}
                                disabled={isTogglingPause}
                                className={`px-4 py-2 rounded-lg text-sm font-bold flex items-center gap-2 border transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${activePause
                                    ? "bg-green-600 hover:bg-green-700 text-white border-green-600"
                                    : "bg-amber-100 hover:bg-amber-200 text-amber-800 border-amber-200"}`}
                            >
                                {isTogglingPause ? <Loader2 className="w-4 h-4 animate-spin" /> : activePause ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
                                {activePause ? "Lanjutkan Ujian" : "Jeda (Istirahat)"}
                            </button>
                            <button
                                onClick={() => initChannel()}
                                className="p-2 text-slate-400 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-all flex items-center gap-2 border border-transparent hover:border-slate-200 group"
                                title="Segarkan Koneksi Realtime"
                            >
                                <RotateCw className="w-4 h-4 group-active:animate-spin" />
                                <span className="text-xs font-semibold">Refresh Koneksi</span>
                            </button>
                            <div className="bg-slate-100 text-slate-900 px-4 py-2 rounded-lg text-sm font-bold flex items-center gap-2 border border-slate-200">
                                <Users className="w-4 h-4" />
                                {studentsInClass.length} Siswa Aktif
                            </div>
                            <button
                                onClick={() => openWarningModal()}
                                disabled={studentsInClass.length === 0}
                                className="bg-red-100 hover:bg-red-200 text-red-700 px-4 py-2 rounded-lg text-sm font-bold flex items-center gap-2 border border-red-200 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                                <AlertCircle className="w-4 h-4" />
                                {classFilter === "all" ? "Peringatkan Semua" : `Peringatkan ${classFilter}`}
                            </button>
                        </div>
                    </div>
                </div>

                {/* Paused Banner */}
                {activePause && (
                    <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 mb-6 flex items-center gap-3">
                        <div className="w-10 h-10 rounded-full bg-amber-100 flex items-center justify-center flex-shrink-0">
                            <Coffee className="w-5 h-5 text-amber-700" />
                        </div>
                        <div>
                            <p className="font-bold text-amber-900 text-sm">Ujian sedang dijeda (istirahat)</p>
                            <p className="text-xs text-amber-700">
                                Dijeda sejak {new Date(activePause.start).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}
                                {now !== null && <> · sudah {formatSeconds(Math.max(0, Math.floor((now - activePause.start) / 1000)))}</>}
                                . Waktu siswa berhenti dan tidak berkurang selama jeda.
                            </p>
                        </div>
                    </div>
                )}

                {/* Search Bar */}
                <div className="relative mb-6">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400" />
                    <input
                        type="text"
                        placeholder="Cari nama, NISN, atau kelas siswa yang sedang aktif..."
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        className="w-full bg-white/60 border border-slate-200 rounded-xl py-3 pl-11 pr-4 text-sm focus:outline-none focus:ring-2 focus:ring-slate-700 focus:border-slate-700 shadow-sm"
                    />
                </div>

                {/* Class Filter */}
                {activeStudents.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2 mb-6">
                        <span className="text-xs font-bold text-slate-500 uppercase tracking-wider mr-1">Kelas:</span>
                        {[{ key: "all", label: "Semua Kelas", count: activeStudents.length },
                          ...classOptions.map(c => ({ key: c, label: c, count: classCounts[c] }))].map(opt => (
                            <button
                                key={opt.key}
                                onClick={() => setClassFilter(opt.key)}
                                className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors flex items-center gap-1.5 ${classFilter === opt.key
                                    ? "bg-slate-900 text-white border-slate-900"
                                    : "bg-white/60 text-slate-600 border-slate-200 hover:bg-white"}`}
                            >
                                {opt.label}
                                <span className={`text-[10px] px-1.5 rounded ${classFilter === opt.key ? "bg-white/20" : "bg-slate-100"}`}>{opt.count}</span>
                            </button>
                        ))}
                        {classFilter !== "all" && !classCounts[classFilter] && (
                            <button onClick={() => setClassFilter(classFilter)} className="px-3 py-1.5 rounded-lg text-xs font-bold border bg-slate-900 text-white border-slate-900">
                                {classFilter} <span className="text-[10px] px-1.5 rounded bg-white/20">0</span>
                            </button>
                        )}
                    </div>
                )}

                {/* Active Students Grid */}
                {activeStudents.length === 0 ? (
                    <div className="bg-white/60 backdrop-blur-xl rounded-2xl border border-white/70 p-12 text-center shadow-sm">
                        <div className="w-16 h-16 bg-slate-100 rounded-full flex items-center justify-center mx-auto mb-4">
                            <Users className="w-8 h-8 text-slate-400" />
                        </div>
                        <h3 className="text-lg font-bold text-slate-700 mb-1">Belum Ada Siswa Aktif</h3>
                        <p className="text-slate-500 text-sm max-w-sm mx-auto">Siswa akan otomatis muncul di sini secara real-time saat mereka memulai ujian di perangkat mereka.</p>
                    </div>
                ) : filteredStudents.length === 0 ? (
                    <div className="text-center py-12 text-slate-500">
                        {searchQuery
                            ? <>Tidak ada siswa yang cocok dengan pencarian &quot;{searchQuery}&quot;</>
                            : <>Tidak ada siswa aktif di kelas {classFilter}</>}
                    </div>
                ) : (
                    <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                        <AnimatePresence>
                            {filteredStudents.map((student) => (
                                <motion.div
                                    key={student.nisn}
                                    initial={{ opacity: 0, scale: 0.95 }}
                                    animate={{ opacity: 1, scale: 1 }}
                                    exit={{ opacity: 0, scale: 0.95 }}
                                    className="bg-white/60 border text-left border-slate-200 rounded-xl p-4 shadow-sm hover:shadow-md transition-shadow relative overflow-hidden group"
                                >
                                    <div className="absolute top-0 right-0 p-3">
                                        <span className="flex h-2.5 w-2.5">
                                            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-green-400 opacity-75"></span>
                                            <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-green-500"></span>
                                        </span>
                                    </div>
                                    <div className="flex items-start gap-3 mb-3">
                                        <div className="w-10 h-10 rounded-full bg-slate-200 text-slate-900 flex items-center justify-center font-bold text-lg flex-shrink-0">
                                            {student.name.charAt(0)}
                                        </div>
                                        <div>
                                            <h3 className="font-bold text-slate-800 text-sm line-clamp-1 pr-4">{student.name}</h3>
                                            <div className="flex items-center gap-2 mt-0.5">
                                                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-700 bg-slate-100 border border-slate-200 px-1.5 py-0.5 rounded">{student.class}</span>
                                                <p className="text-xs text-slate-500 font-mono">{student.nisn}</p>
                                            </div>
                                        </div>
                                    </div>
                                    {(() => {
                                        if (now === null) return null;
                                        if (student.startedAt === null) {
                                            return (
                                                <div className="text-[11px] text-slate-400 italic mb-1">Waktu mulai belum terkirim (siswa perlu memuat ulang halaman ujian)</div>
                                            );
                                        }
                                        const elapsed = getElapsedSeconds(student.startedAt, now, exam.pauses as ExamPause[] | undefined);
                                        const remaining = totalSeconds === null ? null : Math.max(0, totalSeconds - elapsed);
                                        const isLow = remaining !== null && remaining < 600;
                                        return (
                                            <div className="grid grid-cols-2 gap-2 mb-1">
                                                <div className="bg-slate-100/80 border border-slate-200 rounded-lg px-2.5 py-1.5">
                                                    <div className="text-[9px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1"><Clock className="w-3 h-3" /> Dikerjakan</div>
                                                    <div className="font-mono tabular-nums text-sm font-bold text-slate-800">{formatSeconds(elapsed)}</div>
                                                </div>
                                                <div className={`rounded-lg px-2.5 py-1.5 border ${remaining === 0 ? "bg-red-100 border-red-200" : isLow ? "bg-red-50 border-red-200" : "bg-slate-100/80 border-slate-200"}`}>
                                                    <div className={`text-[9px] font-bold uppercase tracking-wider flex items-center gap-1 ${isLow ? "text-red-500" : "text-slate-400"}`}><Hourglass className="w-3 h-3" /> Sisa Waktu</div>
                                                    <div className={`font-mono tabular-nums text-sm font-bold ${isLow ? "text-red-600" : "text-slate-800"}`}>
                                                        {remaining === null ? "Tanpa batas" : remaining === 0 ? "Habis" : formatSeconds(remaining)}
                                                    </div>
                                                </div>
                                            </div>
                                        );
                                    })()}
                                    <div className="flex items-center justify-between mt-3">
                                        <div className="text-[10px] text-slate-400 bg-slate-100 px-2 py-1 rounded inline-block">
                                            Online dari {new Date(student.onlineAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}
                                        </div>
                                        <button
                                            onClick={() => openWarningModal(student)}
                                            className="text-xs font-semibold text-red-600 bg-red-50 hover:bg-red-100 px-3 py-1.5 rounded-lg transition-colors border border-red-100"
                                        >
                                            Peringatkan
                                        </button>
                                    </div>
                                </motion.div>
                            ))}
                        </AnimatePresence>
                    </div>
                )}

            </div>

            {/* ===== WARNING MODAL ===== */}
            <AnimatePresence>
                {isWarningModalOpen && (
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4"
                    >
                        <motion.div
                            initial={{ scale: 0.95, y: 20 }}
                            animate={{ scale: 1, y: 0 }}
                            exit={{ scale: 0.95, y: 20 }}
                            className="bg-white/60 backdrop-blur-xl rounded-2xl shadow-xl max-w-md w-full overflow-hidden"
                        >
                            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-red-50">
                                <div className="flex items-center gap-2 text-red-700">
                                    <AlertCircle className="w-5 h-5" />
                                    <h3 className="font-bold">Kirim Peringatan</h3>
                                </div>
                                <button
                                    onClick={() => setIsWarningModalOpen(false)}
                                    className="p-1 text-slate-400 hover:text-slate-600 hover:bg-white rounded-full transition-colors"
                                >
                                    <X className="w-5 h-5" />
                                </button>
                            </div>

                            <form onSubmit={handleSendWarning} className="p-6">
                                <div className="mb-4">
                                    <label className="block text-sm font-semibold text-slate-700 mb-1">Target</label>
                                    <div className="text-sm bg-slate-100 p-2.5 rounded-lg border border-slate-200">
                                        {warningTarget ? (
                                            <span className="font-medium text-slate-900">{warningTarget.name} {warningTarget.class && <span className="text-slate-500 text-xs">· {warningTarget.class}</span>} <span className="text-slate-500 font-mono text-xs">({warningTarget.nisn})</span></span>
                                        ) : (
                                            <span className="font-bold text-red-600 flex items-center gap-2"><Users className="w-4 h-4" /> {classFilter === "all" ? "SEMUA SISWA AKTIF" : `SEMUA SISWA ${classFilter}`} ({studentsInClass.length})</span>
                                        )}
                                    </div>
                                </div>

                                <div className="mb-6">
                                    <label className="block text-sm font-semibold text-slate-700 mb-1">Pesan Peringatan</label>
                                    <textarea
                                        required
                                        rows={3}
                                        value={warningMessage}
                                        onChange={(e) => setWarningMessage(e.target.value)}
                                        placeholder="Pesan akan muncul tebal di layar siswa..."
                                        className="w-full bg-white/60 border border-slate-300 rounded-lg py-2.5 px-3 text-sm focus:outline-none focus:ring-2 focus:ring-red-500 focus:border-red-500 resize-none shadow-sm"
                                        autoFocus
                                    />
                                    <div className="flex gap-2 mt-2">
                                        <button type="button" onClick={() => setWarningMessage("Harap fokus pada pengerjaan Onshape Anda sesuai dengan blueprint!")} className="text-[10px] bg-slate-100 hover:bg-slate-200 text-slate-600 px-2 py-1 rounded transition-colors border border-slate-200">Preset: Fokus Onshape</button>
                                        <button type="button" onClick={() => setWarningMessage("Waktu ujian akan segera habis, segera selesaikan pekerjaan Onshape Anda.")} className="text-[10px] bg-slate-100 hover:bg-slate-200 text-slate-600 px-2 py-1 rounded transition-colors border border-slate-200">Preset: Waktu Habis</button>
                                    </div>
                                </div>

                                <div className="flex justify-end gap-3">
                                    <button
                                        type="button"
                                        onClick={() => setIsWarningModalOpen(false)}
                                        className="px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 rounded-lg transition-colors"
                                    >
                                        Batal
                                    </button>
                                    <button
                                        type="submit"
                                        disabled={isSending || !warningMessage.trim()}
                                        className="px-4 py-2 text-sm font-bold text-white bg-red-600 hover:bg-red-700 disabled:bg-red-300 disabled:cursor-not-allowed rounded-lg shadow-sm transition-all flex items-center gap-2"
                                    >
                                        {isSending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                                        Kirim Sekarang
                                    </button>
                                </div>
                            </form>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>

        </div>
    );
}
