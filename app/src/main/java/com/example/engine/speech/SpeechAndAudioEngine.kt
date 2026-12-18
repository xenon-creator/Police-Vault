package com.example.engine.speech

import android.content.Context
import android.media.MediaRecorder
import android.os.Build
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import java.io.File
import java.util.Locale

data class TtsLanguagePackStatus(
  val code: String,
  val label: String,
  val offlineReady: Boolean,
  val detail: String,
)

class OfflineTtsController(context: Context) {
  private var tts: TextToSpeech? = null
  private val _isReady = MutableStateFlow(false)
  val isReady: StateFlow<Boolean> = _isReady.asStateFlow()

  private val _isSpeaking = MutableStateFlow(false)
  val isSpeaking: StateFlow<Boolean> = _isSpeaking.asStateFlow()

  private val _languageStatuses = MutableStateFlow<List<TtsLanguagePackStatus>>(emptyList())
  val languageStatuses: StateFlow<List<TtsLanguagePackStatus>> = _languageStatuses.asStateFlow()

  init {
    tts = TextToSpeech(context.applicationContext) { status ->
      val ok = status == TextToSpeech.SUCCESS
      _isReady.value = ok
      if (ok) {
        refreshLanguageStatuses()
        tts?.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
          override fun onStart(utteranceId: String?) {
            _isSpeaking.value = true
          }
          override fun onDone(utteranceId: String?) {
            _isSpeaking.value = false
          }
          @Deprecated("Deprecated in Java")
          override fun onError(utteranceId: String?) {
            _isSpeaking.value = false
          }
        })
      }
    }
  }

  fun refreshLanguageStatuses() {
    val engine = tts ?: return
    val locales = listOf(
      "en" to Locale("en", "IN"),
      "hi" to Locale("hi", "IN"),
      "mr" to Locale("mr", "IN"),
    )
    _languageStatuses.value = locales.map { (code, loc) ->
      val avail = runCatching { engine.isLanguageAvailable(loc) }.getOrDefault(TextToSpeech.LANG_MISSING_DATA)
      val ready = avail >= TextToSpeech.LANG_AVAILABLE
      TtsLanguagePackStatus(
        code = code,
        label = when (code) {
          "hi" -> "Hindi (हिन्दी)"
          "mr" -> "Marathi (मराठी)"
          else -> "English (India)"
        },
        offlineReady = ready,
        detail = if (ready) "TTS voice available on device" else "Voice pack not installed on device TTS engine",
      )
    }
  }

  fun speak(text: String, languageCode: String, rate: Float = 1.0f) {
    val engine = tts ?: return
    val locale = when (languageCode) {
      "hi" -> Locale("hi", "IN")
      "mr" -> Locale("mr", "IN")
      else -> Locale("en", "IN")
    }
    engine.language = locale
    engine.setSpeechRate(rate.coerceIn(0.6f, 1.8f))
    engine.speak(text, TextToSpeech.QUEUE_FLUSH, null, "pv_tts_${System.currentTimeMillis()}")
  }

  fun stop() {
    tts?.stop()
    _isSpeaking.value = false
  }

  fun shutdown() {
    tts?.stop()
    tts?.shutdown()
  }
}

class AudioNoteRecorder(private val context: Context) {
  private var recorder: MediaRecorder? = null
  private var tempFile: File? = null
  private var startMs: Long = 0L

  fun startRecording(): File {
    val outFile = File.createTempFile("audio_note_", ".m4a", context.cacheDir)
    val mr = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      MediaRecorder(context)
    } else {
      @Suppress("DEPRECATION")
      MediaRecorder()
    }
    mr.apply {
      setAudioSource(MediaRecorder.AudioSource.MIC)
      setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
      setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
      setAudioEncodingBitRate(96_000)
      setAudioSamplingRate(44_100)
      setOutputFile(outFile.absolutePath)
      prepare()
      start()
    }
    recorder = mr
    tempFile = outFile
    startMs = System.currentTimeMillis()
    return outFile
  }

  fun stopRecording(): Pair<File, Long>? {
    val file = tempFile ?: return null
    val duration = (System.currentTimeMillis() - startMs).coerceAtLeast(1L)
    runCatching {
      recorder?.stop()
    }
    runCatching {
      recorder?.release()
    }
    recorder = null
    tempFile = null
    return file to duration
  }
}
