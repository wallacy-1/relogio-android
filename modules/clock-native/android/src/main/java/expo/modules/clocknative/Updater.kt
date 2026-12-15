package expo.modules.clocknative

import android.app.DownloadManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Environment
import androidx.core.content.FileProvider
import java.io.File
import java.security.MessageDigest

class UpdateFileProvider : FileProvider()

object Updater {
  private const val PREFS = "clock_updater"
  private const val MIME = "application/vnd.android.package-archive"

  fun version(ctx: Context): String =
    ctx.packageManager.getPackageInfo(ctx.packageName, 0).versionName ?: "0"

  private fun dm(ctx: Context) = ctx.getSystemService(DownloadManager::class.java)
  private fun prefs(ctx: Context) = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
  private fun file(ctx: Context, version: String) =
    File(ctx.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS), "relogio-$version.apk")

  fun download(ctx: Context, url: String, version: String) {
    clear(ctx)
    val req = DownloadManager.Request(Uri.parse(url))
      .setTitle("Relógio $version")
      .setDescription("Baixando atualização")
      .setMimeType(MIME)
      .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE)
      .setDestinationUri(Uri.fromFile(file(ctx, version)))
    val id = dm(ctx).enqueue(req)
    prefs(ctx).edit().putLong("id", id).putString("version", version).apply()
  }

  fun clear(ctx: Context) {
    prefs(ctx).getLong("id", -1).takeIf { it >= 0 }?.let { dm(ctx).remove(it) }
    ctx.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS)?.listFiles()?.forEach { it.delete() }
    prefs(ctx).edit().clear().apply()
  }

  fun status(ctx: Context): Map<String, Any> {
    val id = prefs(ctx).getLong("id", -1)
    val version = prefs(ctx).getString("version", null)
    val none = mapOf("status" to "none", "done" to 0.0, "total" to 0.0, "version" to (version ?: ""))
    if (id < 0 || version == null) return none
    dm(ctx).query(DownloadManager.Query().setFilterById(id)).use { c ->
      if (!c.moveToFirst()) return none
      val st = c.getInt(c.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS))
      val done = c.getLong(c.getColumnIndexOrThrow(DownloadManager.COLUMN_BYTES_DOWNLOADED_SO_FAR)).toDouble()
      val total = c.getLong(c.getColumnIndexOrThrow(DownloadManager.COLUMN_TOTAL_SIZE_BYTES)).toDouble()
      val s = when (st) {
        DownloadManager.STATUS_SUCCESSFUL -> if (file(ctx, version).exists()) "done" else "none"
        DownloadManager.STATUS_FAILED -> "failed"
        else -> "running"
      }
      return mapOf("status" to s, "done" to done, "total" to total, "version" to version)
    }
  }

  // a permissão de instalar apps o próprio instalador do Android pede
  fun install(ctx: Context, sha256: String, start: (Intent) -> Unit): String {
    val version = prefs(ctx).getString("version", null) ?: return "missing"
    val f = file(ctx, version)
    if (!f.exists()) return "missing"
    if (sha256.isNotEmpty() && !sha256(f).equals(sha256, ignoreCase = true)) {
      f.delete()
      return "corrupt"
    }
    val uri = FileProvider.getUriForFile(ctx, "${ctx.packageName}.updates", f)
    start(Intent(Intent.ACTION_VIEW).setDataAndType(uri, MIME).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION))
    return "ok"
  }

  private fun sha256(f: File): String {
    val md = MessageDigest.getInstance("SHA-256")
    f.inputStream().use { s ->
      val buf = ByteArray(64 * 1024)
      while (true) {
        val n = s.read(buf)
        if (n < 0) break
        md.update(buf, 0, n)
      }
    }
    return md.digest().joinToString("") { "%02x".format(it) }
  }
}
