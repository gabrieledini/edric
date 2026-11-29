package it.tdnet.edric.tracker

import android.app.Application
import android.util.Log
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.firestore.FirebaseFirestore
import it.tdnet.edric.tracker.data.FirestoreRepo
import it.tdnet.edric.tracker.data.Prefs
import it.tdnet.edric.tracker.service.ExitInfoReporter
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow

class EdricApp : Application() {
    lateinit var prefs: Prefs
        private set
    lateinit var repo: FirestoreRepo
        private set

    private val _signedIn = MutableStateFlow(false)
    /** true quando l'utente anonimo Firebase è disponibile (serve per scrivere). */
    val signedIn: StateFlow<Boolean> = _signedIn

    override fun onCreate() {
        super.onCreate()
        prefs = Prefs(this)
        val auth = FirebaseAuth.getInstance()
        repo = FirestoreRepo(FirebaseFirestore.getInstance(), BuildConfig.SPACE_KEY) { auth.currentUser?.uid }
        if (auth.currentUser != null) onSignedIn() else signIn()
    }

    /** Accesso anonimo; al primo avvio serve la rete. Richiamabile dalla UI se è fallito. */
    fun signIn() {
        val auth = FirebaseAuth.getInstance()
        if (auth.currentUser != null) {
            onSignedIn()
            return
        }
        auth.signInAnonymously().addOnCompleteListener {
            if (it.isSuccessful) onSignedIn() else Log.w("EdricApp", "Accesso anonimo fallito", it.exception)
        }
    }

    private fun onSignedIn() {
        if (_signedIn.value) return
        _signedIn.value = true
        repo.writeEvent(prefs.deviceId, System.currentTimeMillis(), "app_start")
        ExitInfoReporter.report(this, prefs, repo)
        if (prefs.label.isNotBlank()) repo.upsertDevice(prefs.deviceId, prefs.label)
    }
}
