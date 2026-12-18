package com.example.engine.ocrpipeline

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.ColorMatrix
import android.graphics.ColorMatrixColorFilter
import android.graphics.Matrix
import android.graphics.Paint
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.Text
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.devanagari.DevanagariTextRecognizerOptions
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

enum class OcrLanguageMode(val label: String) {
  AUTO("Auto (EN + HI/MR)"),
  ENGLISH("English (Latin)"),
  HINDI("Hindi (Devanagari)"),
  MARATHI("Marathi (Devanagari)"),
}

@Serializable
data class WordConfidence(
  val word: String,
  val confidence: Float,
)

data class OcrPageOutput(
  val rawText: String,
  val avgConfidence: Float, // -1f if engine does not expose numeric confidence
  val wordConfidences: List<WordConfidence>,
  val wordConfidenceJson: String,
  val engineUsed: String,
)

/**
 * Pure offline image preprocessing for scanned pages (always writes derivatives, never overwrites originals).
 */
object BitmapPreprocessor {
  fun rotateBitmap(source: Bitmap, degrees: Float): Bitmap {
    if (degrees % 360f == 0f) return source
    val matrix = Matrix().apply { postRotate(degrees) }
    return Bitmap.createBitmap(source, 0, 0, source.width, source.height, matrix, true)
  }

  /**
   * Four-corner perspective crop/rectification using Android Matrix.setPolyToPoly.
   * Corners are normalized [0f..1f] in order: topLeft, topRight, bottomRight, bottomLeft.
   */
  fun perspectiveCrop(
    source: Bitmap,
    tlX: Float, tlY: Float,
    trX: Float, trY: Float,
    brX: Float, brY: Float,
    blX: Float, blY: Float,
  ): Bitmap {
    val w = source.width.toFloat()
    val h = source.height.toFloat()
    val src = floatArrayOf(
      tlX * w, tlY * h,
      trX * w, trY * h,
      brX * w, brY * h,
      blX * w, blY * h,
    )
    val outW = maxOf(200, ((trX - tlX).coerceAtLeast(0.2f) * w).toInt())
    val outH = maxOf(200, ((blY - tlY).coerceAtLeast(0.2f) * h).toInt())
    val dst = floatArrayOf(
      0f, 0f,
      outW.toFloat(), 0f,
      outW.toFloat(), outH.toFloat(),
      0f, outH.toFloat(),
    )
    val matrix = Matrix()
    matrix.setPolyToPoly(src, 0, dst, 0, 4)
    val result = Bitmap.createBitmap(outW, outH, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(result)
    canvas.drawBitmap(source, matrix, Paint(Paint.FILTER_BITMAP_FLAG))
    return result
  }

  /**
   * High-contrast document enhancement (grayscale + contrast boost + mild brightness lift)
   * for low-light or shadowed paper scans before OCR.
   */
  fun enhanceDocumentContrast(source: Bitmap, contrast: Float = 1.45f, brightness: Float = -18f): Bitmap {
    val out = Bitmap.createBitmap(source.width, source.height, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(out)
    val paint = Paint()
    val gray = ColorMatrix().apply { setSaturation(0f) }
    val scale = contrast
    val translate = brightness + 128f * (1f - scale)
    val boost = ColorMatrix(
      floatArrayOf(
        scale, 0f, 0f, 0f, translate,
        0f, scale, 0f, 0f, translate,
        0f, 0f, scale, 0f, translate,
        0f, 0f, 0f, 1f, 0f,
      )
    )
    gray.postConcat(boost)
    paint.colorFilter = ColorMatrixColorFilter(gray)
    canvas.drawBitmap(source, 0f, 0f, paint)
    return out
  }
}

/**
 * Offline ML Kit Text Recognition wrapper supporting bundled Latin & Devanagari models (P2-S3).
 * Never fabricates confidence (Rule R4): reports actual ML Kit word confidence when available,
 * or -1f ("unverified") if a line/element reports null confidence.
 */
class OcrEngine {
  private val latinRecognizer by lazy {
    TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)
  }
  private val devanagariRecognizer by lazy {
    TextRecognition.getClient(DevanagariTextRecognizerOptions.Builder().build())
  }
  private val json = Json { encodeDefaults = true }

  suspend fun recognizeBitmap(bitmap: Bitmap, mode: OcrLanguageMode): OcrPageOutput {
    val image = InputImage.fromBitmap(bitmap, 0)
    return when (mode) {
      OcrLanguageMode.ENGLISH -> {
        val result = runRecognizer(latinRecognizer, image)
        buildOutput(result, "MLKit-Latin-Offline")
      }
      OcrLanguageMode.HINDI, OcrLanguageMode.MARATHI -> {
        val result = runRecognizer(devanagariRecognizer, image)
        buildOutput(result, "MLKit-Devanagari-Offline (${mode.name})")
      }
      OcrLanguageMode.AUTO -> {
        val devResult = runRecognizer(devanagariRecognizer, image)
        val latResult = runRecognizer(latinRecognizer, image)
        val devHasDevanagari = devResult.text.any { it in '\u0900'..'\u097F' }
        val chosen = if (devHasDevanagari || devResult.text.length >= latResult.text.length) {
          devResult to "MLKit-Auto(Devanagari+Latin)"
        } else {
          latResult to "MLKit-Auto(Latin)"
        }
        buildOutput(chosen.first, chosen.second)
      }
    }
  }

  private fun buildOutput(result: Text, engine: String): OcrPageOutput {
    val words = mutableListOf<WordConfidence>()
    val confidences = mutableListOf<Float>()
    for (block in result.textBlocks) {
      for (line in block.lines) {
        for (element in line.elements) {
          val c = element.confidence ?: -1f
          if (c >= 0f) confidences += c
          words += WordConfidence(word = element.text, confidence = c)
        }
      }
    }
    val avg = if (confidences.isEmpty()) -1f else confidences.average().toFloat()
    return OcrPageOutput(
      rawText = result.text,
      avgConfidence = avg,
      wordConfidences = words,
      wordConfidenceJson = json.encodeToString(words),
      engineUsed = engine,
    )
  }

  private suspend fun runRecognizer(
    recognizer: com.google.mlkit.vision.text.TextRecognizer,
    image: InputImage,
  ): Text = suspendCancellableCoroutine { cont ->
    recognizer.process(image)
      .addOnSuccessListener { text ->
        if (cont.isActive) cont.resume(text)
      }
      .addOnFailureListener { exc ->
        if (cont.isActive) cont.resumeWithException(exc)
      }
  }
}
