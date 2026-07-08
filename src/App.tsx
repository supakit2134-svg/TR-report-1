import React, { useState, useEffect, useRef } from "react";
import {
  Zap,
  MapPin,
  Camera,
  Calendar,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Clock,
  Database,
  FileSpreadsheet,
  HardDrive,
  Info,
  Loader2,
  ExternalLink,
  ChevronRight,
  Plus,
  RefreshCw,
  Image as ImageIcon,
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";

interface Inspection {
  rowNum: number;
  id: string;
  transformerId: string;
  dateTime: string;
  status: "Normal" | "Warning" | "Critical" | string;
  notes: string;
  location: string;
  imageUrl: string;
  createdAt: string;
}

interface ConfigStatus {
  configured: boolean;
  email: string | null;
  sheetId: string;
  driveFolderId: string;
}

export default function App() {
  // Config Status
  const [config, setConfig] = useState<ConfigStatus | null>(null);

  // Form State
  const [transformerId, setTransformerId] = useState("");
  const [dateTime, setDateTime] = useState("");
  const [status, setStatus] = useState<"Normal" | "Warning" | "Critical">("Normal");
  const [notes, setNotes] = useState("");
  const [latitude, setLatitude] = useState("");
  const [longitude, setLongitude] = useState("");
  const [photo, setPhoto] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);

  // UI States
  const [gpsLoading, setGpsLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [history, setHistory] = useState<Inspection[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"form" | "history">("form");

  // File drag state
  const [dragActive, setDragActive] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Set default date and time on load
  useEffect(() => {
    const now = new Date();
    // Format to YYYY-MM-DDTHH:MM
    const tzOffset = now.getTimezoneOffset() * 60000;
    const localISOTime = new Date(now.getTime() - tzOffset).toISOString().slice(0, 16);
    setDateTime(localISOTime);

    // Fetch config and history
    fetchConfigStatus();
    fetchHistory();
  }, []);

  const fetchConfigStatus = async () => {
    try {
      const res = await fetch("/api/config-status");
      const contentType = res.headers.get("content-type");
      if (res.ok && contentType && contentType.includes("application/json")) {
        const data = await res.json();
        setConfig(data);
      } else {
        console.warn(`Config status returned non-JSON or error status: ${res.status}`);
      }
    } catch (err) {
      console.error("Failed to fetch config status:", err);
    }
  };

  const fetchHistory = async () => {
    setLoadingHistory(true);
    try {
      const res = await fetch("/api/inspections");
      const contentType = res.headers.get("content-type");
      if (res.ok && contentType && contentType.includes("application/json")) {
        const result = await res.json();
        if (result.success) {
          setHistory(result.data);
        }
      } else {
        console.warn(`History fetch returned non-JSON or error status: ${res.status}`);
      }
    } catch (err) {
      console.error("Failed to fetch history:", err);
    } finally {
      setLoadingHistory(false);
    }
  };

  // Capture GPS coordinates
  const handleGetLocation = () => {
    setGpsLoading(true);
    setGpsError(null);

    if (!navigator.geolocation) {
      setGpsError("เบราว์เซอร์นี้ไม่รองรับระบบระบุพิกัด GPS");
      setGpsLoading(false);
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLatitude(position.coords.latitude.toFixed(6));
        setLongitude(position.coords.longitude.toFixed(6));
        setGpsLoading(false);
      },
      (error) => {
        console.error("GPS Error:", error);
        let errorMsg = "ไม่สามารถระบุพิกัดได้";
        if (error.code === error.PERMISSION_DENIED) {
          errorMsg = "กรุณาอนุญาตสิทธิ์เข้าถึงพิกัด GPS (Geolocation Permission)";
        } else if (error.code === error.POSITION_UNAVAILABLE) {
          errorMsg = "ข้อมูลพิกัดไม่พร้อมใช้งานในขณะนี้";
        } else if (error.code === error.TIMEOUT) {
          errorMsg = "หมดเวลาในการค้นหาพิกัด GPS";
        }
        setGpsError(errorMsg);
        setGpsLoading(false);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  // Drag and Drop files handling
  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true);
    } else if (e.type === "dragleave") {
      setDragActive(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);

    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      const file = e.dataTransfer.files[0];
      if (file.type.startsWith("image/")) {
        handleFileSelect(file);
      } else {
        alert("กรุณาเลือกไฟล์รูปภาพเท่านั้น");
      }
    }
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      handleFileSelect(e.target.files[0]);
    }
  };

  const handleFileSelect = (file: File) => {
    setPhoto(file);
    const reader = new FileReader();
    reader.onload = () => {
      setPhotoPreview(reader.result as string);
    };
    reader.readAsDataURL(file);
  };

  const handleRemovePhoto = () => {
    setPhoto(null);
    setPhotoPreview(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  // Submit Form
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    // Validate inputs locally
    if (!transformerId.trim()) {
      setErrorMsg("กรุณากรอกหมายเลขหม้อแปลง");
      return;
    }
    if (!dateTime) {
      setErrorMsg("กรุณาเลือกวันและเวลาที่ตรวจสอบ");
      return;
    }
    if (!latitude || !longitude) {
      setErrorMsg("กรุณาระบุพิกัดละติจูดและลองจิจูด (แนะนำให้ใช้ปุ่มค้นหาพิกัดอัตโนมัติ)");
      return;
    }
    if (!photo) {
      setErrorMsg("กรุณาแนบรูปถ่ายหน้างานจริง");
      return;
    }

    setSubmitting(true);

    try {
      const formData = new FormData();
      formData.append("transformerId", transformerId);
      formData.append("dateTime", dateTime);
      formData.append("status", status);
      formData.append("notes", notes);
      formData.append("latitude", latitude);
      formData.append("longitude", longitude);
      formData.append("photo", photo);

      const response = await fetch("/api/inspect", {
        method: "POST",
        body: formData,
      });

      let result: any = {};
      const contentType = response.headers.get("content-type");
      if (contentType && contentType.includes("application/json")) {
        result = await response.json();
      } else {
        const textText = await response.text();
        throw new Error(`เซิร์ฟเวอร์ส่งการตอบกลับที่ไม่ถูกต้อง (Status ${response.status}): ${textText.slice(0, 100)}`);
      }

      if (!response.ok) {
        throw new Error(result.error || "เกิดข้อผิดพลาดในการบันทึกข้อมูล");
      }

      setSuccessMsg("บันทึกข้อมูลรายงานการตรวจสอบและอัปโหลดรูปภาพสำเร็จเรียบร้อย!");
      
      // Reset form fields
      setTransformerId("");
      setNotes("");
      setLatitude("");
      setLongitude("");
      setPhoto(null);
      setPhotoPreview(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }

      // Re-fetch history
      fetchHistory();
      
      // Auto-focus on top of screen or scroll to success message
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err: any) {
      console.error(err);
      setErrorMsg(err.message || "เกิดข้อผิดพลาดที่ไม่คาดคิด");
    } finally {
      setSubmitting(false);
    }
  };

  const getStatusBadge = (statusStr: string) => {
    switch (statusStr) {
      case "Normal":
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
            ปกติ (Normal)
          </span>
        );
      case "Warning":
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
            ควรเฝ้าระวัง (Warning)
          </span>
        );
      case "Critical":
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200">
            <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
            ชำรุดเสียหาย (Critical)
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-50 text-slate-700 border border-slate-200">
            {statusStr}
          </span>
        );
    }
  };

  return (
    <div id="app-root" className="min-h-screen bg-slate-50 text-slate-800 font-sans leading-relaxed">
      {/* Top Professional Accent Bar */}
      <div className="h-2 bg-gradient-to-r from-amber-500 via-amber-600 to-amber-700 w-full" />

      {/* Main Container */}
      <div className="max-w-7xl mx-auto px-4 py-8 sm:px-6 lg:px-8">
        
        {/* App Header */}
        <header className="mb-8 flex flex-col md:flex-row md:items-center md:justify-between border-b border-slate-200 pb-6 gap-4">
          <div className="flex items-center gap-4">
            <div className="p-3 bg-amber-500 text-white rounded-2xl shadow-md shadow-amber-500/20">
              <Zap className="w-8 h-8 animate-pulse" />
            </div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
                ระบบรายงานผลการตรวจสอบหม้อแปลงไฟฟ้า
              </h1>
              <p className="mt-1 text-sm text-slate-500">
                Transformer Inspection Recording & Storage Engine (Google Sheets & Drive)
              </p>
            </div>
          </div>

          {/* Connection Status Badge */}
          <div className="flex items-center gap-2 self-start md:self-center">
            {config?.configured ? (
              <div className="flex items-center gap-2 bg-emerald-50 text-emerald-800 px-3 py-1.5 rounded-xl border border-emerald-200 text-xs font-medium">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-ping absolute" />
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 relative" />
                เชื่อมต่อระบบหลังบ้านสำเร็จ
              </div>
            ) : (
              <div className="flex items-center gap-2 bg-amber-50 text-amber-800 px-3 py-1.5 rounded-xl border border-amber-200 text-xs font-medium">
                <span className="w-2.5 h-2.5 rounded-full bg-amber-500" />
                กำลังรอการตั้งค่า API / Credentials
              </div>
            )}
          </div>
        </header>

        {/* Configuration alert banner (for setup guidance) */}
        {!config?.configured && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            className="mb-8 p-6 bg-amber-50 border border-amber-200 rounded-2xl shadow-sm text-amber-900"
          >
            <div className="flex gap-4">
              <div className="p-2 bg-amber-100 text-amber-800 rounded-xl self-start">
                <SettingsIcon className="w-6 h-6" />
              </div>
              <div className="flex-1">
                <h3 className="font-bold text-lg text-amber-950 flex items-center gap-2">
                  <Info className="w-5 h-5 text-amber-600" /> แนะนำขั้นตอนการเปิดใช้งานระบบ (Google API Configuration Needed)
                </h3>
                <p className="mt-2 text-sm text-amber-900/95 leading-relaxed">
                  เนื่องจากระบบนี้ใช้ <strong>Service Account</strong> บนเซิร์ฟเวอร์ในการจัดการข้อมูล กรุณาตั้งค่าตามนี้ใน 
                  <span className="font-bold"> AI Studio Secrets Panel </span> (แถบด้านขวา / เมนู Settings):
                </p>
                <ol className="mt-3 list-decimal list-inside text-sm space-y-1.5 text-amber-900/95">
                  <li>
                    แชร์สิทธิ์การเขียนให้แก่ Service Account Email โดยเพิ่มอีเมลของ Service Account เป็นผู้มีสิทธิ์แก้ไข (Editor) ใน:
                    <ul className="list-disc pl-6 mt-1 space-y-1 text-amber-900/90">
                      <li>
                        Google Sheet (ID: <code className="bg-amber-100/80 px-1 py-0.5 rounded font-mono font-bold">{config?.sheetId || "1QufchI4bB-..."}</code>)
                      </li>
                      <li>
                        Google Drive Folder (ID: <code className="bg-amber-100/80 px-1 py-0.5 rounded font-mono font-bold">{config?.driveFolderId || "1qNJ6QAC..."}</code>)
                      </li>
                    </ul>
                  </li>
                  <li>
                    เพิ่มตัวแปรลับ (Secrets/Environment Variables) ในเมนู Secrets:
                    <ul className="list-disc pl-6 mt-1 space-y-1 text-amber-900/90 font-mono text-xs">
                      <li><strong className="text-slate-800 text-sm font-sans">GOOGLE_SERVICE_ACCOUNT_EMAIL:</strong> (อีเมลของ Service Account)</li>
                      <li><strong className="text-slate-800 text-sm font-sans">GOOGLE_PRIVATE_KEY:</strong> (คีย์ส่วนตัวขึ้นต้นด้วย -----BEGIN PRIVATE KEY-----)</li>
                    </ul>
                  </li>
                </ol>
              </div>
            </div>
          </motion.div>
        )}

        {/* Dynamic Success / Error Toast Banners */}
        <div className="space-y-4 mb-6">
          <AnimatePresence>
            {successMsg && (
              <motion.div
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                className="p-4 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-2xl flex items-start gap-3 shadow-sm"
              >
                <CheckCircle2 className="w-6 h-6 text-emerald-500 shrink-0 mt-0.5" />
                <div className="flex-1">
                  <p className="font-bold text-emerald-950">บันทึกสำเร็จ!</p>
                  <p className="text-sm mt-0.5">{successMsg}</p>
                </div>
                <button onClick={() => setSuccessMsg(null)} className="text-emerald-500 hover:text-emerald-800">
                  <XCircle className="w-5 h-5" />
                </button>
              </motion.div>
            )}

            {errorMsg && (
              <motion.div
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                className="p-4 bg-rose-50 border border-rose-200 text-rose-800 rounded-2xl flex items-start gap-3 shadow-sm"
              >
                <XCircle className="w-6 h-6 text-rose-500 shrink-0 mt-0.5" />
                <div className="flex-1">
                  <p className="font-bold text-rose-950">เกิดข้อผิดพลาด</p>
                  <p className="text-sm mt-0.5">{errorMsg}</p>
                </div>
                <button onClick={() => setErrorMsg(null)} className="text-rose-500 hover:text-rose-800">
                  <XCircle className="w-5 h-5" />
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Tab Switcher (Mobile First Comfort) */}
        <div className="flex border-b border-slate-200 mb-8">
          <button
            onClick={() => setActiveTab("form")}
            className={`flex items-center gap-2 px-6 py-3 border-b-2 font-semibold text-sm transition-all ${
              activeTab === "form"
                ? "border-amber-500 text-amber-600 bg-amber-50/50 rounded-t-xl"
                : "border-transparent text-slate-500 hover:text-slate-800 hover:border-slate-300"
            }`}
          >
            <Plus className="w-4 h-4" />
            กรอกข้อมูลรายงานใหม่
          </button>
          <button
            onClick={() => {
              setActiveTab("history");
              fetchHistory();
            }}
            className={`flex items-center gap-2 px-6 py-3 border-b-2 font-semibold text-sm transition-all ${
              activeTab === "history"
                ? "border-amber-500 text-amber-600 bg-amber-50/50 rounded-t-xl"
                : "border-transparent text-slate-500 hover:text-slate-800 hover:border-slate-300"
            }`}
          >
            <FileSpreadsheet className="w-4 h-4" />
            ประวัติการตรวจสอบล่าสุด
            <span className="ml-1 bg-slate-200 text-slate-700 px-2 py-0.5 rounded-full text-xs font-normal">
              {history.length}
            </span>
          </button>
        </div>

        {/* Main Content Areas */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          
          {/* TAB 1: FORM */}
          {activeTab === "form" && (
            <>
              {/* Form Column - Spans 2 cols */}
              <div className="lg:col-span-2">
                <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-6 sm:p-8">
                  <h2 className="text-xl font-bold text-slate-900 mb-6 flex items-center gap-2">
                    <Zap className="w-5 h-5 text-amber-500" />
                    ฟอร์มบันทึกผลการตรวจสอบหม้อแปลง
                  </h2>

                  <form onSubmit={handleSubmit} className="space-y-6">
                    
                    {/* Transformer ID */}
                    <div>
                      <label className="block text-sm font-semibold text-slate-700 mb-2">
                        หมายเลขหม้อแปลง (Transformer ID) <span className="text-rose-500">*</span>
                      </label>
                      <div className="relative rounded-2xl shadow-sm">
                        <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none text-slate-400">
                          <Zap className="w-5 h-5" />
                        </div>
                        <input
                          type="text"
                          required
                          value={transformerId}
                          onChange={(e) => setTransformerId(e.target.value)}
                          placeholder="กรอกรหัสระบุหม้อแปลง เช่น TX-9081 หรือ TR-102"
                          className="block w-full pl-11 pr-4 py-3 bg-slate-50 border border-slate-200 rounded-2xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 transition-all placeholder:text-slate-400 text-slate-900 font-medium"
                        />
                      </div>
                    </div>

                    {/* Inspection Date Time */}
                    <div>
                      <label className="block text-sm font-semibold text-slate-700 mb-2">
                        วันและเวลาที่ตรวจสอบ <span className="text-rose-500">*</span>
                      </label>
                      <div className="relative rounded-2xl shadow-sm">
                        <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none text-slate-400">
                          <Calendar className="w-5 h-5" />
                        </div>
                        <input
                          type="datetime-local"
                          required
                          value={dateTime}
                          onChange={(e) => setDateTime(e.target.value)}
                          className="block w-full pl-11 pr-4 py-3 bg-slate-50 border border-slate-200 rounded-2xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 transition-all text-slate-900 font-medium"
                        />
                      </div>
                    </div>

                    {/* Inspection Result (Status) */}
                    <div>
                      <label className="block text-sm font-semibold text-slate-700 mb-3">
                        ผลการตรวจสอบ (Inspection Result) <span className="text-rose-500">*</span>
                      </label>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        
                        {/* Normal Choice */}
                        <label
                          className={`flex items-center gap-3 p-4 border rounded-2xl cursor-pointer transition-all ${
                            status === "Normal"
                              ? "border-emerald-500 bg-emerald-50 text-emerald-950 font-bold shadow-sm shadow-emerald-500/10"
                              : "border-slate-200 hover:bg-slate-50 text-slate-600"
                          }`}
                        >
                          <input
                            type="radio"
                            name="status"
                            value="Normal"
                            checked={status === "Normal"}
                            onChange={() => setStatus("Normal")}
                            className="w-4 h-4 text-emerald-600 border-slate-300 focus:ring-emerald-500"
                          />
                          <div className="flex flex-col">
                            <span className="text-sm">ปกติ (Normal)</span>
                            <span className="text-xs text-slate-400 font-normal">สถานะพร้อมใช้งาน</span>
                          </div>
                        </label>

                        {/* Warning Choice */}
                        <label
                          className={`flex items-center gap-3 p-4 border rounded-2xl cursor-pointer transition-all ${
                            status === "Warning"
                              ? "border-amber-500 bg-amber-50 text-amber-950 font-bold shadow-sm shadow-amber-500/10"
                              : "border-slate-200 hover:bg-slate-50 text-slate-600"
                          }`}
                        >
                          <input
                            type="radio"
                            name="status"
                            value="Warning"
                            checked={status === "Warning"}
                            onChange={() => setStatus("Warning")}
                            className="w-4 h-4 text-amber-600 border-slate-300 focus:ring-amber-500"
                          />
                          <div className="flex flex-col">
                            <span className="text-sm">เฝ้าระวัง (Warning)</span>
                            <span className="text-xs text-slate-400 font-normal">มีความร้อนสูง/ชำรุดเล็กน้อย</span>
                          </div>
                        </label>

                        {/* Critical Choice */}
                        <label
                          className={`flex items-center gap-3 p-4 border rounded-2xl cursor-pointer transition-all ${
                            status === "Critical"
                              ? "border-rose-500 bg-rose-50 text-rose-950 font-bold shadow-sm shadow-rose-500/10"
                              : "border-slate-200 hover:bg-slate-50 text-slate-600"
                          }`}
                        >
                          <input
                            type="radio"
                            name="status"
                            value="Critical"
                            checked={status === "Critical"}
                            onChange={() => setStatus("Critical")}
                            className="w-4 h-4 text-rose-600 border-slate-300 focus:ring-rose-500"
                          />
                          <div className="flex flex-col">
                            <span className="text-sm">ชำรุดเสียหาย (Critical)</span>
                            <span className="text-xs text-slate-400 font-normal">เสียหายรุนแรง/ควรปิดซ่อมแซม</span>
                          </div>
                        </label>

                      </div>
                    </div>

                    {/* Location Coordinates */}
                    <div>
                      <div className="flex items-center justify-between mb-2">
                        <label className="block text-sm font-semibold text-slate-700">
                          พิกัดตำแหน่ง (GPS Location) <span className="text-rose-500">*</span>
                        </label>
                        <button
                          type="button"
                          onClick={handleGetLocation}
                          disabled={gpsLoading}
                          className="inline-flex items-center gap-1.5 px-3 py-1 bg-amber-500 text-white rounded-xl text-xs font-bold hover:bg-amber-600 disabled:opacity-50 transition-all shadow-sm"
                        >
                          {gpsLoading ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <MapPin className="w-3.5 h-3.5" />
                          )}
                          ค้นหาพิกัดของฉันจาก GPS
                        </button>
                      </div>

                      {gpsError && (
                        <div className="text-xs text-rose-600 mb-2 flex items-center gap-1">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" /> {gpsError}
                        </div>
                      )}

                      <div className="grid grid-cols-2 gap-4">
                        <div className="relative">
                          <input
                            type="text"
                            required
                            value={latitude}
                            onChange={(e) => setLatitude(e.target.value)}
                            placeholder="ละติจูด (Latitude)"
                            className="block w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-2xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 transition-all placeholder:text-slate-400 text-slate-900 font-medium"
                          />
                        </div>
                        <div className="relative">
                          <input
                            type="text"
                            required
                            value={longitude}
                            onChange={(e) => setLongitude(e.target.value)}
                            placeholder="ลองจิจูด (Longitude)"
                            className="block w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-2xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 transition-all placeholder:text-slate-400 text-slate-900 font-medium"
                          />
                        </div>
                      </div>
                    </div>

                    {/* Attach Photo drag-and-drop file upload */}
                    <div>
                      <label className="block text-sm font-semibold text-slate-700 mb-2">
                        แนบรูปถ่ายหน้างานจริง <span className="text-rose-500">*</span>
                      </label>

                      {!photoPreview ? (
                        <div
                          onDragEnter={handleDrag}
                          onDragLeave={handleDrag}
                          onDragOver={handleDrag}
                          onDrop={handleDrop}
                          onClick={() => fileInputRef.current?.click()}
                          className={`border-2 border-dashed rounded-3xl p-8 text-center cursor-pointer transition-all flex flex-col items-center justify-center min-h-[220px] ${
                            dragActive
                              ? "border-amber-500 bg-amber-50/50"
                              : "border-slate-300 hover:border-amber-500/60 hover:bg-slate-50"
                          }`}
                        >
                          <input
                            ref={fileInputRef}
                            type="file"
                            accept="image/*"
                            onChange={handleFileInputChange}
                            className="hidden"
                          />
                          <div className="p-4 bg-amber-50 text-amber-600 rounded-full mb-3">
                            <Camera className="w-8 h-8" />
                          </div>
                          <p className="text-sm font-bold text-slate-800">
                            ลากและวางรูปภาพที่นี่ หรือคลิกเพื่ออัปโหลด
                          </p>
                          <p className="text-xs text-slate-400 mt-1">
                            รองรับไฟล์ภาพ JPEG, PNG ขนาดไม่เกิน 10MB
                          </p>
                        </div>
                      ) : (
                        <div className="relative border border-slate-200 rounded-3xl p-3 bg-slate-50">
                          <div className="aspect-video w-full rounded-2xl overflow-hidden bg-slate-200 relative group">
                            <img
                              src={photoPreview}
                              alt="Inspection preview"
                              className="w-full h-full object-cover"
                              referrerPolicy="no-referrer"
                            />
                            {/* Overlay panel info */}
                            <div className="absolute bottom-0 inset-x-0 p-4 bg-gradient-to-t from-black/80 via-black/40 to-transparent text-white flex justify-between items-center">
                              <div className="text-xs truncate max-w-[70%]">
                                <p className="font-bold truncate">{photo?.name}</p>
                                <p className="opacity-80">{(photo!.size / (1024 * 1024)).toFixed(2)} MB</p>
                              </div>
                              <button
                                type="button"
                                onClick={handleRemovePhoto}
                                className="bg-rose-600/90 hover:bg-rose-700 text-white p-2 rounded-xl text-xs font-bold transition-all"
                              >
                                ลบรูปถ่ายออก
                              </button>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Notes / Details */}
                    <div>
                      <label className="block text-sm font-semibold text-slate-700 mb-2">
                        รายละเอียดการตรวจสอบเพิ่มเติม (ถ้ามี)
                      </label>
                      <textarea
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        rows={4}
                        placeholder="ระบุรายละเอียดเพิ่มเติม หรือข้อจำกัดที่ตรวจพบหน้างาน..."
                        className="block w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-2xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 transition-all placeholder:text-slate-400 text-slate-900 font-medium"
                      />
                    </div>

                    {/* Submit Button */}
                    <div className="pt-2">
                      <button
                        type="submit"
                        disabled={submitting || !config?.configured}
                        className="w-full py-4 px-6 bg-gradient-to-r from-amber-500 to-amber-600 text-white font-bold rounded-2xl shadow-lg shadow-amber-500/20 hover:from-amber-600 hover:to-amber-700 focus:outline-none focus:ring-2 focus:ring-amber-500/50 disabled:opacity-50 disabled:cursor-not-allowed transition-all flex items-center justify-center gap-2 text-base"
                      >
                        {submitting ? (
                          <>
                            <Loader2 className="w-5 h-5 animate-spin" />
                            กำลังส่งข้อมูลรายงานและอัปโหลดรูปภาพ...
                          </>
                        ) : (
                          <>
                            <Plus className="w-5 h-5" />
                            บันทึกรายงานไปยัง Google Sheets & Drive
                          </>
                        )}
                      </button>
                      {!config?.configured && (
                        <p className="text-xs text-rose-600 mt-2 text-center font-semibold">
                          *กรุณาตั้งค่า Google Credentials เพื่อปลดล็อคการบันทึกข้อมูล
                        </p>
                      )}
                    </div>

                  </form>
                </div>
              </div>

              {/* Sidebar Quick-Info Section */}
              <div className="space-y-6">
                
                {/* Visual Statistics Card / Info */}
                <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-6">
                  <h3 className="font-bold text-slate-900 text-base mb-4 flex items-center gap-2">
                    <Database className="w-5 h-5 text-amber-500" /> แหล่งบันทึกข้อมูลภายนอก (Data Destinations)
                  </h3>
                  
                  <div className="space-y-4">
                    {/* Google Sheet Destination link */}
                    <div className="p-4 bg-emerald-50/50 border border-emerald-100 rounded-2xl">
                      <div className="flex items-center gap-3">
                        <div className="p-2 bg-emerald-100 text-emerald-800 rounded-xl">
                          <FileSpreadsheet className="w-5 h-5" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <h4 className="font-bold text-emerald-950 text-sm">Google Sheets Target</h4>
                          <p className="text-xs text-emerald-700/80 truncate">1QufchI4bB-oXu4GbrxneOy26PudCJ-0Sbxzq1yeB57E</p>
                        </div>
                      </div>
                      <a
                        href="https://docs.google.com/spreadsheets/d/1QufchI4bB-oXu4GbrxneOy26PudCJ-0Sbxzq1yeB57E/edit?gid=0#gid=0"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-3 w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 bg-white hover:bg-emerald-50 text-emerald-700 text-xs font-bold rounded-xl border border-emerald-200 transition-all"
                      >
                        เปิดแผ่นงานจริง (Spreadsheet)
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>

                    {/* Google Drive Folder destination link */}
                    <div className="p-4 bg-sky-50/50 border border-sky-100 rounded-2xl">
                      <div className="flex items-center gap-3">
                        <div className="p-2 bg-sky-100 text-sky-800 rounded-xl">
                          <HardDrive className="w-5 h-5" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <h4 className="font-bold text-sky-950 text-sm">Google Drive Folder</h4>
                          <p className="text-xs text-sky-700/80 truncate">1qNJ6QACuWs316YVm2updjXiMZ_9gmavi</p>
                        </div>
                      </div>
                      <a
                        href="https://drive.google.com/drive/folders/1qNJ6QACuWs316YVm2updjXiMZ_9gmavi"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-3 w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 bg-white hover:bg-sky-50 text-sky-700 text-xs font-bold rounded-xl border border-sky-200 transition-all"
                      >
                        เปิดโฟลเดอร์รูปภาพ (Drive)
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  </div>
                </div>

                {/* Dashboard summary widget */}
                <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-6">
                  <div className="flex justify-between items-center mb-4">
                    <h3 className="font-bold text-slate-900 text-base">สรุปผลการตรวจสอบล่าสุด</h3>
                    <button
                      onClick={fetchHistory}
                      className="p-1.5 hover:bg-slate-100 rounded-lg text-slate-500 transition-all"
                    >
                      <RefreshCw className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="p-3 bg-emerald-50 rounded-2xl border border-emerald-100">
                      <p className="text-2xl font-bold text-emerald-600">
                        {history.filter((h) => h.status === "Normal").length}
                      </p>
                      <p className="text-[10px] font-bold text-emerald-800">ปกติ</p>
                    </div>
                    <div className="p-3 bg-amber-50 rounded-2xl border border-amber-100">
                      <p className="text-2xl font-bold text-amber-600">
                        {history.filter((h) => h.status === "Warning").length}
                      </p>
                      <p className="text-[10px] font-bold text-amber-800 font-sans">เฝ้าระวัง</p>
                    </div>
                    <div className="p-3 bg-rose-50 rounded-2xl border border-rose-100">
                      <p className="text-2xl font-bold text-rose-600">
                        {history.filter((h) => h.status === "Critical").length}
                      </p>
                      <p className="text-[10px] font-bold text-rose-800">ชำรุด</p>
                    </div>
                  </div>

                  {/* Tiny recent list */}
                  <div className="mt-4 space-y-2.5">
                    <p className="text-xs font-semibold text-slate-500 border-b pb-1.5">ประวัติ 3 รายการหลังสุด</p>
                    {history.slice(0, 3).map((item) => (
                      <div key={item.id || item.rowNum} className="flex justify-between items-start text-xs border-b border-slate-100 pb-2 last:border-0 last:pb-0">
                        <div className="min-w-0">
                          <p className="font-bold text-slate-900 truncate">หม้อแปลง: {item.transformerId}</p>
                          <p className="text-slate-400 mt-0.5">{item.dateTime}</p>
                        </div>
                        <div>
                          {item.status === "Normal" && <span className="text-emerald-600 font-bold">ปกติ</span>}
                          {item.status === "Warning" && <span className="text-amber-600 font-bold">เฝ้าระวัง</span>}
                          {item.status === "Critical" && <span className="text-rose-600 font-bold">ชำรุด</span>}
                        </div>
                      </div>
                    ))}
                    {history.length === 0 && (
                      <p className="text-xs text-slate-400 italic text-center py-2">ไม่มีประวัติการส่ง</p>
                    )}
                  </div>
                </div>

              </div>
            </>
          )}

          {/* TAB 2: INSPECTION LIST */}
          {activeTab === "history" && (
            <div className="lg:col-span-3">
              <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-6 sm:p-8">
                
                {/* Header with quick refresh button */}
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
                  <div>
                    <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
                      <FileSpreadsheet className="w-5 h-5 text-amber-500" />
                      ประวัติผลการตรวจสอบทั้งหมดในระบบ
                    </h2>
                    <p className="text-xs text-slate-500 mt-1">
                      ดึงพิกัดและรูปถ่ายจาก Google Sheets (แคช 15 วินาทีเพื่อจำกัดการใช้งาน Quota)
                    </p>
                  </div>
                  
                  <button
                    onClick={fetchHistory}
                    disabled={loadingHistory}
                    className="inline-flex items-center gap-2 px-4 py-2 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 text-slate-700 font-semibold text-sm rounded-xl transition-all"
                  >
                    {loadingHistory ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <RefreshCw className="w-4 h-4" />
                    )}
                    ดึงข้อมูลล่าสุด
                  </button>
                </div>

                {/* Submissions Cards */}
                {loadingHistory && history.length === 0 ? (
                  <div className="py-12 flex flex-col items-center justify-center text-slate-400">
                    <Loader2 className="w-8 h-8 animate-spin text-amber-500 mb-2" />
                    <p className="text-sm">กำลังเชื่อมต่อฐานข้อมูล Google Sheets...</p>
                  </div>
                ) : history.length === 0 ? (
                  <div className="py-12 border-2 border-dashed border-slate-200 rounded-3xl text-center text-slate-400 flex flex-col items-center justify-center">
                    <ImageIcon className="w-12 h-12 text-slate-300 mb-3" />
                    <p className="font-bold text-slate-700">ยังไม่มีรายงานการตรวจสอบถูกบันทึกไว้</p>
                    <p className="text-xs mt-1">กรอกฟอร์มเพื่อเพิ่มข้อมูลรายงานผลการตรวจสอบเป็นรายการแรก</p>
                    <button
                      onClick={() => setActiveTab("form")}
                      className="mt-4 bg-amber-500 hover:bg-amber-600 text-white font-bold text-xs px-4 py-2 rounded-xl shadow-sm transition-all"
                    >
                      กรอกรายงานตอนนี้
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
                    {history.map((item) => (
                      <motion.div
                        key={item.id || item.rowNum}
                        initial={{ opacity: 0, scale: 0.98 }}
                        animate={{ opacity: 1, scale: 1 }}
                        className="border border-slate-100 bg-slate-50/50 rounded-2xl overflow-hidden hover:border-amber-500/30 transition-all flex flex-col justify-between"
                      >
                        {/* Upper image block */}
                        <div className="aspect-[4/3] relative bg-slate-200 overflow-hidden group">
                          {item.imageUrl ? (
                            <img
                              src={item.imageUrl}
                              alt={`Transformer ${item.transformerId}`}
                              className="w-full h-full object-cover transition-all duration-300 group-hover:scale-105"
                              referrerPolicy="no-referrer"
                              onError={(e) => {
                                // Fallback image if drive requires authorization / blocks loading
                                (e.target as HTMLImageElement).src = "https://images.unsplash.com/photo-1621905251189-08b45d6a269e?q=80&w=600&auto=format&fit=crop";
                              }}
                            />
                          ) : (
                            <div className="w-full h-full flex flex-col items-center justify-center text-slate-400">
                              <ImageIcon className="w-8 h-8 opacity-40 mb-1" />
                              <span className="text-xs">ไม่มีรูปภาพประกอบ</span>
                            </div>
                          )}
                          <div className="absolute top-3 left-3">
                            {getStatusBadge(item.status)}
                          </div>
                          
                          {/* Submission ID Badge */}
                          <div className="absolute bottom-3 right-3 bg-black/75 backdrop-blur-md text-white font-mono font-bold text-[10px] px-2 py-1 rounded-md">
                            {item.id || `ROW-${item.rowNum}`}
                          </div>
                        </div>

                        {/* Content block */}
                        <div className="p-5 flex-1 flex flex-col justify-between">
                          <div className="space-y-3">
                            <div className="flex justify-between items-start">
                              <h3 className="font-extrabold text-slate-950 text-base flex items-center gap-1.5">
                                <Zap className="w-4 h-4 text-amber-500" />
                                {item.transformerId}
                              </h3>
                              <span className="text-[10px] font-semibold text-slate-400 flex items-center gap-1">
                                <Clock className="w-3.5 h-3.5" />
                                {item.dateTime}
                              </span>
                            </div>

                            {item.notes && (
                              <p className="text-xs text-slate-600 line-clamp-2 bg-white p-2.5 rounded-xl border border-slate-100 italic">
                                "{item.notes}"
                              </p>
                            )}

                            {/* Location Display */}
                            <div className="flex items-center gap-1.5 text-xs text-slate-500 font-medium">
                              <MapPin className="w-3.5 h-3.5 text-rose-500" />
                              <span>พิกัด: {item.location}</span>
                            </div>
                          </div>

                          {/* Footer Links */}
                          <div className="mt-4 pt-4 border-t border-slate-100 flex gap-2">
                            {item.imageUrl && (
                              <a
                                href={item.imageUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 bg-white hover:bg-amber-50 text-amber-600 text-xs font-bold rounded-xl border border-amber-200 transition-all"
                              >
                                ดูภาพถ่ายจริงบน Drive
                                <ExternalLink className="w-3.5 h-3.5" />
                              </a>
                            )}
                            <a
                              href={`https://www.google.com/maps/search/?api=1&query=${item.location}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center justify-center p-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl transition-all"
                              title="ดูพิกัดบน Google Maps"
                            >
                              <MapPin className="w-4 h-4" />
                            </a>
                          </div>

                        </div>
                      </motion.div>
                    ))}
                  </div>
                )}

              </div>
            </div>
          )}

        </div>

      </div>

      {/* App Footer */}
      <footer className="bg-slate-900 text-slate-400 py-10 mt-16 border-t border-slate-800">
        <div className="max-w-7xl mx-auto px-4 text-center space-y-3">
          <p className="text-sm font-semibold">
            ระบบบันทึกรายงานการตรวจสอบหม้อแปลงไฟฟ้า (Transformer Inspection Engine)
          </p>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            บันทึกข้อมูลแบบเรียลไทม์ไปยัง Google Sheets ID <code className="bg-slate-800/80 p-0.5 rounded text-slate-300">1QufchI4bB-oXu4GbrxneOy26PudCJ-0Sbxzq1yeB57E</code> และแกลลอรีรูปภาพบน Google Drive Folder ID <code className="bg-slate-800/80 p-0.5 rounded text-slate-300">1qNJ6QACuWs316YVm2updjXiMZ_9gmavi</code>
          </p>
          <div className="pt-2 text-[10px] text-slate-600">
            &copy; 2026 AI Studio Transformer Inspection App. All rights reserved.
          </div>
        </div>
      </footer>
    </div>
  );
}

// Inline fallback icon for Settings to avoid compiling issues with missing icons
function SettingsIcon({ className }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.1a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}
