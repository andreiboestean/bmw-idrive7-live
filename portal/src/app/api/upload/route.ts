import { NextResponse } from "next/server";
import { writeFile, mkdir } from "fs/promises";
import fs from "fs";
import path from "path";

function getUploadDir(): string {
  if (process.env.UPLOAD_DIR) {
    return process.env.UPLOAD_DIR;
  }
  if (fs.existsSync("/data")) {
    return "/data/uploads";
  }
  return path.join(process.cwd(), "public", "uploads");
}

export async function POST(request: Request) {
  try {
    const formData = await request.formData();
    const file = formData.get("file") as File | null;

    if (!file) {
      return NextResponse.json(
        { success: false, error: "Niciun fișier nu a fost selectat." },
        { status: 400 }
      );
    }

    // Limit to 25MB
    const MAX_SIZE = 25 * 1024 * 1024;
    if (file.size > MAX_SIZE) {
      return NextResponse.json(
        { success: false, error: "Fișierul depășește limita de 25 MB." },
        { status: 400 }
      );
    }

    const uploadDir = getUploadDir();
    await mkdir(uploadDir, { recursive: true });

    const bytes = await file.arrayBuffer();
    const buffer = Buffer.from(bytes);

    const originalName = file.name || "factura_service.pdf";
    const ALLOWED_EXTENSIONS = new Set([".pdf", ".jpg", ".jpeg", ".png", ".webp", ".gif", ".heic", ".heif"]);
    const ext = path.extname(originalName).toLowerCase() || ".pdf";
    if (!ALLOWED_EXTENSIONS.has(ext)) {
      return NextResponse.json(
        { success: false, error: `Tip de fișier nepermis (${ext}). Permise: PDF, JPG, PNG, WEBP, GIF, HEIC.` },
        { status: 400 }
      );
    }
    const baseName = path
      .basename(originalName, ext)
      .replace(/[^a-zA-Z0-9_-]/g, "_")
      .slice(0, 30);
    const uniqueFileName = `service_${Date.now()}_${baseName}${ext}`;
    const destinationPath = path.join(uploadDir, uniqueFileName);

    await writeFile(destinationPath, buffer);

    const publicUrl = `/api/uploads/${uniqueFileName}`;

    return NextResponse.json({
      success: true,
      url: publicUrl,
      fileName: uniqueFileName,
      originalName: file.name,
      size: file.size,
    });
  } catch (error: any) {
    console.error("Upload error:", error);
    return NextResponse.json(
      { success: false, error: error.message || "Eroare la salvarea fișierului pe server." },
      { status: 500 }
    );
  }
}
