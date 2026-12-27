import { NextResponse } from "next/server";
import { readFile } from "fs/promises";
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

const MIME_MAP: Record<string, string> = {
  ".pdf": "application/pdf",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".heic": "image/heic",
  ".heif": "image/heif",
};

export async function GET(
  request: Request,
  { params }: { params: { filename: string } }
) {
  try {
    const rawFilename = params.filename;
    if (!rawFilename) {
      return NextResponse.json({ error: "Nume fișier lipsă" }, { status: 400 });
    }

    // Security: strict canonical containment check against path traversal
    const safeFilename = path.basename(rawFilename).replace(/[^a-zA-Z0-9._-]/g, "");
    if (!safeFilename || safeFilename.startsWith(".")) {
      return NextResponse.json({ error: "Nume fișier invalid" }, { status: 400 });
    }
    const uploadDir = path.resolve(getUploadDir());
    const filePath = path.resolve(uploadDir, safeFilename);
    if (!filePath.startsWith(uploadDir + path.sep)) {
      return NextResponse.json({ error: "Acces interzis" }, { status: 403 });
    }

    if (!fs.existsSync(filePath)) {
      return NextResponse.json(
        { error: "Fișierul nu a fost găsit pe server." },
        { status: 404 }
      );
    }

    const fileBuffer = await readFile(filePath);
    const ext = path.extname(safeFilename).toLowerCase();
    const contentType = MIME_MAP[ext] || "application/octet-stream";

    const disposition = MIME_MAP[ext] ? "inline" : "attachment";
    return new NextResponse(fileBuffer, {
      headers: {
        "Content-Type": contentType,
        "Content-Disposition": `${disposition}; filename="${safeFilename}"`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, max-age=31536000, immutable",
      },
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error.message || "Eroare la citirea fișierului" },
      { status: 500 }
    );
  }
}
