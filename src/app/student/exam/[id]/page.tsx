"use client";

import { useState, useEffect, useRef, use } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useRouter } from "next/navigation";
import { Wrench, Clock, Info, Link as LinkIcon, AlertCircle, CheckCircle2, Copy, ShieldAlert, BookOpen, ExternalLink, X, Coffee } from "lucide-react";
import { useAppStore } from "@/lib/dataStore";
import { supabase } from "@/lib/supabase";
import { getDurationSeconds, getActivePause, getElapsedSeconds } from "@/lib/examTime";

export default function ExamPage({ params: paramsPromise }: { params: Promise<{ id: string }> }) {
    const params = use(paramsPromise);
    const router = useRouter();
    const { exams, addSubmission, fetchExams, fetchSubmissions } = useAppStore();
    const exam = exams.find(e => e.id === params.id);
    const [userInfo, setUserInfo] = useState<{ name: string, nisn: string, class: string } | null>(null);
    const [isAndroid, setIsAndroid] = useState(false);

    useEffect(() => {
        setIsAndroid(/Android/i.test(navigator.userAgent));
    }, []);

    // Exam state
    const [examStarted, setExamStarted] = useState(false);
    const [agreedToRules, setAgreedToRules] = useState(false);

    // Live Monitoring State
    const [liveWarning, setLiveWarning] = useState<string | null>(null);

    useEffect(() => {
        const info = localStorage.getItem("user_info");
        if (info) setUserInfo(JSON.parse(info));

        if (!exam) {
            fetchExams();
        }
    }, [exam, fetchExams]);

    const [timeLeft, setTimeLeft] = useState(7200);
    const [isUnlimited, setIsUnlimited] = useState(false);
    const [onshapeLink, setOnshapeLink] = useState("");
    const [submitted, setSubmitted] = useState(false);
    const [countdownMessage, setCountdownMessage] = useState<string | null>(null);
    const prevTimeLeftRef = useRef<number | null>(null);
    const [finalTimeAlert, setFinalTimeAlert] = useState<{ minutes: 5 | 1; message: string } | null>(null);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [submitError, setSubmitError] = useState<string | null>(null);
    const [submitSuccess, setSubmitSuccess] = useState(false);

    // Theory Answers
    const [answers, setAnswers] = useState<Record<string, string>>({});

    // Jeda ujian (istirahat) diatur pengawas; waktu jeda tidak mengurangi sisa waktu
    const pauses = exam?.pauses;
    const activePause = getActivePause(pauses);
    const isPaused = !!activePause;
    const [startTime, setStartTime] = useState<number | null>(null);

    // Set duration and handle persistence
    useEffect(() => {
        if (!exam) return;
        const totalSeconds = getDurationSeconds(exam.duration);
        if (totalSeconds === null) {
            setIsUnlimited(true);
            setTimeLeft(999999); // Dummy large value
            setExamStarted(true); // Pre-start logic for unlimited if needed
            return;
        }
        const storedStartTime = localStorage.getItem(`exam_start_${params.id}`);
        if (storedStartTime) {
            setStartTime(parseInt(storedStartTime));
            setExamStarted(true);
        } else {
            setTimeLeft(totalSeconds);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [exam?.id, exam?.duration, params.id]);

    // Timer — dihitung ulang dari waktu mulai dikurangi waktu jeda, sehingga tetap benar setelah reload/jeda
    useEffect(() => {
        if (!exam || isUnlimited || startTime === null || submitted) return;
        const totalSeconds = getDurationSeconds(exam.duration);
        if (totalSeconds === null) return;
        const tick = () => setTimeLeft(Math.max(0, totalSeconds - getElapsedSeconds(startTime, Date.now(), pauses)));
        tick();
        const timer = setInterval(tick, 1000);
        return () => clearInterval(timer);
    }, [exam?.duration, isUnlimited, startTime, submitted, pauses]);

    // Status jeda: cek ulang berkala (cadangan jika siaran realtime terlewat)
    useEffect(() => {
        if (!examStarted || submitted || !exam?.id) return;
        const examId = exam.id;
        const refresh = async () => {
            const { data, error } = await supabase.from('exams').select('pauses').eq('id', examId).single();
            if (error || !Array.isArray(data?.pauses)) return;
            const fresh = data.pauses;
            useAppStore.setState(state => ({
                exams: state.exams.map(e => e.id === examId && JSON.stringify(e.pauses) !== JSON.stringify(fresh) ? { ...e, pauses: fresh } : e)
            }));
        };
        const poll = setInterval(refresh, 20000);
        return () => clearInterval(poll);
    }, [examStarted, submitted, exam?.id]);

    // Anti-navigation: warn on refresh/close
    useEffect(() => {
        if (!examStarted || submitted) return;
        const handler = (e: BeforeUnloadEvent) => {
            e.preventDefault();
            e.returnValue = '';
        };
        window.addEventListener('beforeunload', handler);
        return () => window.removeEventListener('beforeunload', handler);
    }, [examStarted, submitted]);

    // Supabase Realtime: Presence & Broadcast
    useEffect(() => {
        if (!examStarted || submitted || !userInfo || !exam) return;

        const roomName = `exam-${exam.id}`;
        const nisnKey = userInfo.nisn.trim();
        console.log("Joining Presence Room:", roomName, "as", nisnKey);

        const channel = supabase.channel(roomName, {
            config: {
                presence: {
                    key: nisnKey,
                },
            },
        });

        // 1. Listen for Broadcast Warnings from Teacher
        channel.on(
            'broadcast',
            { event: 'warning' },
            (payload) => {
                if (!payload.payload.targetNisn || payload.payload.targetNisn === nisnKey) {
                    setLiveWarning(payload.payload.message);
                }
            }
        );

        // Jeda / lanjut dari pengawas
        channel.on(
            'broadcast',
            { event: 'pause' },
            (payload) => {
                const fresh = payload.payload?.pauses;
                if (!Array.isArray(fresh)) return;
                useAppStore.setState(state => ({
                    exams: state.exams.map(e => e.id === exam.id ? { ...e, pauses: fresh } : e)
                }));
            }
        );

        // Function to track presence
        const trackPresence = async () => {
            try {
                // Waktu mulai ujian, agar pengawas bisa melihat lama pengerjaan & sisa waktu
                let startedAt: number | null = null;
                try {
                    const stored = localStorage.getItem(`exam_start_${exam.id}`);
                    if (stored) startedAt = parseInt(stored);
                } catch { /* localStorage tidak tersedia */ }
                await channel.track({
                    startedAt,
                    name: userInfo.name,
                    nisn: nisnKey,
                    class: userInfo.class,
                    onlineAt: new Date().toISOString(),
                    lastSeen: Date.now()
                });
            } catch (err) {
                console.error("Presence tracking failed:", err);
            }
        };

        // 2. Subscribe and track presence
        channel.subscribe(async (status) => {
            if (status === 'SUBSCRIBED') {
                await trackPresence();
            }
        });

        // 3. Heartbeat: Re-track every 45 seconds to stay alive in presence table
        const heartbeat = setInterval(() => {
            if (channel && channel.state === 'joined') {
                trackPresence();
            }
        }, 45000);

        return () => {
            console.log("Leaving Presence Room:", roomName);
            clearInterval(heartbeat);
            channel.unsubscribe();
        };
    }, [examStarted, submitted, userInfo?.nisn, userInfo?.name, userInfo?.class, exam?.id]);

    // Disable right-click and common cheat shortcuts on exam page
    useEffect(() => {
        if (!examStarted || submitted) return;
        const handleContextMenu = (e: MouseEvent) => e.preventDefault();
        const handleKeyDown = (e: KeyboardEvent) => {
            if (
                e.key === 'F12' ||
                (e.ctrlKey && e.shiftKey && ['i', 'I', 'j', 'J', 'c', 'C'].includes(e.key)) ||
                (e.ctrlKey && ['u', 'U'].includes(e.key))
            ) {
                e.preventDefault();
            }
        };
        document.addEventListener('contextmenu', handleContextMenu);
        document.addEventListener('keydown', handleKeyDown);
        return () => {
            document.removeEventListener('contextmenu', handleContextMenu);
            document.removeEventListener('keydown', handleKeyDown);
        };
    }, [examStarted, submitted]);

    // Countdown Audio & Visual Alerts
    useEffect(() => {
        if (!examStarted || submitted || isUnlimited) return;

        const playPing = () => {
            try {
                const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
                const oscillator = audioCtx.createOscillator();
                const gainNode = audioCtx.createGain();

                oscillator.type = 'sine';
                oscillator.frequency.setValueAtTime(880, audioCtx.currentTime); // A5 note
                gainNode.gain.setValueAtTime(0.1, audioCtx.currentTime);
                gainNode.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + 0.5);

                oscillator.connect(gainNode);
                gainNode.connect(audioCtx.destination);

                oscillator.start();
                oscillator.stop(audioCtx.currentTime + 0.5);
            } catch (e) {
                console.warn("Audio Context blocked or not supported", e);
            }
        };

        // 10 Minutes (600s) — saat waktu melewati batas 10 menit
        const prevTimeLeft = prevTimeLeftRef.current;
        prevTimeLeftRef.current = timeLeft;
        // (lompatan besar = baru dimuat ulang, bukan hitungan berjalan → tidak perlu banner)
        if (prevTimeLeft !== null && prevTimeLeft > 600 && timeLeft <= 600 && timeLeft > 0 && prevTimeLeft - timeLeft <= 5) {
            setCountdownMessage("Waktu Tersisa 10 Menit! Segera Selesaikan Pekerjaan Anda.");
            playPing();
            setTimeout(() => setCountdownMessage(null), 5000);
        }
        // Peringatan 5 menit & 1 menit terakhir: jendela yang harus ditutup siswa, muncul sekali per ujian
        // (juga muncul jika halaman dimuat ulang setelah batas waktunya terlewati)
        const isTheory = exam?.examType === 'theory';
        const finalAlerts: { seconds: number; minutes: 5 | 1; message: string }[] = [
            {
                seconds: 60, minutes: 1,
                message: isTheory
                    ? "Waktu tersisa 1 menit! Kirim jawaban Anda sekarang."
                    : "Waktu tersisa 1 menit! Tempel link Onshape dan kirim pekerjaan Anda sekarang."
            },
            {
                seconds: 300, minutes: 5,
                message: isTheory
                    ? "Waktu tersisa 5 menit! Periksa kembali dan segera kirim jawaban Anda."
                    : "Waktu tersisa 5 menit! Segera selesaikan dan tempel link Onshape Anda."
            },
        ];
        for (const alertInfo of finalAlerts) {
            if (timeLeft > 0 && timeLeft <= alertInfo.seconds) {
                const flagKey = `exam_alert_${params.id}_${alertInfo.minutes}`;
                let alreadyShown = false;
                try { alreadyShown = localStorage.getItem(flagKey) === "1"; } catch { /* abaikan */ }
                if (!alreadyShown) {
                    try { localStorage.setItem(flagKey, "1"); } catch { /* abaikan */ }
                    // Peringatan 1 menit menggantikan peringatan 5 menit yang belum ditutup
                    setFinalTimeAlert({ minutes: alertInfo.minutes, message: alertInfo.message });
                    playPing();
                    setTimeout(playPing, 600);
                }
                break; // cukup tampilkan peringatan paling mendesak
            }
        }
    }, [timeLeft, examStarted, submitted, isUnlimited, exam?.examType, params.id]);

    const formatTime = (seconds: number) => {
        const h = Math.floor(seconds / 3600);
        const m = Math.floor((seconds % 3600) / 60);
        const s = seconds % 60;
        return `${h.toString().padStart(2, "0")}:${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
    };

    const isLowTime = !isUnlimited && timeLeft < 600;

    const handleStartExam = () => {
        if (!agreedToRules) return;

        // Persist start time
        const startTimeKey = `exam_start_${params.id}`;
        const startedAt = Date.now();
        localStorage.setItem(startTimeKey, startedAt.toString());
        setStartTime(startedAt);

        setExamStarted(true);
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (isSubmitting || submitted) return;

        if (exam?.examType === 'practice' && !onshapeLink.includes("onshape.com")) {
            alert("Masukkan link dokumen Onshape yang valid.");
            return;
        }

        if (exam?.examType === 'theory' && Object.keys(answers).length === 0) {
            if (!confirm("Anda belum mengisi jawaban. Kirim lembar kosong?")) return;
        }

        setIsSubmitting(true);
        setSubmitError(null);

        if (exam && userInfo) {
            const result = await addSubmission({
                studentName: userInfo.name,
                nis: userInfo.nisn.trim(),
                examId: exam.id,
                examTitle: exam.title,
                submitTime: new Date().toLocaleString(),
                status: 'pending',
                score: null,
                onshapeLink: exam.examType === 'theory' ? 'Logic/Theory Test (No Link)' : onshapeLink,
                isLate: timeLeft <= 0,
                studentClass: userInfo?.class,
                answers: exam.examType === 'theory' ? answers : undefined
            });

            if (result.success) {
                setSubmitSuccess(true);
                // Cleanup persistence
                localStorage.removeItem(`exam_start_${params.id}`);
                localStorage.removeItem(`exam_alert_${params.id}_5`);
                localStorage.removeItem(`exam_alert_${params.id}_1`);

                // Force fetch specifically before redirect
                await fetchSubmissions();

                setSubmitted(true);
                setTimeout(() => {
                    router.push("/student");
                }, 3000);
            } else {
                setSubmitError(`Gagal mengirim: ${result.error || "Kesalahan tidak diketahui"}.`);
                setIsSubmitting(false);
            }
        } else {
            setSubmitError("Data tidak lengkap. Gagal mengirim.");
            setIsSubmitting(false);
        }
    };

    if (!exam) return <div className="p-10 text-center">Soal tidak ditemukan.</div>;

    if (exam.status !== "Aktif" && !examStarted && !submitted) {
        return (
            <div className="min-h-screen flex flex-col items-center justify-center gap-4 p-10 text-center glass-bg">
                <p className="text-lg font-bold text-slate-800">Soal ini sedang tidak aktif.</p>
                <p className="text-sm text-slate-500">Silakan hubungi guru Anda.</p>
                <button onClick={() => router.push("/student")} className="px-5 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-bold">Kembali ke Dashboard</button>
            </div>
        );
    }

    return (
        <div className="min-h-screen glass-bg flex flex-col lg:h-screen lg:max-h-screen lg:overflow-hidden relative text-slate-700">
            {/* Background decorations */}
            <div className="absolute top-0 left-0 w-full h-full overflow-hidden z-0 pointer-events-none">
                <div className="absolute top-[-10%] left-[-10%] w-96 h-96 bg-slate-300/30 rounded-full blur-3xl animate-pulse-slow" />
                <div className="absolute bottom-[-10%] right-[-10%] w-[30rem] h-[30rem] bg-slate-300/30 rounded-full blur-3xl" />
            </div>


            {/* ===== COUNTDOWN ALERT OVERLAY ===== */}
            <AnimatePresence>
                {countdownMessage && (
                    <motion.div
                        initial={{ opacity: 0, y: -50 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.8 }}
                        className="fixed top-20 left-1/2 -translate-x-1/2 z-[70] pointer-events-none w-full max-w-lg px-4"
                    >
                        <div className="bg-amber-500/90 backdrop-blur-md text-white px-6 py-4 rounded-2xl shadow-[0_0_30px_rgba(245,158,11,0.4)] border border-amber-400 flex items-center gap-4">
                            <div className="w-10 h-10 bg-white/20 rounded-full flex items-center justify-center animate-pulse">
                                <Clock className="w-6 h-6 text-white" />
                            </div>
                            <p className="font-bold text-lg tracking-tight leading-snug">
                                {countdownMessage}
                            </p>
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* ===== PAUSE OVERLAY (ISTIRAHAT) ===== */}
            <AnimatePresence>
                {isPaused && examStarted && !submitted && (
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="fixed inset-0 z-[80] bg-slate-900/60 backdrop-blur-md flex items-center justify-center p-4"
                    >
                        <motion.div
                            initial={{ scale: 0.9, y: 20 }}
                            animate={{ scale: 1, y: 0 }}
                            exit={{ scale: 0.9, y: 20 }}
                            className="bg-white rounded-2xl shadow-2xl max-w-md w-full overflow-hidden border-2 border-amber-300 text-center"
                        >
                            <div className="bg-amber-500 px-6 py-5 flex flex-col items-center gap-2">
                                <div className="w-14 h-14 rounded-full bg-white/20 flex items-center justify-center">
                                    <Coffee className="w-8 h-8 text-white" />
                                </div>
                                <h2 className="text-xl font-bold text-white tracking-wide">Ujian Dijeda — Istirahat</h2>
                            </div>
                            <div className="p-6">
                                <p className="text-slate-700 font-medium leading-relaxed mb-4">
                                    Waktu ujian Anda berhenti dan tidak berkurang selama istirahat. Tunggu sampai pengawas melanjutkan ujian.
                                </p>
                                {!isUnlimited && (
                                    <div className="inline-flex items-center gap-2 bg-slate-100 border border-slate-200 rounded-xl px-4 py-2">
                                        <Clock className="w-4 h-4 text-slate-500" />
                                        <span className="text-sm text-slate-500">Sisa waktu:</span>
                                        <span className="font-mono font-bold text-slate-800">{formatTime(Math.max(0, timeLeft))}</span>
                                    </div>
                                )}
                                <p className="text-xs text-slate-400 mt-4">Jangan tutup halaman ini. Pekerjaan Anda di Onshape tetap aman.</p>
                            </div>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* ===== FINAL TIME ALERT (5 & 1 MENIT TERAKHIR) ===== */}
            <AnimatePresence>
                {finalTimeAlert && !submitted && (
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className={`fixed inset-0 z-[65] backdrop-blur-sm flex items-center justify-center p-4 ${finalTimeAlert.minutes === 1 ? 'bg-red-950/70' : 'bg-amber-950/50'}`}
                    >
                        <motion.div
                            initial={{ scale: 0.9, y: 20 }}
                            animate={{ scale: 1, y: 0 }}
                            exit={{ scale: 0.9, y: 20 }}
                            className={`bg-white rounded-2xl shadow-2xl max-w-md w-full overflow-hidden border-2 ${finalTimeAlert.minutes === 1 ? 'border-red-500' : 'border-amber-400'}`}
                        >
                            <div className={`px-6 py-4 flex items-center gap-3 ${finalTimeAlert.minutes === 1 ? 'bg-red-600' : 'bg-amber-500'}`}>
                                <Clock className="w-8 h-8 text-white animate-pulse" />
                                <h2 className="text-xl font-bold text-white tracking-wide">
                                    {finalTimeAlert.minutes === 1 ? "1 Menit Terakhir!" : "5 Menit Terakhir!"}
                                </h2>
                            </div>
                            <div className="p-6">
                                <p className="text-slate-800 text-lg font-medium leading-relaxed mb-2">{finalTimeAlert.message}</p>
                                <p className="text-sm text-slate-500 mb-6">Sisa waktu: <span className="font-mono font-bold text-slate-800">{formatTime(Math.max(0, timeLeft))}</span></p>
                                <button
                                    onClick={() => setFinalTimeAlert(null)}
                                    className="w-full bg-slate-900 hover:bg-slate-800 text-white font-bold py-3 px-4 rounded-xl transition-colors"
                                >
                                    Saya Mengerti
                                </button>
                            </div>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* ===== LIVE WARNING OVERLAY ===== */}
            <AnimatePresence>
                {liveWarning && (
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="fixed inset-0 z-[60] bg-red-950/80 backdrop-blur-sm flex items-center justify-center p-4"
                    >
                        <motion.div
                            initial={{ scale: 0.9, y: 20 }}
                            animate={{ scale: 1, y: 0 }}
                            exit={{ scale: 0.9, y: 20 }}
                            className="bg-white rounded-2xl shadow-2xl max-w-md w-full overflow-hidden border-2 border-red-500"
                        >
                            <div className="bg-red-600 px-6 py-4 flex items-center gap-3">
                                <AlertCircle className="w-8 h-8 text-white" />
                                <h2 className="text-xl font-bold text-white tracking-wide">Pesan Dari Guru</h2>
                            </div>
                            <div className="p-6">
                                <p className="text-slate-800 text-lg font-medium leading-relaxed mb-8">
                                    "{liveWarning}"
                                </p>
                                <button
                                    onClick={() => setLiveWarning(null)}
                                    className="w-full bg-slate-900 hover:bg-slate-800 text-white font-bold py-3 px-4 rounded-xl transition-colors"
                                >
                                    Saya Mengerti
                                </button>
                            </div>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* ===== PRE-EXAM RULES OVERLAY ===== */}
            <AnimatePresence>
                {!examStarted && (
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="fixed inset-0 z-50 bg-slate-300/40 backdrop-blur-md flex items-center justify-center p-4"
                    >
                        <motion.div
                            initial={{ opacity: 0, y: 30, scale: 0.97 }}
                            animate={{ opacity: 1, y: 0, scale: 1 }}
                            exit={{ opacity: 0, y: -20 }}
                            transition={{ duration: 0.3 }}
                            className="bg-white/80 backdrop-blur-xl border border-slate-200 rounded-2xl shadow-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto hidden-scrollbar relative"
                        >
                            {/* Header */}
                            <div className="bg-gradient-to-r from-white/80 to-white/40 border-b border-slate-200 px-6 py-5">
                                <div className="flex items-center gap-3 mb-1">
                                    <div className="w-9 h-9 bg-amber-50 border border-amber-200 rounded-lg flex items-center justify-center shadow-[0_0_15px_rgba(245,158,11,0.2)]">
                                        <ShieldAlert className="w-5 h-5 text-amber-600" />
                                    </div>
                                    <h2 className="text-lg font-bold text-slate-900 tracking-wide">Peraturan Ujian</h2>
                                </div>
                                <p className="text-slate-500 text-sm ml-12">Panduan kewajiban bagi seluruh peserta ujian</p>
                            </div>

                            {/* Exam info badge */}
                            <div className="px-6 pt-5">
                                <div className="glass border border-slate-900 rounded-xl px-4 py-3 flex items-start gap-3 relative overflow-hidden">
                                    <div className="absolute left-0 top-0 bottom-0 w-1 bg-slate-900"></div>
                                    <BookOpen className="w-4 h-4 text-slate-600 mt-0.5 flex-shrink-0" />
                                    <div>
                                        <p className="font-semibold text-slate-900 text-sm tracking-wide">{exam.title}</p>
                                        <p className="text-slate-500 text-xs mt-1">Durasi Ujian: <span className="text-slate-700 font-medium">{exam.duration}</span></p>
                                    </div>
                                </div>
                            </div>

                            {/* Rules */}
                            <div className="px-6 pt-5 pb-2">
                                <p className="text-xs font-semibold text-slate-500 uppercase tracking-widest mb-4">Kode Etik Ujian</p>
                                <ul className="space-y-3.5">
                                    {[
                                        "Kerjakan soal secara mandiri tanpa bantuan eksternal.",
                                        exam.examType === 'theory' ? "Dilarang membuka tab baru atau mencari jawaban di internet." : "Buka lembar kerja Onshape di tab baru secara terpisah.",
                                        exam.examType === 'theory' ? "Pastikan seluruh pertanyaan terjawab di kolom yang tersedia." : "Gunakan Onshape untuk menyelesaikan tugas desain 3D.",
                                        "Dilarang menutup atau me-refresh halaman penjagaan ini.",
                                        exam.examType === 'theory' ? "Jawab dengan teliti sebelum waktu habis." : "Lampirkan link dokumen jawaban Anda sebelum timer habis.",
                                        exam.examType === 'theory' ? "Klik tombol kirim setelah selesai mengerjakan." : "Pastikan link sharing Onshape sudah aktif sebelum dikirim.",
                                    ].map((rule, i) => (
                                        <li key={i} className="flex items-start gap-3 text-sm text-slate-600">
                                            <span className="w-6 h-6 bg-slate-100 border border-slate-200 rounded-full text-[10px] font-bold text-slate-500 flex items-center justify-center flex-shrink-0 shadow-sm">{i + 1}</span>
                                            <span className="mt-0.5 leading-relaxed">{rule}</span>
                                        </li>
                                    ))}
                                </ul>
                            </div>

                            {/* Warning box */}
                            <div className="px-6 pt-4 pb-4">
                                <div className="bg-red-50 border border-red-200 rounded-lg px-4 py-3.5 flex items-start gap-3">
                                    <AlertCircle className="w-4 h-4 text-red-600 flex-shrink-0 mt-0.5" />
                                    <p className="text-xs text-red-700 leading-relaxed font-outfit">
                                        Setelah Anda menekan <strong>Mulai Mengerjakan</strong>, timer siber akan bergulir dan browser akan mengunci aktivitas navigasi Anda.
                                    </p>
                                </div>
                            </div>

                            {/* Checkbox + Button */}
                            <div className="px-6 pb-6 space-y-5">
                                <label className="flex items-start gap-3 cursor-pointer group p-3 rounded-lg hover:bg-white/60 transition-colors border border-transparent hover:border-slate-200">
                                    <input
                                        type="checkbox"
                                        checked={agreedToRules}
                                        onChange={(e) => setAgreedToRules(e.target.checked)}
                                        className="w-4 h-4 accent-slate-900 cursor-pointer mt-0.5"
                                    />
                                    <span className="text-sm text-slate-500 group-hover:text-slate-700 transition-colors">
                                        Saya bersumpah mematuhi seluruh kode etik ujian ini dan menerima konsekuensinya apabila terbukti melanggar.
                                    </span>
                                </label>

                                <button
                                    onClick={handleStartExam}
                                    disabled={!agreedToRules}
                                    className="w-full bg-slate-900 hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-400 disabled:border-slate-200 disabled:cursor-not-allowed border border-slate-900 text-white font-bold tracking-wide py-3.5 px-4 rounded-xl shadow-[0_0_20px_rgba(15,23,42,0.15)] hover:shadow-[0_0_25px_rgba(15,23,42,0.25)] transition-all uppercase text-sm font-outfit"
                                >
                                    Mulai Mengerjakan
                                </button>
                            </div>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* ===== EXAM HEADER ===== */}
            <header className="glass border-b border-white/60 text-slate-900 flex-shrink-0 z-10 sticky top-0">
                <div className="px-4 sm:px-6 h-16 flex items-center justify-between">
                    <div className="flex items-center gap-3">
                        <div className="w-9 h-9 bg-slate-100 rounded-lg flex items-center justify-center border border-slate-200 shadow-inner">
                            <Wrench className="w-5 h-5 text-slate-600" />
                        </div>
                        <span className="font-extrabold text-2xl tracking-tighter font-outfit bg-clip-text text-transparent bg-gradient-to-r from-slate-900 to-slate-600">
                            GTO
                        </span>
                        <div className="h-5 w-px bg-slate-300" />
                        <span className="text-slate-500 text-xs font-mono tracking-wider hidden sm:inline-block">ID: {params.id.split('-')[0]}</span>
                    </div>

                    <div className={`flex items-center gap-2.5 px-5 py-1.5 rounded-full border shadow-inner ${isLowTime ? 'bg-red-50 text-red-600 border-red-200 shadow-red-500/10 animate-pulse' : 'bg-white/60 text-slate-700 border-slate-200/70 shadow-slate-200/50'
                        }`}>
                        <Clock className="w-4 h-4" />
                        <span className="font-mono font-medium text-lg tracking-widest">{isUnlimited ? "--:--:--" : formatTime(timeLeft)}</span>
                    </div>
                </div>
            </header>

            {/* ===== MAIN SPLIT VIEW ===== */}
            <main className="flex-1 flex flex-col lg:flex-row overflow-y-auto lg:overflow-hidden z-10">
                {/* Left pane: Blueprint Display (Floating style) */}
                <div className="flex-1 flex flex-col p-4 lg:p-6 lg:border-r border-slate-200/70 overflow-y-auto min-h-[600px] lg:min-h-0">
                    <div className="mb-4">
                        <h1 className="text-2xl font-bold text-slate-900 mb-1.5 font-outfit tracking-wide">{exam.title}</h1>
                        <p className="text-slate-500 text-sm max-w-2xl leading-relaxed whitespace-pre-wrap">
                            {exam.description}
                        </p>
                    </div>

                    <div className="flex-1 w-full h-full flex items-center justify-center pt-2">
                        {/* Blueprint Container */}
                        <div className="relative w-full h-full glass rounded-2xl p-3 flex flex-col shadow-[0_8px_32px_rgba(15,23,42,0.08)]">
                            <div className="flex items-center justify-between px-2 pb-3 pt-1 border-b border-slate-200/70 mb-3">
                                <span className="text-xs font-bold text-slate-600 tracking-widest uppercase flex items-center gap-2">
                                    <div className="w-2 h-2 rounded-full bg-slate-900 animate-pulse"></div>
                                    Live Blueprint Viewer
                                </span>
                                <span className="text-xs text-slate-500 font-mono">Render: {exam.imageUrl ? 'Active' : 'N/A'}</span>
                            </div>

                            <div className="relative flex-1 bg-[#ffffff] rounded-xl overflow-hidden shadow-inner flex items-center justify-center border border-slate-200">
                                {exam.imageUrl ? (
                                    /* eslint-disable-next-line @next/next/no-img-element */
                                    <img
                                        src={exam.imageUrl}
                                        alt={`Blueprint Soal ${exam.title}`}
                                        className="w-full h-full object-contain mix-blend-multiply"
                                        style={{ filter: 'contrast(1.05) brightness(0.98)' }}
                                    />
                                ) : (
                                    <div className="text-slate-500 text-center p-8">
                                        <BookOpen className="w-12 h-12 mx-auto mb-4 opacity-20" />
                                        <p className="text-sm font-medium">Referensi Visual Tidak Tersedia</p>
                                        <p className="text-xs mt-1">Gunakan deskripsi teks untuk mengerjakan soal.</p>
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>
                </div>

                {/* Right pane: Submission Form (Glass pane) */}
                <div className="w-full lg:w-[480px] glass border-l-0 lg:border-l border-slate-200/70 flex flex-col overflow-y-auto hidden-scrollbar z-10 shadow-2xl">
                    <div className="p-6 md:p-8">
                        {!submitted ? (
                            <motion.div
                                initial={{ opacity: 0, x: 20 }}
                                animate={{ opacity: 1, x: 0 }}
                                className="flex flex-col h-full"
                            >
                                <div className="mb-8">
                                    <h2 className="text-xl font-bold text-slate-900 mb-2 font-outfit">Lembar Jawaban</h2>
                                    <p className="text-slate-500 text-sm leading-relaxed">
                                        {exam.examType === 'theory' 
                                          ? 'Silakan isi jawaban Anda untuk pertanyaan logika/teori di bawah ini.' 
                                          : 'Pintu terakhir mesin penjawab. Tautkan cetak biru hasil rancangan 3D Anda di sini.'}
                                    </p>
                                </div>

                                {exam.examType === 'theory' ? (
                                    <div className="space-y-6 mb-8 overflow-y-auto max-h-[400px] pr-2 custom-scrollbar">
                                        {exam.questions && exam.questions.length > 0 ? (
                                            exam.questions.map((q: any, idx: number) => (
                                                <div key={idx} className="bg-white/50 border border-slate-200 rounded-xl p-5 shadow-sm">
                                                    <p className="text-slate-700 text-sm font-bold mb-3 flex items-start gap-2">
                                                        <span className="text-slate-600 font-mono">Q{idx + 1}.</span>
                                                        {q.text}
                                                    </p>
                                                    <textarea
                                                        value={answers[idx] || ""}
                                                        onChange={(e) => setAnswers(prev => ({...prev, [idx]: e.target.value}))}
                                                        placeholder="Tulis jawaban Anda di sini..."
                                                        className="w-full bg-white/70 border border-slate-200 rounded-lg p-3 text-sm text-slate-900 focus:border-slate-400 outline-none transition-all resize-none min-h-[100px]"
                                                    />
                                                </div>
                                            ))
                                        ) : (
                                            <div className="bg-amber-50 border border-amber-200 rounded-xl p-6 text-center">
                                                <AlertCircle className="w-8 h-8 text-amber-500 mx-auto mb-2" />
                                                <p className="text-amber-800 text-xs font-medium">Soal belum dikonfigurasi oleh guru.</p>
                                            </div>
                                        )}
                                    </div>
                                ) : (
                                    <div className="bg-white/50 border border-white/70 rounded-xl p-5 mb-8 backdrop-blur-md">
                                        <h3 className="flex items-center text-sm font-semibold text-slate-700 mb-3 tracking-wide">
                                            <Info className="w-4 h-4 mr-2" /> Instruksi Pengiriman
                                        </h3>
                                        <ol className="list-decimal list-inside text-sm text-slate-700 space-y-2.5 ml-1 marker:text-slate-500">
                                            <li>Buka platform <strong>Onshape</strong> di lingkungan kerja baru.</li>
                                            <li>Lakukan perakitan 3D berdasarkan blueprint teknis.</li>
                                            <li>Tekan <strong>Share</strong> / Bagikan pada menu atas.</li>
                                            <li>Pastikan mode <strong>Link Sharing</strong> diaktifkan.</li>
                                            <li>Injeksi link publik ke dalam modul form di bawah.</li>
                                        </ol>
                                        <div className="mt-5 flex">
                                            <a
                                                href={isAndroid ? "intent://cad.onshape.com#Intent;scheme=https;package=com.onshape.app;end" : "https://cad.onshape.com"}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="text-xs bg-white/50 text-slate-700 border border-slate-900 px-4 py-2 rounded-lg font-medium hover:bg-white hover:text-slate-900 transition-all flex items-center shadow-[0_0_10px_rgba(15,23,42,0.06)]"
                                            >
                                                {isAndroid ? "Jalankan Aplikasi Onshape" : "Akses Ruang Onshape"} <ExternalLink className="ml-2 w-3.5 h-3.5" />
                                            </a>
                                        </div>
                                    </div>
                                )}

                                <form onSubmit={handleSubmit} className="mt-auto pt-4 border-t border-slate-200">
                                    {exam.examType === 'practice' && (
                                        <div className="mb-6">
                                            <label className="block text-sm font-medium text-slate-600 mb-2">
                                                Tautan (Link) Dokumen Onshape
                                            </label>
                                            <div className="relative group">
                                                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                                                    <LinkIcon className="h-5 w-5 text-slate-500 group-focus-within:text-slate-700 transition-colors" />
                                                </div>
                                                <input
                                                    type="url"
                                                    required
                                                    value={onshapeLink}
                                                    onChange={(e) => setOnshapeLink(e.target.value)}
                                                    className="block w-full pl-10 pr-3 py-3.5 bg-white/70 border border-slate-200 rounded-xl focus:ring-2 focus:ring-slate-300 focus:border-slate-400 text-sm transition-all text-slate-900 placeholder-slate-400 outline-none"
                                                    placeholder="https://cad.onshape.com/documents/..."
                                                />
                                            </div>
                                        </div>
                                    )}

                                    {exam.examType === 'practice' && (
                                        <div className="bg-amber-50 rounded-lg p-3.5 flex items-start mb-6 border border-amber-200">
                                            <AlertCircle className="w-4 h-4 text-amber-500 mr-2.5 mt-0.5 flex-shrink-0" />
                                            <p className="text-xs text-amber-800 leading-relaxed">Sistem tidak dapat menilai tautan privat. Pastikan mode pembagian publik telah diaktifkan, atau risiko pengurangan poin berlaku.</p>
                                        </div>
                                    )}

                                    {timeLeft <= 0 && (
                                        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="bg-red-50 rounded-lg p-3.5 flex items-start mb-6 border border-red-200">
                                            <AlertCircle className="w-4 h-4 text-red-600 mr-2.5 mt-0.5 flex-shrink-0" />
                                            <p className="text-xs text-red-700 font-medium leading-relaxed">Timer komputasi telah mendatar nol. Penyerahan pada titik ini akan dicatat dalam database sebagai [LATE SUBMISSION].</p>
                                        </motion.div>
                                    )}

                                    <div className="space-y-4">
                                        {submitError && (
                                            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-700 text-xs flex items-center gap-2">
                                                <AlertCircle className="w-4 h-4 text-red-500" /> {submitError}
                                            </div>
                                        )}
                                        {submitSuccess && (
                                            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-emerald-700 text-xs flex items-center gap-2">
                                                <CheckCircle2 className="w-4 h-4 text-emerald-500" /> Berhasil Dikirim! Mengalihkan...
                                            </div>
                                        )}
                                        <button
                                            type="submit"
                                            disabled={isSubmitting || submitted}
                                            className={`w-full font-bold tracking-wide uppercase text-sm py-4 px-4 rounded-xl shadow-lg transition-all flex items-center justify-center gap-2 font-outfit ${isSubmitting || submitted
                                                ? 'bg-slate-100 text-slate-500 cursor-not-allowed border border-slate-200'
                                                : timeLeft <= 0
                                                    ? 'bg-red-600 hover:bg-red-500 shadow-red-900/20 text-white'
                                                    : 'bg-slate-900 hover:bg-slate-800 text-white hover:shadow-[0_0_20px_rgba(15,23,42,0.2)] border border-slate-900'
                                                }`}
                                        >
                                            {isSubmitting ? (
                                                <>
                                                    <div className="w-5 h-5 border-2 border-slate-300 border-t-slate-600 rounded-full animate-spin" />
                                                    MENGIRIM...
                                                </>
                                            ) : submitted ? (
                                                <>
                                                    <CheckCircle2 className="w-5 h-5" /> TERKIRIM
                                                </>
                                            ) : (
                                                timeLeft <= 0 ? "Bypass & Kumpulkan Paksa" : "Kirim Jawaban Ke Server"
                                            )}
                                        </button>
                                    </div>
                                </form>
                            </motion.div>
                        ) : (
                            <motion.div
                                initial={{ opacity: 0, scale: 0.95 }}
                                animate={{ opacity: 1, scale: 1 }}
                                className="flex flex-col items-center justify-center h-full text-center py-12"
                            >
                                <div className="w-20 h-20 bg-green-500/10 border border-green-500/20 text-green-600 rounded-full flex items-center justify-center mb-6 shadow-[0_0_30px_rgba(34,197,94,0.2)]">
                                    <CheckCircle2 className="w-10 h-10" />
                                </div>
                                <h2 className="text-3xl font-bold text-slate-900 mb-3 font-outfit tracking-wide">Transmisi Sukses</h2>
                                <p className="text-slate-500 mb-8 max-w-[280px] leading-relaxed">
                                    Data ujian berhasil dienkripsi dan dikirim ke server inti. Memutus sambungan...
                                </p>
                                <div className="flex gap-2">
                                    <div className="w-2 h-2 rounded-full bg-slate-900 animate-bounce" style={{ animationDelay: '0ms' }} />
                                    <div className="w-2 h-2 rounded-full bg-slate-900 animate-bounce" style={{ animationDelay: '150ms' }} />
                                    <div className="w-2 h-2 rounded-full bg-slate-900 animate-bounce" style={{ animationDelay: '300ms' }} />
                                </div>
                            </motion.div>
                        )}
                    </div>
                </div>
            </main>
        </div>
    );
}
