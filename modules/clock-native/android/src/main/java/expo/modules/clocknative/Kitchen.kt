package expo.modules.clocknative

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import org.json.JSONArray
import org.json.JSONObject

data class KStep(val atMs: Long, val label: String, val everyMs: Long) {
  /** Estritamente depois de [e]. */
  fun nextAfter(e: Long): Long? = when {
    atMs > e -> atMs
    everyMs <= 0 -> null
    else -> atMs + ((e - atMs) / everyMs + 1) * everyMs
  }

  /** Até [e], inclusive. */
  fun lastUpTo(e: Long): Long? = when {
    atMs > e -> null
    everyMs <= 0 -> atMs
    else -> atMs + ((e - atMs) / everyMs) * everyMs
  }
}

/** Etapas no mesmo instante viram um aviso só. */
data class KOcc(val atMs: Long, val label: String)

/** Campos que o nativo não usa ficam no [json] original. */
class KWatch(val json: JSONObject) {
  val id: String = json.getString("id")
  val name: String = json.optString("name", "").ifBlank { "Cronômetro" }
  val tabName: String = json.optString("tabName", "")
  val running: Boolean = json.optBoolean("running", false)
  val since: Long = json.optLong("since", 0)
  val accMs: Long = json.optLong("accMs", 0)
  val voice: Boolean = json.optBoolean("voice", true)
  val sound: Boolean = json.optBoolean("sound", true)
  val steps: List<KStep> = json.optJSONArray("steps")?.let { arr ->
    (0 until arr.length()).map { arr.getJSONObject(it) }.map { KStep(it.optLong("atMs"), it.optString("label", "Etapa"), it.optLong("everyMs", 0)) }
  } ?: emptyList()
  val acked: Set<Long> = json.optJSONArray("acked")?.let { arr -> (0 until arr.length()).map { arr.getLong(it) }.toSet() } ?: emptySet()

  fun elapsed(now: Long = System.currentTimeMillis()) = accMs + if (running) maxOf(0, now - since) else 0

  fun wallAt(e: Long) = since + (e - accMs)

  fun next(e: Long): KOcc? {
    val at = steps.mapNotNull { it.nextAfter(e) }.minOrNull() ?: return null
    return KOcc(at, labelsAt(at))
  }

  fun last(e: Long): KOcc? {
    val at = steps.mapNotNull { it.lastUpTo(e) }.maxOrNull() ?: return null
    return KOcc(at, labelsAt(at))
  }

  private fun labelsAt(at: Long) =
    steps.filter { s -> s.atMs == at || (s.everyMs > 0 && at > s.atMs && (at - s.atMs) % s.everyMs == 0L) }
      .map { it.label }.distinct().joinToString(" e ")
}

/**
 * Modo cozinha: cronômetros que contam para cima com etapas que avisam sem parar a contagem.
 * O app grava a lista inteira; o nativo agenda o próximo aviso de cada um e cuida do toque
 * com o app fechado. Ações da notificação (OK, adiar) mexem no arquivo e avisam o app.
 */
object Kitchen {
  /** Janela em que a etapa fica "batida" (vermelha) e pode tocar. */
  const val ALERT_WINDOW_MS = 60_000L
  const val SUMMARY_ID = 4500
  const val CHANNEL_ALERT = "kitchen_alert"
  const val EVENT_CHANGED = "onKitchenChange"

  /** App aberto e na frente: o card vermelho já mostra a etapa, então o aviso toca sem notificação. */
  @Volatile var appVisible = false
    private set

  fun setAppVisible(visible: Boolean) {
    if (appVisible == visible) return
    appVisible = visible
    KitchenService.refreshAlerts()
  }

  fun json(ctx: Context): String = Store.kitchenJson(ctx)

  fun watches(ctx: Context): List<KWatch> {
    val arr = JSONArray(json(ctx))
    return (0 until arr.length()).map { KWatch(arr.getJSONObject(it)) }
  }

  fun set(ctx: Context, json: String) {
    val previous = watches(ctx).map { it.id }.toSet()
    Store.saveKitchenJson(ctx, JSONArray(json).toString())
    val now = watches(ctx)
    (previous - now.map { it.id }.toSet()).forEach { Scheduler.cancelKitchen(ctx, it) }
    now.forEach { schedule(ctx, it) }
    showSummary(ctx)
    KitchenService.sync()
  }

  fun rescheduleAll(ctx: Context) {
    watches(ctx).forEach { schedule(ctx, it) }
    showSummary(ctx)
  }

  private fun schedule(ctx: Context, w: KWatch, after: Long = w.elapsed()) {
    val next = if (w.running) w.next(after) else null
    if (next == null) Scheduler.cancelKitchen(ctx, w.id)
    else Scheduler.scheduleKitchen(ctx, w.id, maxOf(w.wallAt(next.atMs), System.currentTimeMillis() + 500))
  }

  fun onFire(ctx: Context, id: String) {
    val w = watches(ctx).find { it.id == id } ?: return
    if (!w.running) return
    val e = w.elapsed()
    // tolerância: o disparo pode chegar alguns ms antes da etapa
    val occ = w.last(e + 1_000)
    if (occ != null && e + 1_000 - occ.atMs < ALERT_WINDOW_MS && occ.atMs !in w.acked) {
      ContextCompat.startForegroundService(ctx, KitchenService.alertIntent(ctx, w.id, occ.atMs, w.name, occ.label, w.voice, w.sound))
    }
    schedule(ctx, w, maxOf(e, occ?.atMs ?: e))
    showSummary(ctx)
    changed(ctx)
  }

  fun ack(ctx: Context, id: String, occ: Long) = edit(ctx, id) { o, _ ->
    addAck(o, occ)
  }

  fun snooze(ctx: Context, id: String, occ: Long) = edit(ctx, id) { o, w ->
    addAck(o, occ)
    val e = w.elapsed()
    val at = ((e + 60_000) / 1000) * 1000
    val label = w.last(e + 1_000)?.label ?: "Etapa"
    val steps = o.optJSONArray("steps") ?: JSONArray().also { o.put("steps", it) }
    steps.put(JSONObject().put("id", "snz${System.currentTimeMillis().toString(36)}").put("atMs", at).put("label", label).put("everyMs", 0).put("snoozed", true))
  }

  private fun addAck(o: JSONObject, occ: Long) {
    val acked = o.optJSONArray("acked") ?: JSONArray()
    val keep = JSONArray()
    // só interessam avisos recentes; o resto já saiu da janela
    val floor = KWatch(o).elapsed() - 2 * ALERT_WINDOW_MS
    for (i in 0 until acked.length()) acked.getLong(i).takeIf { it >= floor && it != occ }?.let { keep.put(it) }
    keep.put(occ)
    o.put("acked", keep)
  }

  private fun edit(ctx: Context, id: String, fn: (JSONObject, KWatch) -> Unit) {
    val arr = JSONArray(json(ctx))
    var touched: KWatch? = null
    for (i in 0 until arr.length()) {
      val o = arr.getJSONObject(i)
      if (o.optString("id") != id) continue
      fn(o, KWatch(o))
      touched = KWatch(o)
    }
    Store.saveKitchenJson(ctx, arr.toString())
    touched?.let { schedule(ctx, it) }
    showSummary(ctx)
    changed(ctx)
  }

  private fun changed(ctx: Context) {
    ctx.sendBroadcast(Intent(RingService.ACTION_RING_CHANGED).setPackage(ctx.packageName).putExtra("event", EVENT_CHANGED))
  }

  fun fmt(ms: Long): String {
    val s = (ms / 1000).coerceAtLeast(0)
    val h = s / 3600
    return if (h > 0) "%d:%02d:%02d".format(h, (s % 3600) / 60, s % 60) else "%d:%02d".format(s / 60, s % 60)
  }

  fun ensureAlertChannel(ctx: Context) {
    val nm = ctx.getSystemService(NotificationManager::class.java)
    if (nm.getNotificationChannel(CHANNEL_ALERT) != null) return
    nm.createNotificationChannel(
      NotificationChannel(CHANNEL_ALERT, "Avisos da cozinha e da academia", NotificationManager.IMPORTANCE_HIGH).apply {
        description = "Etapa de um cronômetro de cozinha ou fim do descanso na academia"
        setSound(null, null) // o bipe e a voz saem do serviço, no canal de alarme
        enableVibration(false)
        lockscreenVisibility = Notification.VISIBILITY_PUBLIC
        setBypassDnd(true)
      },
    )
  }

  fun alertNotifId(id: String) = 4600 + (id.hashCode() and 0xFFF)

  fun alertNotification(ctx: Context, id: String, occ: Long, name: String, label: String): Notification {
    ensureAlertChannel(ctx)
    val code = alertNotifId(id)
    return NotificationCompat.Builder(ctx, CHANNEL_ALERT)
      .setSmallIcon(R.drawable.ic_stat_stopwatch)
      .setColor(0xFFB3261E.toInt())
      .setColorized(true)
      .setContentTitle("$name · ${label.uppercase()}")
      .setContentText("Etapa de ${fmt(occ)} · o cronômetro continua")
      .setCategory(NotificationCompat.CATEGORY_REMINDER)
      .setPriority(NotificationCompat.PRIORITY_HIGH)
      .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
      .setOngoing(true)
      .setAutoCancel(false)
      .setTimeoutAfter(ALERT_WINDOW_MS + 5_000)
      .setContentIntent(Scheduler.launchPending(ctx, "stopwatch?mode=kitchen", code))
      .addAction(0, "OK", KitchenActionReceiver.pending(ctx, KitchenActionReceiver.ACTION_ACK, id, occ, code + 1))
      .addAction(0, "Adiar 1 min", KitchenActionReceiver.pending(ctx, KitchenActionReceiver.ACTION_SNOOZE, id, occ, code + 2))
      .build()
  }

  fun summaryNotification(ctx: Context): Notification? {
    val now = System.currentTimeMillis()
    // zerados ficam salvos nas abas, mas não entram no resumo
    val list = watches(ctx).filter { it.running || it.elapsed(now) > 0 }
    if (list.isEmpty()) return null
    Ongoing.ensureChannel(ctx)
    val use24 = Store.settings(ctx).use24
    val manyTabs = list.map { it.tabName }.distinct().size > 1
    fun label(w: KWatch) = if (manyTabs && w.tabName.isNotBlank()) "${w.tabName} · ${w.name}" else w.name
    fun line(w: KWatch): String {
      val e = w.elapsed(now)
      val next = w.next(e)
      val tail = when {
        !w.running -> "pausado em ${fmt(e)}"
        next == null -> "etapas concluídas"
        else -> "${next.label} às ${clockText(w.wallAt(next.atMs), use24)}"
      }
      return "${label(w)} · $tail"
    }
    val running = list.filter { it.running }
    val soonest = running.mapNotNull { w -> w.next(w.elapsed(now))?.let { w to it } }.minByOrNull { (w, o) -> w.wallAt(o.atMs) }
    val title = if (list.size == 1) label(list[0]) else "Cozinha · ${list.size} cronômetros"
    val text = soonest?.let { (w, o) -> "Próxima: ${label(w)} · ${o.label} às ${clockText(w.wallAt(o.atMs), use24)}" }
      ?: line(list[0])
    val b = NotificationCompat.Builder(ctx, Ongoing.CHANNEL)
      .setSmallIcon(R.drawable.ic_stat_stopwatch)
      .setColor(0xFFC67139.toInt())
      .setOngoing(running.isNotEmpty())
      .setOnlyAlertOnce(true)
      .setSilent(true)
      .setCategory(NotificationCompat.CATEGORY_STOPWATCH)
      .setContentTitle(title)
      .setContentText(text)
      .setContentIntent(Scheduler.launchPending(ctx, "stopwatch?mode=kitchen", SUMMARY_ID))
      .setStyle(NotificationCompat.InboxStyle().also { s -> list.forEach { s.addLine(line(it)) } })
    if (list.size == 1 && list[0].running) {
      b.setUsesChronometer(true).setShowWhen(true).setWhen(now - list[0].elapsed(now))
    } else {
      b.setShowWhen(false)
    }
    return b.build()
  }

  fun showSummary(ctx: Context) {
    // enquanto um aviso toca, o resumo é a notificação do serviço em primeiro plano
    if (KitchenService.ownsForeground(SUMMARY_ID)) {
      KitchenService.refreshForeground()
      return
    }
    val n = summaryNotification(ctx)
    val nm = NotificationManagerCompat.from(ctx)
    if (n == null) nm.cancel(SUMMARY_ID)
    else if (nm.areNotificationsEnabled()) nm.notify(SUMMARY_ID, n)
  }
}
