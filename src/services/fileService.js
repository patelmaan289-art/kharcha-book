import { Capacitor } from "@capacitor/core";
import { Filesystem, Directory, Encoding } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";

/**
 * Downloads a Blob in standard web browsers
 */
export function downloadWebBlob(blob, filename) {
  try {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => {
      try {
        URL.revokeObjectURL(url);
      } catch {}
    }, 1500);
    return true;
  } catch (err) {
    console.error("Web blob download failed:", err);
    return false;
  }
}

/**
 * Saves a file to the native device storage and cache, returning its content URI
 */
export async function saveNativeFile({ filename, data, isBase64 = false, encoding = Encoding.UTF8 }) {
  if (!Capacitor.isNativePlatform()) {
    throw new Error("saveNativeFile is only supported on native platforms");
  }

  // 1. Save to Cache directory (used for FileProvider content URI sharing)
  await Filesystem.writeFile({
    path: filename,
    data: data,
    directory: Directory.Cache,
    encoding: isBase64 ? undefined : encoding,
    recursive: true
  });

  const cacheResult = await Filesystem.getUri({
    path: filename,
    directory: Directory.Cache
  });

  // 2. Also save to Documents directory for persistent local record
  try {
    await Filesystem.writeFile({
      path: filename,
      data: data,
      directory: Directory.Documents,
      encoding: isBase64 ? undefined : encoding,
      recursive: true
    });
  } catch (docErr) {
    console.warn("Could not write copy to Documents directory:", docErr);
  }

  return cacheResult.uri;
}

/**
 * Opens native Android share sheet for a file URI
 */
export async function shareNativeFile({ filename, fileUri, title, text, dialogTitle }) {
  if (!Capacitor.isNativePlatform()) return false;

  try {
    await Share.share({
      title: title || filename,
      text: text,
      url: fileUri,
      dialogTitle: dialogTitle || "Save or Share File"
    });
    return true;
  } catch (err) {
    // If the user cancelled the share dialog, do not treat as an error
    const msg = (err?.message || "").toLowerCase();
    if (msg.includes("canceled") || msg.includes("cancelled") || msg.includes("dismissed")) {
      return true;
    }
    console.warn("Native share warning:", err);
    return false;
  }
}

/**
 * Universal export function that works offline on both Android (Capacitor) and Web browsers
 */
export async function exportAndSaveFile({
  filename,
  textData,
  base64Data,
  mimeType,
  dialogTitle,
  shareText
}) {
  const isNative = Capacitor.isNativePlatform();

  if (isNative) {
    const isBase64 = Boolean(base64Data);
    const dataToWrite = isBase64 ? base64Data : textData;

    const fileUri = await saveNativeFile({
      filename,
      data: dataToWrite,
      isBase64
    });

    await shareNativeFile({
      filename,
      fileUri,
      title: filename,
      text: shareText,
      dialogTitle: dialogTitle || `Save or Share ${filename}`
    });

    return { success: true, uri: fileUri, platform: "android" };
  } else {
    // Web browser fallback
    let blob;
    if (base64Data) {
      const byteCharacters = atob(base64Data);
      const byteNumbers = new Array(byteCharacters.length);
      for (let i = 0; i < byteCharacters.length; i++) {
        byteNumbers[i] = byteCharacters.charCodeAt(i);
      }
      const byteArray = new Uint8Array(byteNumbers);
      blob = new Blob([byteArray], { type: mimeType || "application/octet-stream" });
    } else {
      blob = new Blob([textData], { type: mimeType || "text/plain;charset=utf-8;" });
    }

    const downloaded = downloadWebBlob(blob, filename);
    return { success: downloaded, platform: "web" };
  }
}

/**
 * Safely reads a selected file as clean text, stripping UTF-8 BOM if present
 */
export function readTextFile(file) {
  return new Promise((resolve, reject) => {
    if (!file) {
      reject(new Error("No file selected"));
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      try {
        let content = reader.result;
        if (typeof content !== "string") {
          content = new TextDecoder("utf-8").decode(content);
        }
        // Remove UTF-8 BOM
        content = content.replace(/^\uFEFF/, "").trim();
        resolve(content);
      } catch (err) {
        reject(err);
      }
    };
    reader.onerror = () => reject(new Error("Failed to read file"));
    reader.readAsText(file);
  });
}
