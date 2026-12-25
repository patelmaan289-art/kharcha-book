import React from "react";
import * as Icons from "lucide-react";

function formatLastCheck(ts) {
  if (!ts) return "Never";
  try {
    return new Date(ts).toLocaleString();
  } catch {
    return "Unknown";
  }
}

function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n <= 0) return "";
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

export function UpdateSection({
  updateState,
  onCheckNow,
  onOpenModal,
  onDownload,
  onCancelDownload,
  onInstall,
  onOpenUnknownSources
}) {
  const {
    installed,
    lastCheckedAt,
    manifest,
    updateAvailable,
    mandatory,
    checking,
    downloading,
    progress,
    verifiedApk,
    needsPermission,
    statusMessage,
    error,
    configured,
    isNative
  } = updateState;

  return (
    <div className="card">
      <div className="cardhead">
        <div>
          <h3>App Updates</h3>
          <small>Centralized HTTPS APK update check with SHA-256 & signature verification.</small>
        </div>
        <span className={`badge-tag ${updateAvailable ? (mandatory ? "due" : "income") : "active"}`}>
          {updateAvailable ? (mandatory ? "MANDATORY" : "UPDATE AVAILABLE") : "UP TO DATE"}
        </span>
      </div>

      <div className="kb-update-meta-grid">
        <div className="preview-stat-card">
          <span className="kb-meta-label">Current App Version</span>
          <b>
            v{installed?.versionName || "2.0.0"} ({installed?.versionCode || 2})
          </b>
        </div>
        <div className="preview-stat-card">
          <span className="kb-meta-label">Latest Available Version</span>
          <b>
            {manifest ? `v${manifest.version_name} (${manifest.version_code})` : "—"}
          </b>
        </div>
        <div className="preview-stat-card">
          <span className="kb-meta-label">Last Update Check</span>
          <b className="kb-meta-small">{formatLastCheck(lastCheckedAt)}</b>
        </div>
        <div className="preview-stat-card">
          <span className="kb-meta-label">Update Status</span>
          <b className="kb-meta-small">
            {checking
              ? "Checking..."
              : downloading
                ? "Downloading..."
                : verifiedApk
                  ? "Verified & Ready"
                  : !configured
                    ? "Server Not Configured"
                    : updateAvailable
                      ? mandatory
                        ? "Mandatory Update"
                        : "Optional Update"
                      : "Up to date"}
          </b>
        </div>
      </div>

      {manifest && manifest.release_notes?.length > 0 && (
        <div className="kb-release-notes">
          <div className="kb-release-notes-head">
            <b>What's New {manifest.release_date ? `• ${manifest.release_date}` : ""}</b>
          </div>
          <ul>
            {manifest.release_notes.map((note, idx) => (
              <li key={idx}>{note}</li>
            ))}
          </ul>
        </div>
      )}

      {downloading && (
        <div className="kb-progress-wrap">
          <div className="kb-progress-head">
            <span>Downloading APK...</span>
            <span>
              {progress?.percent >= 0 ? `${progress.percent}%` : ""}
              {progress?.downloadedBytes
                ? ` (${formatBytes(progress.downloadedBytes)}${progress.totalBytes ? ` / ${formatBytes(progress.totalBytes)}` : ""})`
                : ""}
            </span>
          </div>
          <div className="bar">
            <i style={{ width: `${progress?.percent >= 0 ? progress.percent : 35}%` }} />
          </div>
        </div>
      )}

      {verifiedApk && (
        <div className="kb-status-box success">
          <Icons.ShieldCheck size={16} />
          <span>
            Checksum verified (SHA-256)
            {verifiedApk.signatureChecked ? " & signing certificate compatible" : ""}. Ready for Android installation approval.
          </span>
        </div>
      )}

      {needsPermission && (
        <div className="kb-status-box warn">
          <Icons.ShieldAlert size={16} />
          <span>
            Allow "Install unknown apps" for Kharcha Book in Android settings, then tap Install Update again.
          </span>
        </div>
      )}

      {statusMessage && !error && !verifiedApk && (
        <div className="kb-status-box muted">{statusMessage}</div>
      )}

      {error && <div className="kb-status-box error">{error}</div>}

      <div className="kb-btn-row" style={{ marginTop: "12px" }}>
        <button type="button" className="secondary" disabled={checking || downloading} onClick={onCheckNow}>
          <Icons.RefreshCw size={16} /> {checking ? "Checking..." : "Check for Updates"}
        </button>

        {updateAvailable && !downloading && !verifiedApk && isNative && (
          <button type="button" className="primary" onClick={onDownload}>
            <Icons.Download size={16} /> Download Update
          </button>
        )}

        {updateAvailable && !isNative && (
          <button type="button" className="secondary" onClick={onOpenModal}>
            <Icons.Info size={16} /> View Release Info
          </button>
        )}

        {downloading && (
          <button type="button" className="secondary" onClick={onCancelDownload}>
            Cancel Download
          </button>
        )}

        {verifiedApk && !needsPermission && (
          <button type="button" className="primary" onClick={onInstall}>
            <Icons.PackageCheck size={16} /> Install Update
          </button>
        )}

        {needsPermission && (
          <button type="button" className="primary" onClick={onOpenUnknownSources}>
            Open Install Settings
          </button>
        )}
      </div>
    </div>
  );
}

export function UpdateModal({
  updateState,
  onDownload,
  onCancelDownload,
  onInstall,
  onOpenUnknownSources,
  onClose
}) {
  const {
    installed,
    manifest,
    mandatory,
    downloading,
    progress,
    verifiedApk,
    needsPermission,
    error,
    isNative,
    lastCheckedAt
  } = updateState;

  if (!manifest) return null;

  return (
    <div className="modalbg" onClick={mandatory ? undefined : onClose}>
      <div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: "520px" }}>
        <div className="modal-header">
          <div>
            <h2>{mandatory ? "Mandatory Update Available" : "Update Available"}</h2>
            <small style={{ color: "var(--text-muted, #7b857b)" }}>
              Kharcha Book v{manifest.version_name} (code {manifest.version_code})
            </small>
          </div>
          {!mandatory && (
            <button type="button" className="modal-close-icon" onClick={onClose} aria-label="Close">
              ✕
            </button>
          )}
        </div>

        <div className="kb-stack-form">
          {mandatory && (
            <div className="kb-status-box warn">
              <Icons.AlertTriangle size={18} />
              <span>
                Your installed version (v{installed?.versionName}) is below the minimum supported version. Please update to continue safely.{" "}
                <b>Your local financial data will NOT be deleted.</b>
              </span>
            </div>
          )}

          <div className="kb-update-meta-grid">
            <div className="preview-stat-card">
              <span className="kb-meta-label">Current</span>
              <b>v{installed?.versionName} ({installed?.versionCode})</b>
            </div>
            <div className="preview-stat-card">
              <span className="kb-meta-label">Latest</span>
              <b>v{manifest.version_name} ({manifest.version_code})</b>
            </div>
            <div className="preview-stat-card">
              <span className="kb-meta-label">Release Date</span>
              <b className="kb-meta-small">{manifest.release_date || "—"}</b>
            </div>
            <div className="preview-stat-card">
              <span className="kb-meta-label">Last Checked</span>
              <b className="kb-meta-small">{formatLastCheck(lastCheckedAt)}</b>
            </div>
          </div>

          {manifest.release_notes?.length > 0 && (
            <div className="kb-release-notes">
              <div className="kb-release-notes-head">
                <b>Release Notes</b>
              </div>
              <ul>
                {manifest.release_notes.map((note, idx) => (
                  <li key={idx}>{note}</li>
                ))}
              </ul>
            </div>
          )}

          {downloading && (
            <div className="kb-progress-wrap">
              <div className="kb-progress-head">
                <span>Downloading APK...</span>
                <span>{progress?.percent >= 0 ? `${progress.percent}%` : ""}</span>
              </div>
              <div className="bar">
                <i style={{ width: `${progress?.percent >= 0 ? progress.percent : 35}%` }} />
              </div>
            </div>
          )}

          {verifiedApk && (
            <div className="kb-status-box success">
              <Icons.ShieldCheck size={16} />
              <span>SHA-256 verified! Ready to install with your approval.</span>
            </div>
          )}

          {needsPermission && (
            <div className="kb-status-box warn">
              <Icons.ShieldAlert size={16} />
              <span>Enable "Install unknown apps" for Kharcha Book, then return and tap Install.</span>
            </div>
          )}

          {error && <div className="kb-status-box error">{error}</div>}

          <div className="kb-btn-row">
            {isNative && !downloading && !verifiedApk && (
              <button type="button" className="primary" onClick={onDownload}>
                <Icons.Download size={16} /> {error ? "Retry Download" : "Download Update"}
              </button>
            )}
            {downloading && (
              <button type="button" className="secondary" onClick={onCancelDownload}>
                Cancel Download
              </button>
            )}
            {verifiedApk && !needsPermission && (
              <button type="button" className="primary" onClick={onInstall}>
                <Icons.PackageCheck size={16} /> Install Update
              </button>
            )}
            {needsPermission && (
              <button type="button" className="primary" onClick={onOpenUnknownSources}>
                Allow Install Permission
              </button>
            )}
            {!mandatory && (
              <button type="button" className="secondary" onClick={onClose}>
                Later
              </button>
            )}
          </div>
          {mandatory && (
            <button type="button" className="textbtn" onClick={onClose} style={{ justifyContent: "center" }}>
              Continue offline for now (backup recommended)
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
