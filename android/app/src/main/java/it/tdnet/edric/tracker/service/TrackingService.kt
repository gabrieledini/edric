package it.tdnet.edric.tracker.service

import android.annotation.SuppressLint
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.location.Location
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import com.google.android.gms.location.FusedLocationProviderClient
import com.google.android.gms.location.LocationCallback
import com.google.android.gms.location.LocationRequest
import com.google.android.gms.location.LocationResult
import com.google.android.gms.location.LocationServices
import com.google.android.gms.location.Priority
import it.tdnet.edric.tracker.EdricApp
import it.tdnet.edric.tracker.R
import it.tdnet.edric.tracker.core.PointBuffer
import it.tdnet.edric.tracker.core.RecordingWindow
import it.tdnet.edric.tracker.core.TrackPoint
import it.tdnet.edric.tracker.core.isFresh
import it.tdnet.edric.tracker.ui.MainActivity
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import java.time.Instant
import java.time.format.DateTimeFormatter
import java.util.UUID

data class ServiceState(
    val recording: Boolean = false,
    val pointsTotal: Int = 0,
    val queued: Int = 0,
    val lastSentAt: Long? = null,
)

/** Foreground service di tipo location: un fix ogni 60 s, batch su Firestore, heartbeat ogni 15 min. */
class TrackingService : Service() {

    companion object {
        const val ACTION_START = "it.tdnet.edric.tracker.action.START"
        const val ACTION_STOP = "it.tdnet.edric.tracker.action.STOP"

        private const val TAG = "TrackingService"
        private const val CHANNEL_ID = "recording"
        private const val NOTIFICATION_ID = 1
        private const val INTERVAL_MS = 60_000L
        private const val TICK_MS = 30_000L
        private const val HEARTBEAT_MS = 15 * 60_000L

        private val _state = MutableStateFlow(ServiceState())
        val state: StateFlow<ServiceState> = _state

        fun start(ctx: Context) {
            ContextCompat.startForegroundService(ctx, Intent(ctx, TrackingService::class.java).setAction(ACTION_START))
        }

        fun stop(ctx: Context) {
            try {
                ctx.startService(Intent(ctx, TrackingService::class.java).setAction(ACTION_STOP))
            } catch (e: IllegalStateException) {
                Log.w(TAG, "Impossibile fermare il servizio dal background", e)
            }
        }
    }

    private val app get() = application as EdricApp
    private val handler = Handler(Looper.getMainLooper())
    private val buffer = PointBuffer()
    private lateinit var fused: FusedLocationProviderClient
    private var recording = false
    private var pointsTotal = 0

    private val locationCallback = object : LocationCallback() {
        override fun onLocationResult(result: LocationResult) {
            result.locations.forEach(::onFix)
        }
    }

    private val ticker = object : Runnable {
        override fun run() {
            val now = System.currentTimeMillis()
            if (!RecordingWindow.isOpen(Instant.ofEpochMilli(now))) {
                stopTrip()
                return
            }
            if (buffer.dueForFlush(now)) flush(buffer.drain())
            handler.postDelayed(this, TICK_MS)
        }
    }

    private val heartbeat = object : Runnable {
        override fun run() {
            val status = DeviceStatus.collect(this@TrackingService) + ("queued" to (buffer.size + app.repo.pendingWrites))
            app.repo.writeHeartbeat(app.prefs.deviceId, System.currentTimeMillis(), status)
            handler.postDelayed(this, HEARTBEAT_MS)
        }
    }

    override fun onCreate() {
        super.onCreate()
        fused = LocationServices.getFusedLocationProviderClient(this)
        createChannel()
        app.repo.onChange = { handler.post { publishState() } }
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_START -> startTrip(restart = false)
            ACTION_STOP -> stopTrip()
            else -> {
                // Riavvio da parte del sistema (START_STICKY): riprendi solo se c'era un viaggio attivo.
                if (app.prefs.activeTripId != null) startTrip(restart = true) else stopSelf()
            }
        }
        return START_STICKY
    }

    private fun startTrip(restart: Boolean) {
        if (recording) return
        val prefs = app.prefs
        val now = System.currentTimeMillis()
        val nowInstant = Instant.ofEpochMilli(now)
        val close = RecordingWindow.closeOf(nowInstant)

        // Un viaggio rimasto aperto da un giorno precedente non si riprende.
        val stale = prefs.activeTripId != null &&
            Instant.ofEpochMilli(prefs.tripStartedAt).atZone(RecordingWindow.ZONE).toLocalDate() !=
            nowInstant.atZone(RecordingWindow.ZONE).toLocalDate()
        if (stale) prefs.activeTripId = null

        // startForeground va chiamato subito: dopo startForegroundService, fermarsi prima
        // di averlo chiamato fa chiudere l'app dal sistema.
        try {
            ServiceCompat.startForeground(
                this, NOTIFICATION_ID, buildNotification(), ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION,
            )
        } catch (e: Exception) {
            Log.w(TAG, "startForeground negato", e)
            app.repo.writeEvent(prefs.deviceId, now, "service_start_denied", mapOf("error" to e.javaClass.simpleName))
            stopSelf()
            return
        }

        if (close == null) {
            Log.i(TAG, "Fuori finestra di registrazione: non avvio")
            prefs.activeTripId = null
            ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
            stopSelf()
            return
        }

        val resumed = prefs.activeTripId != null
        if (!resumed) {
            val tripId = UUID.randomUUID().toString()
            prefs.activeTripId = tripId
            prefs.tripStartedAt = now
            app.repo.startTrip(tripId, prefs.deviceId, prefs.label, now)
        } else {
            app.repo.writeEvent(prefs.deviceId, now, if (restart) "service_restart" else "service_start")
        }
        app.repo.upsertDevice(prefs.deviceId, prefs.label)

        recording = true
        StopAlarm.schedule(this, close)
        requestLocation()
        handler.post(heartbeat)
        handler.postDelayed(ticker, TICK_MS)
        publishState()
    }

    @SuppressLint("MissingPermission") // permesso verificato dalla UI; SecurityException gestita sotto
    private fun requestLocation() {
        val request = LocationRequest.Builder(Priority.PRIORITY_HIGH_ACCURACY, INTERVAL_MS)
            .setMinUpdateIntervalMillis(INTERVAL_MS)
            .setWaitForAccurateLocation(false)
            .build()
        try {
            fused.requestLocationUpdates(request, locationCallback, Looper.getMainLooper())
        } catch (e: SecurityException) {
            Log.w(TAG, "Permesso posizione mancante", e)
            app.repo.writeEvent(app.prefs.deviceId, System.currentTimeMillis(), "permission_missing")
            stopTrip()
        }
    }

    private fun onFix(loc: Location) {
        if (!recording) return
        val now = System.currentTimeMillis()
        if (!isFresh(loc.time, now)) return
        if (!RecordingWindow.isOpen(Instant.ofEpochMilli(loc.time))) {
            stopTrip()
            return
        }
        val point = TrackPoint(
            ts = loc.time,
            lat = loc.latitude,
            lon = loc.longitude,
            acc = if (loc.hasAccuracy()) loc.accuracy else null,
            speed = if (loc.hasSpeed()) loc.speed else null,
            bearing = if (loc.hasBearing()) loc.bearing else null,
            alt = if (loc.hasAltitude()) loc.altitude else null,
        )
        pointsTotal++
        buffer.add(point, now)?.let(::flush)
        publishState()
    }

    private fun flush(points: List<TrackPoint>) {
        val tripId = app.prefs.activeTripId ?: return
        app.repo.writeBatch(app.prefs.deviceId, tripId, points, System.currentTimeMillis())
    }

    private fun stopTrip() {
        val prefs = app.prefs
        handler.removeCallbacks(ticker)
        handler.removeCallbacks(heartbeat)
        fused.removeLocationUpdates(locationCallback)
        StopAlarm.cancel(this)
        flush(buffer.drain())
        prefs.activeTripId?.let { app.repo.stopTrip(it, System.currentTimeMillis()) }
        prefs.activeTripId = null
        recording = false
        publishState()
        ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
        stopSelf()
    }

    private fun publishState() {
        val s = ServiceState(
            recording = recording,
            pointsTotal = pointsTotal,
            queued = buffer.size + app.repo.pendingWrites,
            lastSentAt = app.repo.lastBatchAckAt,
        )
        _state.value = s
        if (recording) {
            getSystemService(NotificationManager::class.java).notify(NOTIFICATION_ID, buildNotification())
        }
    }

    private fun createChannel() {
        val channel = NotificationChannel(CHANNEL_ID, getString(R.string.channel_name), NotificationManager.IMPORTANCE_LOW)
        getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
    }

    private fun buildNotification(): Notification {
        val s = _state.value
        val last = s.lastSentAt?.let {
            DateTimeFormatter.ofPattern("HH:mm").withZone(RecordingWindow.ZONE).format(Instant.ofEpochMilli(it))
        } ?: "–"
        val text = getString(R.string.notification_text, pointsTotal, buffer.size + app.repo.pendingWrites, last)
        val open = PendingIntent.getActivity(
            this, 0, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE,
        )
        val stop = PendingIntent.getService(
            this, 1, Intent(this, TrackingService::class.java).setAction(ACTION_STOP), PendingIntent.FLAG_IMMUTABLE,
        )
        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle(getString(R.string.notification_title))
            .setContentText(text)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setContentIntent(open)
            .addAction(0, getString(R.string.stop), stop)
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
            .build()
    }

    override fun onDestroy() {
        handler.removeCallbacksAndMessages(null)
        fused.removeLocationUpdates(locationCallback)
        if (recording) flush(buffer.drain())
        app.repo.onChange = null
        recording = false
        _state.value = _state.value.copy(recording = false)
        super.onDestroy()
    }
}
