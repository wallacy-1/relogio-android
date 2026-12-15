package expo.modules.clocknative

import android.app.PendingIntent
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.media.AudioAttributes
import android.media.AudioManager
import android.media.ToneGenerator
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.speech.tts.TextToSpeech
import androidx.core.app.NotificationManagerCompat
import androidx.core.app.ServiceCompat
import java.util.Locale

/** Bipe no canal de alarme (sai mesmo no silencioso); repete até OK ou fim da janela. O cronômetro nunca para. */
class KitchenService : Service() {
  companion object {
    private const val ACTION_ALERT = "kitchen_alert"
    private const val REPEAT_MS = 15_000L

    @Volatile private var instance: KitchenService? = null
    private val main = Handler(Looper.getMainLooper())

    fun isActive() = instance != null

    /** A notificação [id] é a do serviço em primeiro plano: atualizar por ele, não por notify. */
    fun ownsForeground(id: Int) = instance?.fgId == id

    fun alertIntent(ctx: Context, id: String, occ: Long, name: String, label: String, voice: Boolean, sound: Boolean) =
      Intent(ctx, KitchenService::class.java).apply {
        action = ACTION_ALERT
        putExtra("id", id); putExtra("occ", occ); putExtra("name", name); putExtra("label", label); putExtra("voice", voice); putExtra("sound", sound)
      }

    /** Encerra avisos de cronômetros pausados, removidos ou já vistos. */
    fun sync() = main.post { instance?.dropStale() }

    fun drop(id: String) = main.post { instance?.dropAlert(id) }

    fun refreshForeground() = main.post { instance?.postForeground() }

    fun refreshAlerts() = main.post { instance?.let { s -> s.alerts.forEach { s.postAlert(it) } } }
  }

  private data class Alert(val id: String, val occ: Long, val name: String, val label: String, val voice: Boolean, val sound: Boolean, val startedAt: Long)

  private val alerts = mutableListOf<Alert>()
  private val handler = Handler(Looper.getMainLooper())
  private var tts: TextToSpeech? = null
  private var ttsReady = false
  private val pendingSpeech = mutableListOf<String>()
  private var tone: ToneGenerator? = null
  private var wakeLock: PowerManager.WakeLock? = null
  private var fgId = 0

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onCreate() {
    super.onCreate()
    instance = this
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    if (intent?.action == ACTION_ALERT) {
      val a = Alert(
        id = intent.getStringExtra("id") ?: "",
        occ = intent.getLongExtra("occ", 0),
        name = intent.getStringExtra("name") ?: "Cronômetro",
        label = intent.getStringExtra("label") ?: "Etapa",
        voice = intent.getBooleanExtra("voice", true),
        sound = intent.getBooleanExtra("sound", true),
        startedAt = System.currentTimeMillis(),
      )
      // startForegroundService exige startForeground logo, mesmo se o cronômetro sumiu nesse meio-tempo
      val fg = fgPick()
      if (!(if (fg != null) startFg(fg.first, fg.second) else startFg(Kitchen.SUMMARY_ID, alertNotification(a))) || fg == null) {
        if (alerts.isEmpty()) finishAll()
        return START_NOT_STICKY
      }
      alerts.removeAll { it.id == a.id }
      alerts.add(a)
      acquireWake()
      postAlert(a)
      ring(a)
    } else if (alerts.isEmpty()) {
      finishAll()
    }
    return START_NOT_STICKY
  }

  /** Resumo da cozinha ou treino da academia; fica no atual enquanto existir, pois trocar de id apaga o anterior. */
  private fun fgPick(): Pair<Int, android.app.Notification>? {
    val gym = Gym.ongoingNotification(this)
    if (fgId == Gym.NOTIF_ID && gym != null) return Gym.NOTIF_ID to gym
    Kitchen.summaryNotification(this)?.let { return Kitchen.SUMMARY_ID to it }
    return gym?.let { Gym.NOTIF_ID to it }
  }

  private fun postForeground() {
    fgPick()?.let { startFg(it.first, it.second) }
  }

  private fun startFg(id: Int, n: android.app.Notification): Boolean {
    return try {
      ServiceCompat.startForeground(
        this, id, n,
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK else 0,
      )
      fgId = id
      true
    } catch (_: Exception) {
      false
    }
  }

  /** Com o app na frente o card vermelho já avisa: sem notificação. */
  private fun postAlert(a: Alert) {
    val nm = NotificationManagerCompat.from(this)
    if (Kitchen.appVisible) nm.cancel(Kitchen.alertNotifId(a.id))
    else if (nm.areNotificationsEnabled()) nm.notify(Kitchen.alertNotifId(a.id), alertNotification(a))
  }

  private fun alertNotification(a: Alert) =
    if (a.id == Gym.ID) Gym.alertNotification(this, a.occ, a.label) else Kitchen.alertNotification(this, a.id, a.occ, a.name, a.label)

  private fun alive(a: Alert) = alerts.any { it === a }

  private fun ring(a: Alert) {
    if (!alive(a)) return
    if (System.currentTimeMillis() - a.startedAt >= Kitchen.ALERT_WINDOW_MS) {
      dropAlert(a.id)
      return
    }
    if (a.sound) beep()
    vibrate()
    if (a.sound && a.voice) handler.postDelayed({ if (alive(a)) speak("${a.name}: ${a.label}") }, 1_200)
    handler.postDelayed({ ring(a) }, REPEAT_MS)
  }

  private fun beep() {
    val tg = tone ?: try {
      ToneGenerator(AudioManager.STREAM_ALARM, 100).also { tone = it }
    } catch (_: Exception) {
      return
    }
    // três bipes curtos: dá para ouvir com exaustor ligado sem virar um alarme
    for (i in 0 until 3) handler.postDelayed({ runCatching { tg.startTone(ToneGenerator.TONE_PROP_BEEP, 180) } }, i * 330L)
  }

  private fun vibrate() {
    val v = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      getSystemService(VibratorManager::class.java).defaultVibrator
    } else {
      @Suppress("DEPRECATION")
      getSystemService(Vibrator::class.java)
    }
    val attrs = AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).build()
    @Suppress("DEPRECATION")
    runCatching { v.vibrate(VibrationEffect.createWaveform(longArrayOf(0, 250, 120, 250), -1), attrs) }
  }

  private fun speak(text: String) {
    val engine = tts
    if (engine != null && ttsReady) {
      engine.speak(text, TextToSpeech.QUEUE_ADD, Bundle().apply { putInt(TextToSpeech.Engine.KEY_PARAM_STREAM, AudioManager.STREAM_ALARM) }, "k${System.nanoTime()}")
      return
    }
    pendingSpeech.add(text)
    if (engine != null) return
    tts = TextToSpeech(this) { status ->
      val t = tts ?: return@TextToSpeech
      if (status != TextToSpeech.SUCCESS) {
        pendingSpeech.clear()
        return@TextToSpeech
      }
      val br = Locale.forLanguageTag("pt-BR")
      if (t.isLanguageAvailable(br) >= TextToSpeech.LANG_AVAILABLE) t.language = br
      t.setAudioAttributes(
        AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build(),
      )
      ttsReady = true
      val queued = pendingSpeech.toList()
      pendingSpeech.clear()
      queued.forEach { speak(it) }
    }
  }

  private fun acquireWake() {
    if (wakeLock?.isHeld == true) return
    val pm = getSystemService(PowerManager::class.java)
    wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "relogio:kitchen").apply { acquire(Kitchen.ALERT_WINDOW_MS + 15_000) }
  }

  private fun dropAlert(id: String) {
    if (alerts.removeAll { it.id == id }) NotificationManagerCompat.from(this).cancel(Kitchen.alertNotifId(id))
    if (alerts.isEmpty()) finishAll()
  }

  private fun dropStale() {
    val list = Kitchen.watches(this)
    alerts.filter { a ->
      if (a.id == Gym.ID) return@filter !Gym.alertLive(this, a.occ)
      val w = list.find { it.id == a.id }
      w == null || !w.running || a.occ in w.acked
    }.forEach { dropAlert(it.id) }
    if (alerts.isNotEmpty()) postForeground()
  }

  private fun finishAll() {
    handler.removeCallbacksAndMessages(null)
    alerts.forEach { NotificationManagerCompat.from(this).cancel(Kitchen.alertNotifId(it.id)) }
    alerts.clear()
    tone?.release(); tone = null
    tts?.shutdown(); tts = null; ttsReady = false
    pendingSpeech.clear()
    wakeLock?.let { if (it.isHeld) it.release() }
    wakeLock = null
    // o sistema republica a notificação destacada após stopForeground, por cima de um cancel
    // logo em seguida: sem resumo ela precisa sair junto (REMOVE), senão fica presa
    val fg = fgPick()
    if (fg != null) startFg(fg.first, fg.second)
    ServiceCompat.stopForeground(this, if (fg != null) ServiceCompat.STOP_FOREGROUND_DETACH else ServiceCompat.STOP_FOREGROUND_REMOVE)
    instance = null
    stopSelf()
    // fora do serviço, a notificação do treino só sai do vermelho aqui
    if (fg?.first != Gym.NOTIF_ID) Gym.showOngoing(this)
  }

  override fun onDestroy() {
    handler.removeCallbacksAndMessages(null)
    tone?.release(); tone = null
    tts?.shutdown(); tts = null
    wakeLock?.let { if (it.isHeld) it.release() }
    if (instance === this) instance = null
    super.onDestroy()
  }
}

/** Roda no processo do app, onde vive o [KitchenService]. */
class KitchenActionReceiver : BroadcastReceiver() {
  companion object {
    const val ACTION_FIRE = "expo.modules.clocknative.KITCHEN_FIRE"
    const val ACTION_ACK = "expo.modules.clocknative.KITCHEN_ACK"
    const val ACTION_SNOOZE = "expo.modules.clocknative.KITCHEN_SNOOZE"
    const val ACTION_GYM_DONE = "expo.modules.clocknative.GYM_DONE"
    const val ACTION_GYM_SKIP = "expo.modules.clocknative.GYM_SKIP"
    const val ACTION_GYM_EXTEND = "expo.modules.clocknative.GYM_EXTEND"

    fun pending(ctx: Context, action: String, id: String, occ: Long, code: Int): PendingIntent =
      PendingIntent.getBroadcast(
        ctx, code,
        Intent(ctx, KitchenActionReceiver::class.java)
          .setAction(action)
          .setData(Uri.parse("clock://kitchen/$id/$occ"))
          .putExtra("id", id).putExtra("occ", occ),
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
      )
  }

  override fun onReceive(ctx: Context, intent: Intent) {
    val id = intent.getStringExtra("id") ?: intent.getStringExtra(Scheduler.EXTRA_ID) ?: return
    when (intent.action) {
      ACTION_ACK, ACTION_GYM_SKIP -> if (id == Gym.ID) Gym.skip(ctx) else {
        Kitchen.ack(ctx, id, intent.getLongExtra("occ", -1))
        KitchenService.drop(id)
      }
      ACTION_SNOOZE, ACTION_GYM_EXTEND -> if (id == Gym.ID) Gym.extend(ctx) else {
        Kitchen.snooze(ctx, id, intent.getLongExtra("occ", -1))
        KitchenService.drop(id)
      }
      ACTION_GYM_DONE -> Gym.done(ctx)
      else -> if (id == Gym.ID) Gym.onFire(ctx) else Kitchen.onFire(ctx, id)
    }
  }
}
