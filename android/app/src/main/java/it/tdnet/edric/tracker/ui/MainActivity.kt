package it.tdnet.edric.tracker.ui

import android.Manifest
import android.annotation.SuppressLint
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputMethodManager
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.core.widget.doAfterTextChanged
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.repeatOnLifecycle
import it.tdnet.edric.tracker.BuildConfig
import it.tdnet.edric.tracker.EdricApp
import it.tdnet.edric.tracker.R
import it.tdnet.edric.tracker.core.RecordingWindow
import it.tdnet.edric.tracker.core.TripResume
import it.tdnet.edric.tracker.databinding.ActivityMainBinding
import it.tdnet.edric.tracker.service.DeviceStatus
import it.tdnet.edric.tracker.service.ServiceState
import it.tdnet.edric.tracker.service.TrackingService
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.launch
import java.time.Instant
import java.time.format.DateTimeFormatter

class MainActivity : AppCompatActivity() {

    private lateinit var b: ActivityMainBinding
    private val app get() = application as EdricApp

    private val requestForeground = registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { refresh() }
    private val requestSingle = registerForActivityResult(ActivityResultContracts.RequestPermission()) { refresh() }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        b = ActivityMainBinding.inflate(layoutInflater)
        setContentView(b.root)

        b.labelInput.setText(app.prefs.label)
        // In touch mode toccare un pulsante non toglie il focus al campo: il nome si valuta
        // dal testo corrente e si salva con «Fatto», all'avvio del viaggio e in onPause.
        b.labelInput.setOnFocusChangeListener { _, hasFocus -> if (!hasFocus) saveLabel() }
        b.labelInput.doAfterTextChanged { refresh() }
        b.labelInput.setOnEditorActionListener { v, actionId, _ ->
            if (actionId == EditorInfo.IME_ACTION_DONE) {
                saveLabel()
                v.clearFocus()
                (getSystemService(INPUT_METHOD_SERVICE) as InputMethodManager).hideSoftInputFromWindow(v.windowToken, 0)
            }
            false
        }

        b.btnFine.setOnClickListener {
            requestForeground.launch(arrayOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION))
        }
        b.btnBackground.setOnClickListener { requestSingle.launch(Manifest.permission.ACCESS_BACKGROUND_LOCATION) }
        b.btnNotifications.setOnClickListener {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) requestSingle.launch(Manifest.permission.POST_NOTIFICATIONS)
        }
        b.btnBattery.setOnClickListener { requestIgnoreBatteryOptimizations() }
        b.btnRetry.setOnClickListener { app.signIn() }

        b.btnStartStop.setOnClickListener {
            if (app.prefs.activeTripId != null || TrackingService.state.value.recording) {
                TrackingService.stop(this)
            } else if (RecordingWindow.isOpen(Instant.now())) {
                saveLabel()
                TrackingService.start(this)
            }
            b.root.postDelayed({ refresh() }, 500)
        }

        b.footer.text = getString(R.string.footer, BuildConfig.VERSION_NAME, app.prefs.deviceId.take(8))

        lifecycleScope.launch {
            repeatOnLifecycle(Lifecycle.State.STARTED) {
                TrackingService.state.combine(app.signedIn) { s, signed -> s to signed }
                    .collect { (s, _) -> render(s) }
            }
        }
    }

    override fun onResume() {
        super.onResume()
        // Se il sistema ha chiuso il servizio durante un viaggio, riaprire l'app lo riprende.
        val prefs = app.prefs
        if (app.signedIn.value &&
            TripResume.shouldResume(prefs.activeTripId, prefs.tripStartedAt, TrackingService.state.value.recording, Instant.now())
        ) {
            TrackingService.start(this)
        }
        refresh()
    }

    override fun onPause() {
        saveLabel()
        super.onPause()
    }

    private fun currentLabel() = b.labelInput.text?.toString()?.trim().orEmpty()

    private fun saveLabel() {
        val label = currentLabel()
        if (label != app.prefs.label) {
            app.prefs.label = label
            if (label.isNotEmpty()) app.repo.upsertDevice(app.prefs.deviceId, label)
        }
        refresh()
    }

    @SuppressLint("BatteryLife")
    private fun requestIgnoreBatteryOptimizations() {
        val intent = Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:$packageName"))
        try {
            startActivity(intent)
        } catch (e: Exception) {
            startActivity(Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS))
        }
    }

    private fun granted(p: String) = ContextCompat.checkSelfPermission(this, p) == PackageManager.PERMISSION_GRANTED

    private fun refresh() = render(TrackingService.state.value)

    private fun render(s: ServiceState) {
        val perm = DeviceStatus.locationPermission(this)
        val fine = perm != "none"
        val background = perm == "background"
        val notifications = Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU || granted(Manifest.permission.POST_NOTIFICATIONS)
        val battery = DeviceStatus.batteryOptimizationIgnored(this)
        val signedIn = app.signedIn.value

        b.btnFine.apply { isEnabled = !fine; text = getString(if (fine) R.string.perm_fine_ok else R.string.perm_fine) }
        b.btnBackground.apply { isEnabled = fine && !background; text = getString(if (background) R.string.perm_bg_ok else R.string.perm_bg) }
        b.btnNotifications.apply { isEnabled = !notifications; text = getString(if (notifications) R.string.perm_notif_ok else R.string.perm_notif) }
        b.btnBattery.apply { isEnabled = !battery; text = getString(if (battery) R.string.perm_battery_ok else R.string.perm_battery) }
        b.btnRetry.isEnabled = !signedIn
        b.btnRetry.text = getString(if (signedIn) R.string.firebase_ok else R.string.firebase_retry)

        val active = s.recording || app.prefs.activeTripId != null
        val windowOpen = RecordingWindow.isOpen(Instant.now())
        val labelOk = currentLabel().isNotEmpty()
        b.btnStartStop.text = getString(if (active) R.string.stop_trip else R.string.start_trip)
        b.btnStartStop.isEnabled = active || (background && windowOpen && labelOk && signedIn)
        b.hint.text = when {
            active -> ""
            !labelOk -> getString(R.string.hint_label)
            !background -> getString(R.string.hint_permissions)
            !signedIn -> getString(R.string.hint_firebase)
            !windowOpen -> getString(R.string.hint_window)
            else -> ""
        }

        val last = s.lastSentAt?.let {
            DateTimeFormatter.ofPattern("HH:mm").withZone(RecordingWindow.ZONE).format(Instant.ofEpochMilli(it))
        } ?: "–"
        b.status.text = getString(
            R.string.status,
            getString(if (s.recording) R.string.status_recording else R.string.status_idle),
            s.pointsTotal, s.queued, last,
        )
    }
}
