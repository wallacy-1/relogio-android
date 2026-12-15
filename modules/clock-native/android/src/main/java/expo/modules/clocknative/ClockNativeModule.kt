package expo.modules.clocknative

import android.Manifest
import android.app.ActivityManager
import android.app.NotificationManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.IntentFilter
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.app.ActivityCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.core.content.pm.ShortcutInfoCompat
import androidx.core.content.pm.ShortcutManagerCompat
import androidx.core.graphics.drawable.IconCompat
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.json.JSONArray
import org.json.JSONObject

class ClockNativeModule : Module() {
  private var ringReceiver: BroadcastReceiver? = null

  private val ctx: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("ClockNative")

    Events("onRingStart", "onRingStop", "onSnoozeChange", Kitchen.EVENT_CHANGED, Gym.EVENT_CHANGED)

    OnCreate {
      val receiver = object : BroadcastReceiver() {
        override fun onReceive(c: Context, intent: Intent) {
          val event = intent.getStringExtra("event") ?: return
          val info = intent.getStringExtra("info")?.let { RingInfo.fromJson(JSONObject(it)).toMap() }
          sendEvent(event, info ?: emptyMap<String, Any>())
        }
      }
      ContextCompat.registerReceiver(ctx, receiver, IntentFilter(RingService.ACTION_RING_CHANGED), ContextCompat.RECEIVER_NOT_EXPORTED)
      ringReceiver = receiver
      RingService.ensureChannel(ctx)
      publishShortcuts(ctx)
      // o módulo pode nascer depois do onResume da activity e perder o primeiro aviso
      val state = ActivityManager.RunningAppProcessInfo().also { ActivityManager.getMyMemoryState(it) }
      Kitchen.setAppVisible(state.importance == ActivityManager.RunningAppProcessInfo.IMPORTANCE_FOREGROUND)
    }

    OnActivityEntersForeground { Kitchen.setAppVisible(true) }
    OnActivityEntersBackground { Kitchen.setAppVisible(false) }

    OnDestroy {
      ringReceiver?.let { r -> appContext.reactContext?.let { runCatching { it.unregisterReceiver(r) } } }
      ringReceiver = null
    }

    Function("setAlarms") { json: String ->
      val incoming = JSONArray(json).let { arr -> (0 until arr.length()).map { Alarm.fromJson(arr.getJSONObject(it)) } }
      val ids = incoming.map { it.id }.toSet()
      val previous = Store.alarms(ctx)
      // cancela os agendamentos de alarmes que foram excluídos
      previous.filter { it.id !in ids }.forEach { Scheduler.scheduleAlarm(ctx, it.copy(on = false)) }
      // soneca cai junto se o alarme foi excluído ou desligado agora (alarme de uma vez já chega desligado)
      val snoozes = Store.snoozes(ctx).keys
      previous.filter { old -> old.id in snoozes && (old.id !in ids || (old.on && incoming.any { it.id == old.id && !it.on })) }
        .forEach { Scheduler.cancelSnooze(ctx, it.id) }
      Store.saveAlarms(ctx, incoming)
      incoming.forEach { Scheduler.scheduleAlarm(ctx, it) }
      Widgets.updateAll(ctx)
    }

    Function("getAlarms") { Store.alarmsJson(ctx) }

    Function("setSettings") { json: String ->
      val before = Store.settings(ctx).use24
      Store.saveSettingsJson(ctx, json)
      if (Store.settings(ctx).use24 != before) {
        Widgets.updateAll(ctx)
        val alarms = Store.alarms(ctx)
        Store.snoozes(ctx).forEach { (id, at) -> Ongoing.showSnooze(ctx, id, alarms.find { it.id == id }?.label ?: "", at) }
      }
    }

    Function("scheduleTimer") { id: String, endAt: Double, label: String ->
      Scheduler.scheduleTimer(ctx, TimerEntry(id, endAt.toLong(), label))
    }

    Function("cancelTimer") { id: String -> Scheduler.cancelTimer(ctx, id) }

    Function("getTimers") { Store.timersJson(ctx) }

    Function("showTimerNotification") { id: String, label: String, endAt: Double, totalMs: Double, remainingMs: Double, paused: Boolean ->
      Ongoing.showTimer(ctx, id, label, endAt.toLong(), totalMs.toLong(), remainingMs.toLong(), paused)
    }

    Function("cancelTimerNotification") { id: String -> Ongoing.cancelTimer(ctx, id) }

    Function("showStopwatchNotification") { elapsedMs: Double, running: Boolean, laps: Int ->
      Ongoing.showStopwatch(ctx, elapsedMs.toLong(), running, laps)
    }

    Function("cancelStopwatchNotification") { Ongoing.cancelStopwatch(ctx) }

    Function("setKitchen") { json: String -> Kitchen.set(ctx, json) }

    Function("getKitchen") { Kitchen.json(ctx) }

    Function("setGym") { json: String -> Gym.set(ctx, json) }

    Function("getGym") { Gym.json(ctx) }

    Function("getSnoozes") { Store.snoozesJson(ctx) }

    Function("cancelSnooze") { id: String -> Scheduler.cancelSnooze(ctx, id) }

    Function("getRinging") { RingService.currentRing(ctx)?.toMap() }

    Function("stopRinging") { sendRingAction(RingService.ACTION_STOP) }
    Function("snoozeRinging") { sendRingAction(RingService.ACTION_SNOOZE) }
    Function("addMinuteRinging") { sendRingAction(RingService.ACTION_ADD_MINUTE) }

    /** Tela de alarme tocando aparece sobre o bloqueio e acende a tela. */
    Function("setShowWhenLocked") { enabled: Boolean ->
      val activity = appContext.currentActivity ?: return@Function null
      activity.runOnUiThread {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
          activity.setShowWhenLocked(enabled)
          activity.setTurnScreenOn(enabled)
        }
      }
    }

    Function("getPermissions") {
      val nm = ctx.getSystemService(NotificationManager::class.java)
      mapOf(
        "notifications" to NotificationManagerCompat.from(ctx).areNotificationsEnabled(),
        "exactAlarms" to Scheduler.canScheduleExact(ctx),
        "fullScreen" to (Build.VERSION.SDK_INT < 34 || nm.canUseFullScreenIntent()),
      )
    }

    Function("requestNotifications") {
      val activity = appContext.currentActivity ?: return@Function null
      if (Build.VERSION.SDK_INT >= 33) {
        ActivityCompat.requestPermissions(activity, arrayOf(Manifest.permission.POST_NOTIFICATIONS), 4242)
      }
    }

    Function("openNotificationSettings") {
      openSettings(Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, ctx.packageName))
    }

    Function("openExactAlarmSettings") {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        openSettings(Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, Uri.parse("package:${ctx.packageName}")))
      }
    }

    Function("openFullScreenSettings") {
      if (Build.VERSION.SDK_INT >= 34) {
        openSettings(Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, Uri.parse("package:${ctx.packageName}")))
      }
    }

    Function("updateWidgets") { Widgets.updateAll(ctx) }

    Function("getAppVersion") { Updater.version(ctx) }

    Function("downloadUpdate") { url: String, version: String -> Updater.download(ctx, url, version) }

    Function("getUpdateStatus") { Updater.status(ctx) }

    Function("clearUpdate") { Updater.clear(ctx) }

    Function("installUpdate") { sha256: String -> Updater.install(ctx, sha256) { openSettings(it) } }
  }

  private fun sendRingAction(action: String) {
    // mesmo sem toque registrado, o serviço limpa qualquer estado velho
    ctx.startService(RingService.actionIntent(ctx, action))
  }

  private fun openSettings(intent: Intent) {
    val activity = appContext.currentActivity
    if (activity != null) activity.startActivity(intent)
    else ctx.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
  }

  private fun publishShortcuts(ctx: Context) {
    fun sc(id: String, label: String, icon: Int, path: String) =
      ShortcutInfoCompat.Builder(ctx, id)
        .setShortLabel(label)
        .setIcon(IconCompat.createWithResource(ctx, icon))
        .setIntent(Scheduler.launchIntent(ctx, path))
        .build()
    try {
      ShortcutManagerCompat.setDynamicShortcuts(
        ctx,
        listOf(
          sc("new_alarm", "Novo alarme", R.drawable.ic_sc_alarm, "alarm/new"),
          sc("timer_5", "Timer de 5 min", R.drawable.ic_sc_timer, "timer?action=start&sec=300"),
          sc("timer_25", "Timer de 25 min", R.drawable.ic_sc_timer, "timer?action=start&sec=1500"),
          sc("stopwatch", "Iniciar cronômetro", R.drawable.ic_sc_stopwatch, "stopwatch?action=start"),
        ),
      )
    } catch (_: Exception) {
      // launchers sem suporte a atalhos
    }
  }
}
