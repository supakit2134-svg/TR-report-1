import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import cors from "cors";
import multer from "multer";
import { z } from "zod";
import { google } from "googleapis";
import { Readable } from "stream";
import dotenv from "dotenv";
import fs from "fs";

dotenv.config();

const app = express();
const PORT = 3000;

// Create uploads directory synchronously on server start for local fallbacks
const UPLOADS_DIR = path.join(process.cwd(), "uploads");
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

// Enable CORS and JSON body parser
app.use(cors());
app.use(express.json());

// Serve local uploads statically
app.use("/uploads", express.static(UPLOADS_DIR));

// Set up Multer for handling file uploads (in-memory storage for Cloud Run/Container safety)
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 10 * 1024 * 1024, // Limit file size to 10MB
  },
});

const SHEET_ID = "1QufchI4bB-oXu4GbrxneOy26PudCJ-0Sbxzq1yeB57E";
const DRIVE_FOLDER_ID = "1qNJ6QACuWs316YVm2updjXiMZ_9gmavi";

// Input validation schema using Zod
const inspectionSchema = z.object({
  transformerId: z.string().min(1, "กรุณากรอกหมายเลขหม้อแปลง"),
  dateTime: z.string().min(1, "กรุณาเลือกวันและเวลาในการตรวจสอบ"),
  status: z.enum(["Normal", "Warning", "Critical"]),
  notes: z.string().optional(),
  latitude: z.string().min(1, "กรุณาระบุพิกัดละติจูด"),
  longitude: z.string().min(1, "กรุณาระบุพิกัดลองจิจูด"),
});

// Helper for Google JWT Auth
function cleanPrivateKey(key: string): string {
  let cleaned = key.trim();
  
  // Remove surrounding quotes if any
  while ((cleaned.startsWith('"') && cleaned.endsWith('"')) || (cleaned.startsWith("'") && cleaned.endsWith("'"))) {
    cleaned = cleaned.slice(1, -1).trim();
  }

  // Replace literal '\n' characters with actual newlines
  cleaned = cleaned.replace(/\\n/g, "\n");
  cleaned = cleaned.replace(/\\r/g, "\r");

  // Normalize all newline variations to single newlines
  cleaned = cleaned.replace(/\r\n/g, "\n").replace(/\r/g, "\n");

  const beginHeader = "-----BEGIN PRIVATE KEY-----";
  const endHeader = "-----END PRIVATE KEY-----";

  let base64Part = cleaned;
  
  if (base64Part.includes(beginHeader)) {
    base64Part = base64Part.replace(beginHeader, "");
  }
  if (base64Part.includes(endHeader)) {
    base64Part = base64Part.replace(endHeader, "");
  }

  // Remove any whitespace, newlines, tabs, and backslashes to isolate raw base64
  base64Part = base64Part.replace(/[\s\r\n\t\\]/g, "");

  // Reconstruct with exactly 64 characters per line
  const lines: string[] = [];
  for (let i = 0; i < base64Part.length; i += 64) {
    lines.push(base64Part.slice(i, i + 64));
  }

  return `${beginHeader}\n${lines.join("\n")}\n${endHeader}`;
}

// Helper for Google JWT Auth
function getGoogleAuth() {
  let email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL?.trim() || "";
  let key = process.env.GOOGLE_PRIVATE_KEY?.trim() || "";

  // Check if either of the env variables is actually the full service account JSON
  if (email.startsWith("{") && email.endsWith("}")) {
    try {
      const parsed = JSON.parse(email);
      if (parsed.client_email) email = parsed.client_email;
      if (parsed.private_key) key = parsed.private_key;
    } catch (e) {
      console.error("Failed to parse GOOGLE_SERVICE_ACCOUNT_EMAIL as JSON", e);
    }
  }

  if (key.startsWith("{") && key.endsWith("}")) {
    try {
      const parsed = JSON.parse(key);
      if (parsed.client_email && !email) email = parsed.client_email;
      if (parsed.private_key) key = parsed.private_key;
    } catch (e) {
      console.error("Failed to parse GOOGLE_PRIVATE_KEY as JSON", e);
    }
  }

  if (!email || !key) {
    throw new Error(
      "Google Service Account credentials (GOOGLE_SERVICE_ACCOUNT_EMAIL and GOOGLE_PRIVATE_KEY) are not configured."
    );
  }

  const cleanedKey = cleanPrivateKey(key);

  console.log("--- GOOGLE PRIVATE KEY DIAGNOSTICS (SAFE) ---");
  console.log(`Original Email: ${email}`);
  console.log(`Original Key Length: ${key.length} chars`);
  console.log(`Cleaned Key Length: ${cleanedKey.length} chars`);
  console.log(`Has BEGIN Header: ${cleanedKey.includes("-----BEGIN PRIVATE KEY-----")}`);
  console.log(`Has END Footer: ${cleanedKey.includes("-----END PRIVATE KEY-----")}`);
  console.log(`First 30 parsed chars: ${cleanedKey.slice(0, 30)}`);
  console.log(`Last 30 parsed chars: ${cleanedKey.slice(-30)}`);
  console.log("---------------------------------------------");

  return new google.auth.JWT({
    email,
    key: cleanedKey,
    scopes: [
      "https://www.googleapis.com/auth/spreadsheets",
      "https://www.googleapis.com/auth/drive",
    ],
  });
}

// Resilient request executor with Exponential Backoff & Retry
async function withRetry<T>(fn: () => Promise<T>, retries = 3, delay = 1000): Promise<T> {
  try {
    return await fn();
  } catch (error: any) {
    const status = error.status || error.code || (error.response && error.response.status);
    const isRetryable =
      status === 429 ||
      status === 503 ||
      error.message?.includes("429") ||
      error.message?.includes("503");

    if (retries > 0 && isRetryable) {
      console.warn(
        `Google API returned retryable error (${status}). Retrying in ${delay}ms... (Retries left: ${retries})`
      );
      await new Promise((resolve) => setTimeout(resolve, delay));
      return withRetry(fn, retries - 1, delay * 2);
    }
    throw error;
  }
}

// Ensure Headers in Google Sheets
async function ensureHeaders(auth: any) {
  const sheets = google.sheets({ version: "v4", auth });
  try {
    const res = await sheets.spreadsheets.values.get({
      spreadsheetId: SHEET_ID,
      range: "A1:H1",
    });
    if (!res.data.values || res.data.values.length === 0) {
      await sheets.spreadsheets.values.update({
        spreadsheetId: SHEET_ID,
        range: "A1:H1",
        valueInputOption: "USER_ENTERED",
        requestBody: {
          values: [
            [
              "ID / รหัสบันทึก",
              "หมายเลขหม้อแปลง",
              "วันและเวลาที่ตรวจสอบ",
              "ผลการตรวจสอบ",
              "รายละเอียดเพิ่มเติม",
              "พิกัดตำแหน่ง (Lat, Lng)",
              "ลิงก์รูปถ่าย (Google Drive)",
              "เวลาที่บันทึกเข้าระบบ",
            ],
          ],
        },
      });
      console.log("Sheet empty. Created default headers.");
    }
  } catch (err: any) {
    console.log("Notice: Sheets header verification skipped or handled. Details:", err.message || err);
  }
}

// Upload file to Google Drive
async function uploadToDrive(auth: any, file: Express.Multer.File, filename: string) {
  const drive = google.drive({ version: "v3", auth });

  const fileMetadata = {
    name: filename,
    parents: [DRIVE_FOLDER_ID],
  };

  const media = {
    mimeType: file.mimetype,
    body: Readable.from(file.buffer),
  };

  // Upload file
  const response = await withRetry(() =>
    drive.files.create({
      requestBody: fileMetadata,
      media: media,
      fields: "id, name, webViewLink, webContentLink",
    })
  );

  // Set permission to anyone with link (viewer role)
  try {
    await withRetry(() =>
      drive.permissions.create({
        fileId: response.data.id!,
        requestBody: {
          role: "reader",
          type: "anyone",
        },
      })
    );
  } catch (err: any) {
    console.log("Notice: Unable to set public viewer role on Google Drive file, continuing...", err.message || err);
  }

  return response.data;
}

// In-Memory cache for read requests (Cost & Rate limit optimization)
let inspectionsCache: { data: any[]; timestamp: number } | null = null;
const CACHE_TTL_MS = 15000; // Cache valid for 15 seconds

// API Endpoint to check Google API Configuration status
app.get("/api/config-status", (req, res) => {
  const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
  const key = process.env.GOOGLE_PRIVATE_KEY;

  res.json({
    configured: !!(email && key),
    email: email || null,
    sheetId: SHEET_ID,
    driveFolderId: DRIVE_FOLDER_ID,
  });
});

// GET inspections with caching
app.get("/api/inspections", async (req, res) => {
  try {
    const now = Date.now();
    if (inspectionsCache && now - inspectionsCache.timestamp < CACHE_TTL_MS) {
      return res.json({ success: true, source: "cache", data: inspectionsCache.data });
    }

    const auth = getGoogleAuth();
    await ensureHeaders(auth);

    const sheets = google.sheets({ version: "v4", auth });
    const response = await withRetry(() =>
      sheets.spreadsheets.values.get({
        spreadsheetId: SHEET_ID,
        range: "A2:H100", // Fetch up to 100 rows
      })
    );

    const rows = response.data.values || [];
    const data = rows
      .map((row, index) => ({
        rowNum: index + 2,
        id: row[0] || "",
        transformerId: row[1] || "",
        dateTime: row[2] || "",
        status: row[3] || "",
        notes: row[4] || "",
        location: row[5] || "",
        imageUrl: row[6] || "",
        createdAt: row[7] || "",
      }))
      .reverse(); // Newest first

    inspectionsCache = { data, timestamp: now };
    res.json({ success: true, source: "api", data });
  } catch (error: any) {
    console.error("Failed to read inspections:", error);
    if (inspectionsCache) {
      return res.json({ success: true, source: "stale_cache", data: inspectionsCache.data });
    }
    res.status(500).json({ error: "ไม่สามารถเรียกดูข้อมูลรายงานได้: " + error.message });
  }
});

// POST a new inspection report
app.post("/api/inspect", upload.single("photo"), async (req, res) => {
  try {
    // 1. Parse and validate standard form fields
    const parsed = inspectionSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: "ข้อมูลไม่ถูกต้อง",
        details: parsed.error.flatten().fieldErrors,
      });
    }

    const { transformerId, dateTime, status, notes, latitude, longitude } = parsed.data;

    // 2. Validate photo attachment
    if (!req.file) {
      return res.status(400).json({ error: "กรุณาแนบรูปถ่ายหน้างานจริง" });
    }

    // 3. Authenticate with Google
    const auth = getGoogleAuth();
    await ensureHeaders(auth);

    // 4. Save photo locally first as a bulletproof backup / fallback
    const timestamp = Date.now();
    const cleanTransformerId = transformerId.replace(/[^a-zA-Z0-9_-]/g, "");
    const fileExtension = req.file.originalname.split(".").pop() || "jpg";
    const driveFilename = `Inspection_${cleanTransformerId}_${timestamp}.${fileExtension}`;

    // Write file to local uploads directory
    const localFilePath = path.join(UPLOADS_DIR, driveFilename);
    fs.writeFileSync(localFilePath, req.file.buffer);

    // Build local URL dynamically based on host header
    const host = req.get("host");
    const proto = req.headers["x-forwarded-proto"] || req.protocol;
    const localUrl = `${proto}://${host}/uploads/${driveFilename}`;
    console.log(`Saved file locally as backup: ${localUrl}`);

    let driveLink = localUrl;
    let uploadedToDrive = false;

    // Try uploading to Google Drive
    try {
      console.log(`Uploading file ${driveFilename} to Google Drive...`);
      const driveFile = await uploadToDrive(auth, req.file, driveFilename);
      if (driveFile && (driveFile.webViewLink || driveFile.webContentLink)) {
        driveLink = driveFile.webViewLink || driveFile.webContentLink || "";
        uploadedToDrive = true;
        console.log(`Uploaded successfully to Google Drive: ${driveLink}`);
      }
    } catch (driveError: any) {
      console.log("--- Google Drive upload fallback activated ---");
      const isQuotaError = driveError.message?.includes("storage quota") || driveError.message?.includes("quota");
      if (isQuotaError) {
        console.log(
          "Notice: Google Service Account has no storage quota on Google Drive. " +
          "Standard behavior for modern Google Service Accounts. " +
          "Proceeding with high-availability local server storage fallback as configured."
        );
      } else {
        console.log("Details:", driveError.message || driveError);
      }
      console.log(`Using fallback local URL: ${localUrl}`);
      console.log("----------------------------------------------");
    }

    // 5. Save report data to Google Sheets
    const submissionId = `TX-REC-${timestamp.toString().slice(-6)}`;
    const locationString = `${latitude}, ${longitude}`;
    const serverTimestamp = new Date().toLocaleString("th-TH", { timeZone: "Asia/Bangkok" });

    const newRow = [
      submissionId,
      transformerId,
      dateTime,
      status,
      notes || "",
      locationString,
      driveLink,
      serverTimestamp,
    ];

    console.log("Appending data to Google Sheet...");
    const sheets = google.sheets({ version: "v4", auth });
    await withRetry(() =>
      sheets.spreadsheets.values.append({
        spreadsheetId: SHEET_ID,
        range: "A2",
        valueInputOption: "USER_ENTERED",
        requestBody: {
          values: [newRow],
        },
      })
    );

    // Clear cached list read since we just added a new entry
    inspectionsCache = null;

    res.json({
      success: true,
      message: "บันทึกข้อมูลรายงานการตรวจสอบสำเร็จ",
      data: {
        id: submissionId,
        transformerId,
        imageUrl: driveLink,
      },
    });
  } catch (error: any) {
    console.error("Submission failed:", error);
    res.status(500).json({
      error: "เกิดข้อผิดพลาดในการบันทึกข้อมูล: " + error.message,
    });
  }
});

// Fallback for unmatched API routes to prevent them from falling through to Vite's SPA index.html handler
app.use("/api", (req, res) => {
  res.status(404).json({
    success: false,
    error: `ไม่พบ API endpoint: ${req.method} /api${req.path}`,
  });
});

// Global Error Handler to catch any unhandled middleware errors (e.g. Multer) and return clean JSON
app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
  console.error("Global express error:", err);
  res.status(err.status || err.statusCode || 500).json({
    success: false,
    error: err.message || "เกิดข้อผิดพลาดภายในเซิร์ฟเวอร์",
  });
});

// Serve frontend assets and hook up Vite Dev Server Middleware
async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server is running on http://localhost:${PORT}`);
  });
}

startServer();
