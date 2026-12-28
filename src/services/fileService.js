import { Capacitor, registerPlugin } from "@capacitor/core";
import { Filesystem, Directory, Encoding } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";

const FileDownload = registerPlugin("FileDownload");

/**
 * Strips any data URI prefix (including jsPDF's ";filename=generated.pdf;base64,")
 * and whitespace so native/JS base64 decoders receive pure base64 content.
 */
export function cleanBase64Data(raw) {
  let clean = String(raw ?? "").trim();
  const commaIdx = clean.indexOf(",");
  if (/^data:/i.test(clean) && commaIdx !== -1) {
    clean = clean.slice(commaIdx + 1);
  } else {
    clean = clean.replace(/^data:[^,]*;base64,/i, "");
  }
  return clean.replace(/\s+/g, "").trim();
}

/**
 * Converts a base64 string to a valid Blob with the given MIME type
 */
export function createBlobFromBase64(base64Data, mimeType = "application/octet-stream") {
  try {
    const cleanBase64 = cleanBase64Data(base64Data);
    const byteCharacters = atob(cleanBase64);
    const byteNumbers = new Array(byteCharacters.length);
    for (let i = 0; i < byteCharacters.length; i++) {
      byteNumbers[i] = byteCharacters.charCodeAt(i);
    }
    const byteArray = new Uint8Array(byteNumbers);
    return new Blob([byteArray], { type: mimeType });
  } catch (err) {
    console.error("Failed to convert base64 to Blob:", err);
    return null;
  }
}

/**
 * Converts a base64 string to a valid application/pdf Blob
 */
export function createPDFBlobFromBase64(base64Data) {
  return createBlobFromBase64(base64Data, "application/pdf");
}

/**
 * Downloads a Blob in standard web browsers
 */
export function downloadWebBlob(blob, filename) {
  try {
    if (!blob) return false;
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename || "Financial-Statement.pdf";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => {
      try {
        URL.revokeObjectURL(url);
      } catch {}
    }, 2000);
    return true;
  } catch (err) {
    console.error("Web blob download failed:", err);
    return false;
  }
}

/**
 * Normalizes raw text or base64 payload before writing via Capacitor Filesystem
 */
function normalizeWriteData(data, isBase64 = true) {
  return isBase64 && typeof data === "string"
    ? cleanBase64Data(data)
    : String(data ?? "");
}

/**
 * Checks whether a native Share/Open error represents user dismissal
 */
function isShareCanceledError(err) {
  const msg = (err?.message || "").toLowerCase();
  return msg.includes("canceled") || msg.includes("cancelled") || msg.includes("dismissed") || msg.includes("abort");
}

/**
 * Saves a base64/text file ONLY to app Cache directory (no storage permission needed)
 */
async function saveToCacheOnly({ filename, data, isBase64 = true, encoding = Encoding.UTF8 }) {
  const cleanData = normalizeWriteData(data, isBase64);

  await Filesystem.writeFile({
    path: filename,
    data: cleanData,
    directory: Directory.Cache,
    recursive: true,
    ...(isBase64 ? {} : { encoding: encoding || Encoding.UTF8 })
  });

  const cacheResult = await Filesystem.getUri({
    path: filename,
    directory: Directory.Cache
  });

  return cacheResult.uri;
}

/**
 * Saves a copy to Directory.Documents, retrying once with a timestamp suffix
 * if Android 11+ scoped storage blocks overwriting an older install's file.
 */
async function writeToDocumentsWithRetry({ filename, data, isBase64 = true, encoding = Encoding.UTF8 }) {
  const cleanData = normalizeWriteData(data, isBase64);
  const baseOptions = {
    data: cleanData,
    directory: Directory.Documents,
    recursive: true,
    ...(isBase64 ? {} : { encoding: encoding || Encoding.UTF8 })
  };

  try {
    const docResult = await Filesystem.writeFile({ ...baseOptions, path: filename });
    return { docUri: docResult?.uri || null, savedFilename: filename, savedToDocuments: Boolean(docResult?.uri) };
  } catch (docErr) {
    console.warn("Direct Documents write failed, retrying unique filename:", docErr);
    try {
      const dotIdx = filename.lastIndexOf(".");
      const savedFilename = dotIdx > 0
        ? `${filename.slice(0, dotIdx)}-${Date.now()}${filename.slice(dotIdx)}`
        : `${filename}-${Date.now()}`;
      const docResult = await Filesystem.writeFile({ ...baseOptions, path: savedFilename });
      return { docUri: docResult?.uri || null, savedFilename, savedToDocuments: Boolean(docResult?.uri) };
    } catch (retryErr) {
      console.warn("Retry Documents write failed:", retryErr);
      return { docUri: null, savedFilename: filename, savedToDocuments: false };
    }
  }
}

/**
 * Saves a file to the native device storage (Cache & Documents)
 */
export async function saveNativeFile({ filename, data, isBase64 = true, encoding = Encoding.UTF8 }) {
  if (!Capacitor.isNativePlatform()) {
    throw new Error("saveNativeFile is only supported on native platforms");
  }

  const cacheUri = await saveToCacheOnly({ filename, data, isBase64, encoding });
  const { docUri, savedFilename, savedToDocuments } = await writeToDocumentsWithRetry({
    filename,
    data,
    isBase64,
    encoding
  });

  return {
    cacheUri,
    docUri: docUri || cacheUri,
    savedFilename,
    savedToDocuments
  };
}

/**
 * Universal function to Save / Download PDF on Web and Mobile
 */
export async function savePDFFile({ filename, base64Data, blob }) {
  const isNative = Capacitor.isNativePlatform();

  if (isNative) {
    try {
      const cleanBase64 = normalizeWriteData(base64Data, true);
      if (!cleanBase64) {
        return { success: false, platform: "android", error: "PDF data is empty." };
      }

      // 1. Primary path (Android 7–16): Save directly to phone Internal Storage → Downloads/
      let directError = null;
      try {
        const dlRes = await FileDownload.saveToDownloads({
          filename,
          data: cleanBase64,
          isBase64: true,
          mimeType: "application/pdf"
        });
        if (dlRes?.success) {
          const savedName = dlRes.savedFilename || filename;
          return {
            success: true,
            savedToDownloads: true,
            savedFilename: savedName,
            platform: "android",
            uri: dlRes.uri || null,
            message: `✓ Saved to Internal Storage → Downloads/${savedName}`
          };
        }
        directError = dlRes?.error || "Direct Downloads save did not succeed.";
      } catch (dlErr) {
        directError = dlErr?.message || "Direct Downloads save failed.";
        console.warn("MediaStore Downloads save failed, opening native Save dialog:", dlErr);
      }

      // 2. Fallback: Open native Android Save dialog (ACTION_CREATE_DOCUMENT) into Internal Storage.
      //    Never fall back to Share.share() here so Download always saves directly to device storage.
      try {
        const pickerRes = await FileDownload.saveWithPicker({
          filename,
          data: cleanBase64,
          isBase64: true,
          mimeType: "application/pdf"
        });
        if (pickerRes?.canceled) {
          return { success: true, canceled: true, platform: "android" };
        }
        if (pickerRes?.success) {
          const savedName = pickerRes.savedFilename || filename;
          return {
            success: true,
            savedToDownloads: true,
            savedFilename: savedName,
            platform: "android",
            uri: pickerRes.uri || null,
            message: `✓ Saved to Internal Storage: ${savedName}`
          };
        }
        return {
          success: false,
          platform: "android",
          error: pickerRes?.error || directError || "Unable to save PDF to device storage."
        };
      } catch (pickerErr) {
        return {
          success: false,
          platform: "android",
          error: pickerErr?.message || directError || "Unable to save PDF to device storage."
        };
      }
    } catch (err) {
      console.error("Native save failed:", err);
      return {
        success: false,
        platform: "android",
        error: err.message || "Unable to save file to device storage."
      };
    }
  } else {
    // Web browser download
    const pdfBlob = blob || createPDFBlobFromBase64(base64Data);
    if (!pdfBlob) {
      return { success: false, platform: "web", error: "Unable to create PDF file." };
    }
    const success = downloadWebBlob(pdfBlob, filename);
    return {
      success,
      platform: "web",
      message: success ? "✓ PDF downloaded successfully" : "Unable to download PDF."
    };
  }
}

/**
 * Universal function to Share PDF on Web and Mobile
 */
export async function sharePDFFile({ filename, base64Data, blob, title, text }) {
  const isNative = Capacitor.isNativePlatform();

  if (isNative) {
    try {
      const cleanBase64 = cleanBase64Data(base64Data);
      if (!cleanBase64) {
        return { success: false, platform: "android", error: "PDF data is empty." };
      }

      const cacheUri = await saveToCacheOnly({
        filename,
        data: cleanBase64,
        isBase64: true
      });

      const shareOptions = {
        title: title || filename,
        url: cacheUri,
        dialogTitle: "Share Financial Statement"
      };
      if (text) {
        shareOptions.text = text;
      }

      await Share.share(shareOptions);

      return { success: true, platform: "android", message: "PDF shared successfully!" };
    } catch (err) {
      const msg = (err?.message || "").toLowerCase();
      if (msg.includes("canceled") || msg.includes("cancelled") || msg.includes("dismissed")) {
        return { success: true, canceled: true, platform: "android" };
      }
      console.warn("Native share error:", err);
      return { success: false, platform: "android", error: err.message || "Unable to share PDF." };
    }
  } else {
    // Web Share API
    const pdfBlob = blob || createPDFBlobFromBase64(base64Data);
    if (!pdfBlob) {
      return { success: false, platform: "web", error: "Unable to create PDF file." };
    }

    try {
      const file = new File([pdfBlob], filename, { type: "application/pdf" });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        const sharePayload = {
          files: [file],
          title: title || filename
        };
        if (text) sharePayload.text = text;
        await navigator.share(sharePayload);
        return { success: true, platform: "web", message: "PDF shared successfully!" };
      }
    } catch (err) {
      const msg = (err?.message || "").toLowerCase();
      if (msg.includes("abort") || msg.includes("cancel")) {
        return { success: true, canceled: true, platform: "web" };
      }
      console.warn("Web share failed, falling back to download:", err);
    }

    // Fallback: download PDF and notify
    const downloaded = downloadWebBlob(pdfBlob, filename);
    return {
      success: downloaded,
      fallback: true,
      platform: "web",
      message: "Sharing is not supported on this browser. The PDF has been downloaded to your device."
    };
  }
}

/**
 * Universal function to Open PDF in Viewer
 */
export async function openPDFFile({ filename, base64Data, blobUrl, blob }) {
  const isNative = Capacitor.isNativePlatform();

  if (isNative) {
    try {
      const cleanBase64 = cleanBase64Data(base64Data);
      if (!cleanBase64) {
        return { success: false, platform: "android", error: "PDF data is empty." };
      }

      const cacheUri = await saveToCacheOnly({
        filename,
        data: cleanBase64,
        isBase64: true
      });

      await Share.share({
        title: filename,
        url: cacheUri,
        dialogTitle: "Open PDF with..."
      });

      return { success: true, platform: "android" };
    } catch (err) {
      const msg = (err?.message || "").toLowerCase();
      if (msg.includes("canceled") || msg.includes("cancelled") || msg.includes("dismissed")) {
        return { success: true, canceled: true, platform: "android" };
      }
      return { success: false, platform: "android", error: err.message || "Unable to open PDF." };
    }
  } else {
    // Web: open in new tab
    let url = blobUrl;
    if (!url) {
      const pdfBlob = blob || createPDFBlobFromBase64(base64Data);
      if (pdfBlob) {
        url = URL.createObjectURL(pdfBlob);
      }
    }

    if (url) {
      const win = window.open(url, "_blank");
      if (!win) {
        // Pop-up blocked, download instead
        const pdfBlob = blob || createPDFBlobFromBase64(base64Data);
        downloadWebBlob(pdfBlob, filename);
        return { success: true, platform: "web", message: "Pop-up blocked. PDF downloaded instead." };
      }
      return { success: true, platform: "web" };
    }

    return { success: false, platform: "web", error: "Unable to open PDF." };
  }
}

/**
 * Universal export function for backward compatibility (JSON/CSV/PDF exports)
 */
export async function exportAndSaveFile({
  filename,
  textData,
  base64Data,
  mimeType = "application/octet-stream",
  dialogTitle,
  shareText,
  text
}) {
  const isNative = Capacitor.isNativePlatform();

  if (isNative) {
    const isBase64 = Boolean(base64Data);
    const dataToWrite = isBase64 ? base64Data : textData;

    // 1. Try saving directly to public Downloads/Kharcha Book via MediaStore (Android 7–16)
    let savedToDownloads = false;
    let savedFilename = filename;
    let savedUri = null;
    try {
      const dlRes = await FileDownload.saveToDownloads({
        filename,
        data: normalizeWriteData(dataToWrite, isBase64),
        isBase64,
        mimeType
      });
      if (dlRes?.success) {
        savedToDownloads = true;
        savedFilename = dlRes.savedFilename || filename;
        savedUri = dlRes.uri || null;
      }
    } catch (dlErr) {
      console.warn("MediaStore saveToDownloads failed in exportAndSaveFile:", dlErr);
    }

    // 2. Also write to Cache so the native Share sheet can share/export the file directly
    const cacheUri = await saveToCacheOnly({
      filename,
      data: dataToWrite,
      isBase64,
      encoding: Encoding.UTF8
    });

    const finalShareText = shareText || text;
    let canceled = false;
    let shareError = null;
    try {
      const shareOptions = {
        title: filename,
        url: cacheUri,
        dialogTitle: dialogTitle || `Save or Share ${filename}`
      };
      // Only include text when non-empty so Android doesn't treat the intent as plain text
      if (finalShareText) {
        shareOptions.text = finalShareText;
      }
      await Share.share(shareOptions);
    } catch (shareErr) {
      if (isShareCanceledError(shareErr)) {
        canceled = true;
      } else {
        console.warn("Native share warning:", shareErr);
        shareError = shareErr?.message || "Unable to open share dialog.";
      }
    }

    if (!savedToDownloads && (canceled || shareError)) {
      return {
        success: false,
        uri: cacheUri,
        savedFilename,
        savedToDocuments: false,
        savedToDownloads: false,
        canceled,
        error: shareError,
        platform: "android"
      };
    }

    return {
      success: true,
      uri: savedUri || cacheUri,
      savedFilename,
      savedToDocuments: savedToDownloads,
      savedToDownloads,
      canceled,
      platform: "android"
    };
  } else {
    // Web browser fallback
    let blob;
    if (base64Data) {
      blob = createBlobFromBase64(base64Data, mimeType);
    } else {
      blob = new Blob([textData ?? ""], { type: mimeType });
    }

    const downloaded = downloadWebBlob(blob, filename);
    return { success: downloaded, platform: "web" };
  }
}

/**
 * Safely reads a selected file as clean text, stripping UTF-8 BOM if present
 */
export async function readTextFile(file) {
  if (!file) {
    throw new Error("No file selected");
  }

  const normalize = raw => {
    let content = typeof raw === "string" ? raw : new TextDecoder("utf-8").decode(raw);
    return content.replace(/^\uFEFF/, "").trim();
  };

  // Prefer Blob.text() when available (works reliably for Android content:// URIs)
  if (typeof file.text === "function") {
    try {
      const text = await file.text();
      if (text && text.trim()) {
        return normalize(text);
      }
    } catch (err) {
      console.warn("file.text() failed, falling back to FileReader:", err);
    }
  }

  // Fallback to FileReader with explicit UTF-8 encoding
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        resolve(normalize(reader.result));
      } catch (err) {
        reject(err);
      }
    };
    reader.onerror = () => {
      // Final fallback via ArrayBuffer for quirky Android document providers
      const bufReader = new FileReader();
      bufReader.onload = () => {
        try {
          resolve(normalize(bufReader.result));
        } catch (err) {
          reject(err);
        }
      };
      bufReader.onerror = () => reject(new Error("Failed to read file"));
      bufReader.readAsArrayBuffer(file);
    };
    reader.readAsText(file, "UTF-8");
  });
}
