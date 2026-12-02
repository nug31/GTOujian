"use client";

import { useState, useEffect, useRef, use } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Save, Image as ImageIcon, CheckCircle2, AlertCircle, X, Loader2 } from "lucide-react";
import { motion } from "framer-motion";
import { useAppStore } from "@/lib/dataStore";
import { supabase } from "@/lib/supabase";

import { useSupervisorGuard } from "@/lib/useRole";
export default function EditExamPage({ params: paramsPromise }: { params: Promise<{ id: string }> }) {
    useSupervisorGuard();
    const params = use(paramsPromise);
    const router = useRouter();

    // Initial values populated from mock id
    const [title, setTitle] = useState("Desain Velg Racing 17 Inch");
    const [description, setDescription] = useState("Buatlah model 3D velg racing jari-jari 5 sesuai dengan dimensi dari blueprint yang tersedia.");
    const [duration, setDuration] = useState("120");
    const [imageUrl, setImageUrl] = useState("");
    const [storedImageUrl, setStoredImageUrl] = useState<string | null>(null);
    const [imageFile, setImageFile] = useState<File | null>(null);
    const [previewUrl, setPreviewUrl] = useState<string | null>(null);
    const [saved, setSaved] = useState(false);
    const [targetClass, setTargetClass] = useState("Semua Kelas");
    const [availableClasses, setAvailableClasses] = useState<string[]>([]);
    const [isRemedial, setIsRemedial] = useState(false);
    const [isFinalExam, setIsFinalExam] = useState(false);
    const [parentExamId, setParentExamId] = useState("");
    const [examType, setExamType] = useState<'practice' | 'theory'>('practice');
    const [isUnlimitedDuration, setIsUnlimitedDuration] = useState(false);
    const [questions, setQuestions] = useState<{ text: string }[]>([]);
    const [isUploading, setIsUploading] = useState(false);
    const [uploadError, setUploadError] = useState<string | null>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const { exams, updateExam, fetchExams, fetchAvailableClasses } = useAppStore();

    useEffect(() => {
        const loadClasses = async () => {
            const { data } = await fetchAvailableClasses();
            if (data) setAvailableClasses(data);
        };
        loadClasses();
    }, [fetchAvailableClasses]);

    // Fetch list if empty
    useEffect(() => {
        if (exams.length === 0) {
            fetchExams();
        }
    }, [exams, fetchExams]);

    // Fetch initial data
    useEffect(() => {
        const exam = exams.find(e => e.id === params.id);
        if (exam) {
            setTitle(exam.title);
            setDescription(exam.description);
            setDuration(exam.duration.split(' ')[0]);
            if (exam.targetClass) {
                setTargetClass(exam.targetClass);
            } else {
                setTargetClass("Semua Kelas");
            }
            if (exam.imageUrl) {
                setImageUrl(exam.imageUrl);
                // Hanya tampilkan jika URL valid dari Supabase Storage
                if (exam.imageUrl.startsWith('https://')) {
                    setStoredImageUrl(exam.imageUrl);
                }
            }
            setIsRemedial(exam.isRemedial || false);
            setIsFinalExam(exam.isFinalExam || false);
            setParentExamId(exam.parentExamId || "");
            setExamType(exam.examType || 'practice');
            setQuestions(exam.questions || []);
            setIsUnlimitedDuration(exam.duration === "Tanpa Batas Waktu");
        }
    }, [params.id, exams]);

    const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (file) {
            setImageFile(file);
            setPreviewUrl(URL.createObjectURL(file));
            setUploadError(null);
        }
    };

    const removePreview = () => {
        setPreviewUrl(null);
        setStoredImageUrl(null);
        setImageUrl("");
        setImageFile(null);
        if (fileInputRef.current) fileInputRef.current.value = "";
    };

    const handleSave = async (e: React.FormEvent) => {
        e.preventDefault();
        setIsUploading(true);
        setUploadError(null);

        // Jika ada file baru dipilih → upload; jika tidak → pakai URL yang sudah tersimpan di DB
        let finalImageUrl: string | undefined = storedImageUrl || undefined;

        if (imageFile) {
            const fileExt = imageFile.name.split('.').pop();
            const fileName = `blueprint_${Date.now()}.${fileExt}`;
            const { data: uploadData, error: uploadErr } = await supabase.storage
                .from('blueprints')
                .upload(fileName, imageFile, { upsert: true });

            if (uploadErr || !uploadData) {
                console.error('Upload error:', uploadErr);
                setUploadError(`Gagal upload gambar: ${uploadErr?.message || 'Unknown error'}. Pastikan storage policy sudah diatur.`);
                setIsUploading(false);
                return; // Hentikan — jangan simpan dengan URL yang tidak valid
            }

            const { data: urlData } = supabase.storage
                .from('blueprints')
                .getPublicUrl(uploadData.path);
            finalImageUrl = urlData.publicUrl;
        }

        await updateExam(params.id, {
            title,
            description,
            duration: isUnlimitedDuration ? "Tanpa Batas Waktu" : `${duration} Menit`,
            imageUrl: finalImageUrl,
            targetClass: targetClass,
            isRemedial: isRemedial,
            isFinalExam: isFinalExam,
            parentExamId: isRemedial ? parentExamId : undefined,
            examType,
            questions
        });

        setIsUploading(false);
        setSaved(true);
        setTimeout(() => {
            router.push("/teacher/exams");
        }, 1500);
    };

    return (
        <div className="min-h-screen glass-bg relative pb-12 font-sans selection:bg-slate-700/30">
            {/* Header */}
            <header className="bg-slate-900 border-b border-slate-800 text-white sticky top-0 z-20 shadow-sm">
                <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center gap-4">
                    <button
                        onClick={() => router.back()}
                        className="p-2 -ml-2 text-slate-400 hover:text-white transition-colors rounded-full hover:bg-slate-800"
                    >
                        <ArrowLeft className="w-5 h-5" />
                    </button>
                    <div>
                        <h1 className="font-bold text-lg tracking-tight font-outfit">Edit Soal: {params.id}</h1>
                    </div>
                </div>
            </header>

            <main className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 pt-8">
                {!saved ? (
                    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="bg-white/60 backdrop-blur-xl rounded-3xl shadow-[0_8px_30px_rgb(0,0,0,0.04)] border border-white/70 overflow-hidden">
                        <div className="p-8 border-b border-slate-100 bg-slate-50/50">
                            <h2 className="text-xl font-bold text-slate-900 font-outfit">Perbarui Detail Ujian</h2>
                            <p className="text-sm text-slate-500 mt-1.5 leading-relaxed">Ubah informasi ujian dan daftar soal untuk siswa.</p>
                        </div>

                        <form onSubmit={handleSave} className="p-8 space-y-8">
                            {/* Judul & Deskripsi */}
                            <div className="space-y-5">
                                <div className="group">
                                    <label className="block text-sm font-bold text-slate-700 mb-2 group-focus-within:text-slate-900 transition-colors">Judul Ujian <span className="text-red-500">*</span></label>
                                    <input
                                        required type="text" value={title} onChange={(e) => setTitle(e.target.value)}
                                        placeholder="Contoh: Desain Velg Racing 17 Inch"
                                        className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 outline-none focus:bg-white focus:border-slate-500 focus:ring-4 focus:ring-slate-700/10 transition-all text-slate-900 text-sm font-medium shadow-sm"
                                    />
                                </div>

                                <div className="group">
                                    <label className="block text-sm font-bold text-slate-700 mb-2 group-focus-within:text-slate-900 transition-colors">Instruksi / Deskripsi Singkat <span className="text-red-500">*</span></label>
                                    <textarea
                                        required rows={3} value={description} onChange={(e) => setDescription(e.target.value)}
                                        placeholder="Berikan instruksi jelas (misal: set units ke mm, gunakan material Steel, dsb)."
                                        className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 outline-none focus:bg-white focus:border-slate-500 focus:ring-4 focus:ring-slate-700/10 transition-all text-slate-900 text-sm font-medium resize-none shadow-sm"
                                    />
                                </div>
                            </div>

                            <div className="group">
                                <div className="flex items-center justify-between mb-2">
                                    <label className="block text-sm font-bold text-slate-700 group-focus-within:text-slate-900 transition-colors">Durasi Pengerjaan (Menit) <span className="text-red-500">*</span></label>
                                    <label className="flex items-center gap-2 cursor-pointer group/check">
                                        <input 
                                            type="checkbox" 
                                            checked={isUnlimitedDuration} 
                                            onChange={(e) => setIsUnlimitedDuration(e.target.checked)}
                                            className="w-4 h-4 rounded border-slate-300 text-slate-900 focus:ring-slate-700 transition-all"
                                        />
                                        <span className="text-xs font-bold text-slate-500 group-hover/check:text-slate-900 transition-colors">Tanpa Batas Waktu</span>
                                    </label>
                                </div>
                                <input
                                    required={!isUnlimitedDuration} 
                                    type="number" 
                                    min="10" 
                                    value={duration} 
                                    onChange={(e) => setDuration(e.target.value)}
                                    disabled={isUnlimitedDuration}
                                    className={`w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 outline-none focus:bg-white focus:border-slate-500 focus:ring-4 focus:ring-slate-700/10 transition-all text-slate-900 text-sm font-medium shadow-sm ${isUnlimitedDuration ? 'opacity-50 cursor-not-allowed bg-slate-100' : ''}`}
                                />
                            </div>

                            <div className="group">
                                <label className="block text-sm font-bold text-slate-700 mb-2 group-focus-within:text-slate-900 transition-colors">Target Kelas <span className="text-red-500">*</span></label>
                                <select
                                    required
                                    value={targetClass}
                                    onChange={(e) => setTargetClass(e.target.value)}
                                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 outline-none focus:bg-white focus:border-slate-500 focus:ring-4 focus:ring-slate-700/10 transition-all text-slate-900 text-sm font-medium shadow-sm appearance-none bg-white/60 font-medium"
                                >
                                    <option value="Semua Kelas">Semua Kelas</option>
                                    {/* Kelas lama (mis. sebelum naik kelas) yang sudah tidak punya siswa tetap ditampilkan agar pilihan sesuai data */}
                                    {targetClass !== "Semua Kelas" && !availableClasses.includes(targetClass) && (
                                        <option value={targetClass}>{targetClass} (tidak ada siswa)</option>
                                    )}
                                    {availableClasses.map((cls) => (
                                        <option key={cls} value={cls}>{cls}</option>
                                    ))}
                                </select>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                                <div className="group">
                                    <label className="block text-sm font-bold text-slate-700 mb-2 group-focus-within:text-slate-900 transition-colors">Tipe Paket <span className="text-red-500">*</span></label>
                                    <select
                                        required
                                        value={isRemedial ? "true" : "false"}
                                        onChange={(e) => setIsRemedial(e.target.value === "true")}
                                        className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 outline-none focus:bg-white focus:border-slate-500 focus:ring-4 focus:ring-slate-700/10 transition-all text-slate-900 text-sm font-medium shadow-sm appearance-none bg-white/60"
                                    >
                                        <option value="false">Ujian Utama (Reguler)</option>
                                        <option value="true">Ujian Remedial</option>
                                    </select>
                                </div>

                                {isRemedial && (
                                    <div className="group">
                                        <label className="block text-sm font-bold text-slate-700 mb-2 group-focus-within:text-slate-900 transition-colors">Ujian Utama Terkait <span className="text-red-500">*</span></label>
                                        <select
                                            required
                                            value={parentExamId}
                                            onChange={(e) => setParentExamId(e.target.value)}
                                            className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 outline-none focus:bg-white focus:border-slate-500 focus:ring-4 focus:ring-slate-700/10 transition-all text-slate-900 text-sm font-medium shadow-sm appearance-none bg-white/60 font-medium"
                                        >
                                            <option value="" disabled>Pilih Sumber Ujian</option>
                                            {exams.filter(e => !e.isRemedial && e.id !== params.id).map((e) => (
                                                <option key={e.id} value={e.id}>{e.title}</option>
                                            ))}
                                        </select>
                                    </div>
                                )}
                            </div>

                            {/* Final Exam Toggle */}
                            <div className="bg-slate-100/50 rounded-2xl p-6 border border-slate-200 flex items-center justify-between gap-4">
                                <div className="flex-1">
                                    <h4 className="text-sm font-bold text-slate-950 flex items-center gap-2">
                                        <AlertCircle className="w-4 h-4" /> Tandai sebagai Ujian Akhir
                                    </h4>
                                    <p className="text-[11px] text-slate-900/70 mt-1 font-medium leading-relaxed">
                                        Jika diaktifkan, paket soal ini hanya akan muncul di dashboard siswa setelah mereka menyelesaikan seluruh tugas/praktik lainnya.
                                    </p>
                                </div>
                                <label className="relative inline-flex items-center cursor-pointer">
                                    <input 
                                        type="checkbox" 
                                        className="sr-only peer" 
                                        checked={isFinalExam}
                                        onChange={(e) => setIsFinalExam(e.target.checked)}
                                    />
                                    <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-slate-400 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-slate-900"></div>
                                </label>
                            </div>

                            <div className="pt-6 border-t border-slate-100">
                                <label className="block text-sm font-bold text-slate-700 mb-3">Tipe Ujian <span className="text-red-500">*</span></label>
                                <div className="grid grid-cols-2 gap-4">
                                    <button
                                        type="button"
                                        onClick={() => setExamType('practice')}
                                        className={`px-5 py-6 rounded-2xl border-2 transition-all flex flex-col items-center gap-2 ${examType === 'practice' ? 'border-slate-900 bg-slate-100 ring-4 ring-slate-700/5' : 'border-slate-100 bg-slate-50 hover:border-slate-200 text-slate-600'}`}
                                    >
                                        <span className="font-bold text-sm font-outfit">Praktik (CAD)</span>
                                        <span className="text-[10px] uppercase font-bold tracking-widest opacity-50">Blueprint CAD</span>
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setExamType('theory')}
                                        className={`px-5 py-6 rounded-2xl border-2 transition-all flex flex-col items-center gap-2 ${examType === 'theory' ? 'border-emerald-600 bg-emerald-50 ring-4 ring-emerald-500/5' : 'border-slate-100 bg-slate-50 hover:border-slate-200 text-slate-600'}`}
                                    >
                                        <span className="font-bold text-sm font-outfit">Teori / Logika</span>
                                        <span className="text-[10px] uppercase font-bold tracking-widest opacity-50">Soal Isian</span>
                                    </button>
                                </div>
                            </div>

                            {examType === 'theory' && (
                                <div className="pt-6 border-t border-slate-100 space-y-5">
                                    <div className="flex items-center justify-between">
                                        <label className="block text-sm font-bold text-slate-700">Daftar Pertanyaan Esai/Logika</label>
                                        <button
                                            type="button"
                                            onClick={() => setQuestions([...questions, { text: "" }])}
                                            className="text-[11px] font-bold text-slate-900 hover:text-white hover:bg-slate-900 bg-white/60 px-4 py-2 rounded-xl border-2 border-slate-200 hover:border-slate-900 transition-all uppercase tracking-wider flex items-center gap-1.5 shadow-sm"
                                        >
                                            + Tambah Soal
                                        </button>
                                    </div>
                                    
                                    {questions.length === 0 && (
                                        <div className="text-center py-10 bg-slate-50/50 rounded-2xl border-2 border-dashed border-slate-200">
                                            <p className="text-slate-400 text-xs font-medium">Belum ada pertanyaan. Klik tombol di atas untuk menambah.</p>
                                        </div>
                                    )}

                                    {questions.map((q, idx) => (
                                        <div key={idx} className="relative group bg-slate-50/30 border border-slate-200 rounded-2xl p-5 hover:border-slate-300 hover:bg-white transition-all shadow-sm">
                                            <div className="flex items-start gap-4">
                                                <div className="mt-2 w-7 h-7 flex-shrink-0 bg-white/60 border border-slate-200 rounded-lg flex items-center justify-center text-xs font-bold text-slate-400 font-mono">
                                                    {idx + 1}
                                                </div>
                                                <textarea
                                                    required
                                                    value={q.text}
                                                    onChange={(e) => {
                                                        const newQ = [...questions];
                                                        newQ[idx].text = e.target.value;
                                                        setQuestions(newQ);
                                                    }}
                                                    placeholder="Tuliskan isi pertanyaan di sini..."
                                                    className="w-full bg-transparent border-none p-0 outline-none text-sm text-slate-800 font-medium resize-none min-h-[60px] focus:ring-0 leading-relaxed"
                                                    rows={Math.max(2, q.text.split('\n').length)}
                                                />
                                                <button
                                                    type="button"
                                                    onClick={() => setQuestions(questions.filter((_, i) => i !== idx))}
                                                    className="p-2 text-slate-300 hover:text-red-500 hover:bg-red-50 rounded-xl transition-colors"
                                                >
                                                    <X className="w-4 h-4" />
                                                </button>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}

                            {/* Upload Gambar Blueprint */}
                            <div className="pt-6 border-t border-slate-100">
                                <label className="block text-sm font-bold text-slate-700 mb-3">Gambar Blueprint Referensi <span className="text-slate-400 font-normal ml-1">(Sangat disarankan untuk ujian praktik)</span></label>

                                <input
                                    type="file"
                                    ref={fileInputRef}
                                    className="hidden"
                                    accept="image/*"
                                    onChange={handleFileChange}
                                />

                                {(() => {
                                    const displayUrl = previewUrl || storedImageUrl;
                                    return displayUrl ? (
                                        <div className="relative group rounded-3xl overflow-hidden border border-slate-200 aspect-video bg-slate-100 flex items-center justify-center shadow-inner">
                                            {/* eslint-disable-next-line @next/next/no-img-element */}
                                            <img src={displayUrl} alt="Preview" className="max-h-full object-contain" />
                                            <div className="absolute inset-0 bg-slate-900/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center backdrop-blur-sm">
                                                <button
                                                    type="button"
                                                    onClick={removePreview}
                                                    className="bg-red-500 hover:bg-red-600 text-white px-6 py-2.5 rounded-2xl shadow-xl transition-transform hover:scale-105 flex items-center text-sm font-bold"
                                                >
                                                    <X className="w-4 h-4 mr-2" /> Hapus Gambar
                                                </button>
                                            </div>
                                        </div>
                                    ) : (
                                        <div
                                            onClick={() => fileInputRef.current?.click()}
                                            className="border-2 border-dashed border-slate-300 bg-slate-50/50 hover:bg-slate-100/30 hover:border-slate-400 transition-all rounded-3xl p-10 flex flex-col items-center justify-center cursor-pointer group shadow-sm hover:shadow-md"
                                        >
                                            <div className="w-14 h-14 bg-white/60 rounded-full shadow-[0_0_15px_rgba(0,0,0,0.05)] flex items-center justify-center mb-4 group-hover:scale-110 transition-transform">
                                                <ImageIcon className="w-6 h-6 text-slate-700" />
                                            </div>
                                            <p className="text-sm font-bold text-slate-800 mb-1">Ganti file gambar blueprint</p>
                                            <p className="text-xs text-slate-500 font-medium">PNG, JPG up to 5MB</p>
                                        </div>
                                    );
                                })()}

                                {uploadError && (
                                    <div className="mt-2 flex items-start gap-2 text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                                        <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                                        <p className="text-xs">{uploadError}</p>
                                    </div>
                                )}
                            </div>

                            <div className="pt-8 flex justify-end gap-3 border-t border-slate-100">
                                <button type="button" onClick={() => router.back()} disabled={isUploading} className="px-6 py-3 text-slate-600 font-bold bg-white/60 border border-slate-200 hover:bg-slate-50 hover:text-slate-900 text-sm rounded-xl transition-all shadow-sm">
                                    Batal
                                </button>
                                <button type="submit" disabled={isUploading} className="px-8 py-3 bg-slate-900 hover:bg-slate-700 disabled:opacity-60 text-white font-bold text-sm rounded-xl shadow-[0_0_15px_rgba(15,23,42,0.3)] hover:shadow-[0_0_20px_rgba(15,23,42,0.4)] transition-all flex items-center uppercase tracking-wide border border-slate-700">
                                    {isUploading ? <><Loader2 className="w-4 h-4 mr-2.5 animate-spin" /> Mengunggah...</> : <><Save className="w-4 h-4 mr-2.5" /> Perbarui Soal</>}
                                </button>
                            </div>
                        </form>
                    </motion.div>
                ) : (
                    <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} className="flex flex-col items-center justify-center py-20 bg-white/60 backdrop-blur-xl rounded-3xl shadow-[0_8px_30px_rgb(0,0,0,0.04)] border border-white/70">
                        <div className="w-20 h-20 bg-green-50 text-green-500 rounded-full flex items-center justify-center mb-6 shadow-inner ring-4 ring-green-50/50">
                            <CheckCircle2 className="w-10 h-10" />
                        </div>
                        <h2 className="text-3xl font-bold text-slate-900 mb-3 font-outfit tracking-tight">Soal Berhasil Diperbarui!</h2>
                        <p className="text-slate-500 mb-10 max-w-sm text-center leading-relaxed font-medium">
                            Perubahan pada bank soal telah berhasil disimpan ke database.
                        </p>
                        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-slate-200 border-t-slate-900"></div>
                    </motion.div>
                )}
            </main>
        </div >
    );
}
