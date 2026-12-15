package expo.modules.clocknative

import android.app.Notification
import android.content.Context
import android.content.Intent
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import org.json.JSONArray
import org.json.JSONObject

/** Leitura do JSON que o app grava (GymState em src/lib/gym.ts). */
class GState(val json: JSONObject) {
  val active = json.optBoolean("active", false)
  val startedAt = json.optLong("startedAt", 0)
  val sets: List<Int> = json.optJSONArray("sets")?.let { arr -> (0 until arr.length()).map { arr.optInt(it) } }?.ifEmpty { null } ?: listOf(0)
  val restMs = json.optLong("restMs", 90_000)
  val phase: String = json.optString("phase", "set")
  val phaseAt = json.optLong("phaseAt", 0)
  val restEndsAt = json.optLong("restEndsAt", 0)
  val here get() = sets.last()
  val resting get() = phase == "rest"
}

/** Ações da notificação editam o arquivo e avisam o app pelo [EVENT_CHANGED], como na cozinha. */
object Gym {
  const val ID = "gym"
  const val NOTIF_ID = 13000
  const val EVENT_CHANGED = "onGymChange"
  private const val EXTEND_MS = 30_000L

  fun json(ctx: Context): String = Store.gymJson(ctx)

  fun state(ctx: Context) = GState(runCatching { JSONObject(json(ctx)) }.getOrElse { JSONObject() })

  fun set(ctx: Context, json: String) {
    Store.saveGymJson(ctx, JSONObject(json).toString())
    schedule(ctx)
    showOngoing(ctx)
    KitchenService.sync()
  }

  fun reschedule(ctx: Context) {
    schedule(ctx)
    showOngoing(ctx)
  }

  private fun schedule(ctx: Context) {
    val g = state(ctx)
    if (g.active && g.resting && g.restEndsAt > System.currentTimeMillis()) Scheduler.scheduleKitchen(ctx, ID, g.restEndsAt)
    else Scheduler.cancelKitchen(ctx, ID)
  }

  fun alertLive(ctx: Context, occ: Long): Boolean {
    val g = state(ctx)
    return g.active && g.resting && g.restEndsAt == occ && System.currentTimeMillis() - occ < Kitchen.ALERT_WINDOW_MS
  }

  fun onFire(ctx: Context) {
    val g = state(ctx)
    val now = System.currentTimeMillis()
    // o alarme pode chegar alguns ms antes do fim
    if (g.active && g.resting && now + 1_000 >= g.restEndsAt && now - g.restEndsAt < Kitchen.ALERT_WINDOW_MS) {
      ContextCompat.startForegroundService(ctx, KitchenService.alertIntent(ctx, ID, g.restEndsAt, "Academia", "Hora da série ${g.here + 1}", voice = true, sound = true))
    }
    showOngoing(ctx)
  }

  fun done(ctx: Context) = edit(ctx) { o, g, now ->
    leaveRest(o, g, now)
    val sets = JSONArray(g.sets.dropLast(1) + (g.here + 1))
    o.put("sets", sets).put("phase", "rest").put("phaseAt", now).put("restEndsAt", now + g.restMs)
  }

  fun skip(ctx: Context) = edit(ctx) { o, g, now ->
    if (!g.resting) return@edit
    leaveRest(o, g, now)
    o.put("phase", "set").put("phaseAt", now)
  }

  fun extend(ctx: Context) = edit(ctx) { o, g, now ->
    if (g.resting) o.put("restEndsAt", maxOf(g.restEndsAt, now) + EXTEND_MS)
  }

  /** Igual a restTaken do app: passada a janela do vermelho, vale só até o fim previsto. */
  private fun leaveRest(o: JSONObject, g: GState, now: Long) {
    if (!g.resting) return
    val end = if (now - g.restEndsAt >= Kitchen.ALERT_WINDOW_MS) g.restEndsAt else now
    o.put("restSumMs", o.optLong("restSumMs", 0) + maxOf(0, end - g.phaseAt))
    o.put("restCount", o.optInt("restCount", 0) + 1)
  }

  private fun edit(ctx: Context, fn: (JSONObject, GState, Long) -> Unit) {
    val o = runCatching { JSONObject(json(ctx)) }.getOrElse { return }
    val g = GState(o)
    if (!g.active) return
    val now = System.currentTimeMillis()
    fn(o, g, now)
    o.put("updatedAt", now)
    Store.saveGymJson(ctx, o.toString())
    schedule(ctx)
    showOngoing(ctx)
    KitchenService.sync()
    ctx.sendBroadcast(Intent(RingService.ACTION_RING_CHANGED).setPackage(ctx.packageName).putExtra("event", EVENT_CHANGED))
  }

  private fun word(n: Int) = if (n == 1) "série" else "séries"

  private fun action(ctx: Context, action: String, label: String, code: Int) =
    NotificationCompat.Action(0, label, KitchenActionReceiver.pending(ctx, action, ID, 0, NOTIF_ID + code))

  fun ongoingNotification(ctx: Context): Notification? {
    val g = state(ctx)
    if (!g.active) return null
    Ongoing.ensureChannel(ctx)
    val now = System.currentTimeMillis()
    val next = g.here + 1
    val b = NotificationCompat.Builder(ctx, Ongoing.CHANNEL)
      .setSmallIcon(R.drawable.ic_stat_stopwatch)
      .setColor(0xFFC67139.toInt())
      .setOngoing(true)
      .setOnlyAlertOnce(true)
      .setSilent(true)
      .setCategory(NotificationCompat.CATEGORY_STOPWATCH)
      .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
      .setContentText("Exercício ${g.sets.size} · ${g.here} ${word(g.here)}")
      .setContentIntent(Scheduler.launchPending(ctx, "stopwatch?mode=gym", NOTIF_ID))
    val resting = g.resting && now < g.restEndsAt
    val red = g.resting && !resting && now - g.restEndsAt < Kitchen.ALERT_WINDOW_MS
    when {
      resting -> b.setContentTitle("Descanso · depois, série $next")
        .setUsesChronometer(true).setChronometerCountDown(true).setShowWhen(true).setWhen(g.restEndsAt)
        .addAction(action(ctx, KitchenActionReceiver.ACTION_GYM_SKIP, "Pular descanso", 1))
        .addAction(action(ctx, KitchenActionReceiver.ACTION_GYM_EXTEND, "+30 s", 2))
      red -> b.setContentTitle("Hora da série $next").setShowWhen(false)
        .addAction(action(ctx, KitchenActionReceiver.ACTION_GYM_SKIP, "OK", 1))
        .addAction(action(ctx, KitchenActionReceiver.ACTION_GYM_EXTEND, "+30 s", 2))
      else -> b.setContentTitle("Série $next em andamento")
        .setUsesChronometer(true).setShowWhen(true).setWhen(if (g.resting) g.restEndsAt else g.phaseAt)
        .addAction(action(ctx, KitchenActionReceiver.ACTION_GYM_DONE, "Série feita", 3))
    }
    return b.build()
  }

  fun alertNotification(ctx: Context, occ: Long, label: String): Notification {
    Kitchen.ensureAlertChannel(ctx)
    val g = state(ctx)
    val code = Kitchen.alertNotifId(ID)
    return NotificationCompat.Builder(ctx, Kitchen.CHANNEL_ALERT)
      .setSmallIcon(R.drawable.ic_stat_stopwatch)
      .setColor(0xFFB3261E.toInt())
      .setColorized(true)
      .setContentTitle(label)
      .setContentText("Descanso de ${Kitchen.fmt(g.restMs)} acabou · Exercício ${g.sets.size}")
      .setCategory(NotificationCompat.CATEGORY_REMINDER)
      .setPriority(NotificationCompat.PRIORITY_HIGH)
      .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
      .setOngoing(true)
      .setAutoCancel(false)
      .setTimeoutAfter(Kitchen.ALERT_WINDOW_MS + 5_000)
      .setContentIntent(Scheduler.launchPending(ctx, "stopwatch?mode=gym", code))
      .addAction(0, "OK", KitchenActionReceiver.pending(ctx, KitchenActionReceiver.ACTION_ACK, ID, occ, code + 1))
      .addAction(0, "+30 s", KitchenActionReceiver.pending(ctx, KitchenActionReceiver.ACTION_SNOOZE, ID, occ, code + 2))
      .build()
  }

  fun showOngoing(ctx: Context) {
    if (KitchenService.ownsForeground(NOTIF_ID)) {
      KitchenService.refreshForeground()
      return
    }
    val n = ongoingNotification(ctx)
    val nm = NotificationManagerCompat.from(ctx)
    if (n == null) nm.cancel(NOTIF_ID)
    else if (nm.areNotificationsEnabled()) nm.notify(NOTIF_ID, n)
  }
}
