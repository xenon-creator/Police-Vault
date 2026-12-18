package com.example.feature.evidencecamera

import android.Manifest
import android.annotation.SuppressLint
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.location.Location
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageCapture
import androidx.camera.core.ImageCaptureException
import androidx.camera.core.ImageProxy
import androidx.camera.core.Preview
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.outlined.CameraAlt
import androidx.compose.material.icons.outlined.GpsFixed
import androidx.compose.material.icons.outlined.GpsOff
import androidx.compose.material.icons.outlined.Map
import androidx.compose.material.icons.outlined.PhotoCamera
import androidx.compose.material.icons.outlined.VerifiedUser
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Tab
import androidx.compose.material3.TabRow
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import androidx.lifecycle.compose.LocalLifecycleOwner
import com.example.core.common.TimeUtil
import com.example.core.database.EvidenceCaptureEntity
import com.example.core.database.VaultRepository
import com.example.core.designsystem.AlertAmber
import com.example.core.designsystem.CrimsonAlert
import com.example.core.designsystem.DisclaimerBanner
import com.example.core.designsystem.EmptyVaultState
import com.example.core.designsystem.EmeraldVerified
import com.example.core.designsystem.Gold
import com.example.core.designsystem.HashChip
import com.example.core.designsystem.SectionHeader
import com.example.core.designsystem.StatusPill
import com.example.core.security.IntegrityCheckResult
import com.google.android.gms.location.LocationServices
import com.google.android.gms.location.Priority
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.ByteArrayOutputStream
import java.io.File

enum class CaptureGpsMode(val label: String) {
  VERIFIED_FIX("Verified Fix (<=25m)"),
  CAPTURE_NOW("Capture Now (Any Fix)"),
  NO_LOCATION("No Location / Offline"),
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun EvidenceCameraScreen(
  captures: List<EvidenceCaptureEntity>,
  repository: VaultRepository,
  actorName: String,
  onBack: () -> Unit,
  onShareFile: (File, String) -> Unit,
  onStatusMessage: (String) -> Unit,
) {
  val context = LocalContext.current
  val lifecycleOwner = LocalLifecycleOwner.current
  val scope = rememberCoroutineScope()

  var tabIndex by remember { mutableStateOf(0) }
  var gpsMode by remember { mutableStateOf(CaptureGpsMode.CAPTURE_NOW) }
  var manualLandmark by remember { mutableStateOf("") }
  var notes by remember { mutableStateOf("") }
  var currentLocation by remember { mutableStateOf<Location?>(null) }
  var locationPermissionState by remember {
    mutableStateOf(
      ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_FINE_LOCATION) ==
        PackageManager.PERMISSION_GRANTED
    )
  }
  var hasCameraPerm by remember {
    mutableStateOf(
      ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) ==
        PackageManager.PERMISSION_GRANTED
    )
  }
  var imageCapture by remember { mutableStateOf<ImageCapture?>(null) }

  val permLauncher = rememberLauncherForActivityResult(
    ActivityResultContracts.RequestMultiplePermissions()
  ) { map ->
    hasCameraPerm = map[Manifest.permission.CAMERA] == true ||
      ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED
    locationPermissionState = map[Manifest.permission.ACCESS_FINE_LOCATION] == true ||
      map[Manifest.permission.ACCESS_COARSE_LOCATION] == true
  }

  @SuppressLint("MissingPermission")
  fun fetchForegroundFix() {
    if (!locationPermissionState) return
    val client = LocationServices.getFusedLocationProviderClient(context)
    client.getCurrentLocation(Priority.PRIORITY_HIGH_ACCURACY, null)
      .addOnSuccessListener { loc ->
        if (loc != null) currentLocation = loc
        else onStatusMessage("GPS fix currently unavailable indoors/offline — capture proceeds without fabricating coordinates.")
      }
      .addOnFailureListener {
        onStatusMessage("Location provider unavailable.")
      }
  }

  Scaffold(
    topBar = {
      TopAppBar(
        title = { Text("Evidence Camera & Geo-Vault") },
        navigationIcon = {
          IconButton(onClick = onBack) {
            Icon(Icons.AutoMirrored.Outlined.ArrowBack, contentDescription = "Back")
          }
        },
      )
    },
  ) { pad ->
    Column(modifier = Modifier.fillMaxSize().padding(pad)) {
      TabRow(selectedTabIndex = tabIndex) {
        Tab(selected = tabIndex == 0, onClick = { tabIndex = 0 }, text = { Text("Capture") })
        Tab(selected = tabIndex == 1, onClick = { tabIndex = 1 }, text = { Text("Gallery (${captures.size})") })
        Tab(selected = tabIndex == 2, onClick = { tabIndex = 2 }, text = { Text("Accuracy Map") })
      }

      when (tabIndex) {
        0 -> {
          LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
          ) {
            item {
              DisclaimerBanner(
                text = "Foreground-only GPS. Coordinates are approximate unless independently validated. Denying location never blocks photo capture.",
              )
            }
            item {
              Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                OutlinedButton(
                  onClick = {
                    permLauncher.launch(
                      arrayOf(
                        Manifest.permission.CAMERA,
                        Manifest.permission.ACCESS_FINE_LOCATION,
                        Manifest.permission.ACCESS_COARSE_LOCATION,
                      )
                    )
                  },
                  modifier = Modifier.weight(1f).height(48.dp).testTag("evcam_perms_btn"),
                ) {
                  Text("Grant Cam / GPS")
                }
                OutlinedButton(
                  onClick = { fetchForegroundFix() },
                  enabled = locationPermissionState && gpsMode != CaptureGpsMode.NO_LOCATION,
                  modifier = Modifier.weight(1f).height(48.dp).testTag("evcam_refresh_gps_btn"),
                ) {
                  Icon(
                    if (currentLocation != null) Icons.Outlined.GpsFixed else Icons.Outlined.GpsOff,
                    contentDescription = null,
                    modifier = Modifier.size(18.dp),
                  )
                  Spacer(modifier = Modifier.width(6.dp))
                  Text("Check GPS")
                }
              }
            }

            item {
              Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                CaptureGpsMode.entries.forEach { m ->
                  FilterChip(
                    selected = gpsMode == m,
                    onClick = { gpsMode = m },
                    label = { Text(m.label) },
                  )
                }
              }
            }

            item {
              val loc = currentLocation
              val isMock = loc?.let {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) it.isMock
                else @Suppress("DEPRECATION") it.isFromMockProvider
              } ?: false
              Card(
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
              ) {
                Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                  Text(
                    text = if (gpsMode == CaptureGpsMode.NO_LOCATION || !locationPermissionState || loc == null) {
                      "GPS: Unavailable (${if (!locationPermissionState) "Permission not granted" else gpsMode.name})"
                    } else {
                      "GPS: ${"%.5f".format(loc.latitude)}, ${"%.5f".format(loc.longitude)} (±${loc.accuracy.toInt()} m)"
                    },
                    style = MaterialTheme.typography.titleSmall,
                    color = if (loc != null && gpsMode != CaptureGpsMode.NO_LOCATION) EmeraldVerified else AlertAmber,
                  )
                  if (isMock) {
                    Text("WARNING: Mock location provider detected on device.", color = CrimsonAlert, style = MaterialTheme.typography.labelMedium)
                  }
                  Text("Clock: ${TimeUtil.captureTimestamp().deviceTimeRaw}", style = MaterialTheme.typography.labelSmall)
                }
              }
            }

            if (hasCameraPerm) {
              item {
                Box(modifier = Modifier.fillMaxWidth().height(230.dp)) {
                  val previewView = remember { PreviewView(context) }
                  DisposableEffect(lifecycleOwner) {
                    val future = ProcessCameraProvider.getInstance(context)
                    future.addListener({
                      val provider = future.get()
                      val preview = Preview.Builder().build().apply {
                        surfaceProvider = previewView.surfaceProvider
                      }
                      val cap = ImageCapture.Builder().build()
                      imageCapture = cap
                      runCatching {
                        provider.unbindAll()
                        provider.bindToLifecycle(lifecycleOwner, CameraSelector.DEFAULT_BACK_CAMERA, preview, cap)
                      }
                    }, ContextCompat.getMainExecutor(context))
                    onDispose { runCatching { future.get().unbindAll() } }
                  }
                  AndroidView(factory = { previewView }, modifier = Modifier.fillMaxSize())
                }
              }
            }

            item {
              OutlinedTextField(
                value = manualLandmark,
                onValueChange = { manualLandmark = it },
                label = { Text("Manual Landmark Note (stored separately from auto)") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth().testTag("evcam_landmark_input"),
              )
              Spacer(modifier = Modifier.height(8.dp))
              OutlinedTextField(
                value = notes,
                onValueChange = { notes = it },
                label = { Text("Scene / Incident Notes") },
                minLines = 2,
                modifier = Modifier.fillMaxWidth().testTag("evcam_notes_input"),
              )
            }

            item {
              fun saveCapturedBytes(jpegBytes: ByteArray) {
                scope.launch {
                  val useLoc = if (gpsMode == CaptureGpsMode.NO_LOCATION || !locationPermissionState) null else currentLocation
                  val isMock = useLoc?.let {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) it.isMock
                    else @Suppress("DEPRECATION") it.isFromMockProvider
                  } ?: false
                  val locSrc = when {
                    gpsMode == CaptureGpsMode.NO_LOCATION -> "NO_LOCATION"
                    !locationPermissionState -> "PERMISSION_DENIED"
                    useLoc == null -> "UNAVAILABLE"
                    gpsMode == CaptureGpsMode.VERIFIED_FIX && useLoc.accuracy <= 25f -> "VERIFIED_FIX"
                    else -> "CAPTURE_NOW"
                  }
                  val saved = repository.saveEvidenceCapture(
                    imageBytes = jpegBytes,
                    lat = useLoc?.latitude,
                    lon = useLoc?.longitude,
                    accuracyM = useLoc?.accuracy,
                    locationSource = locSrc,
                    isMockLocation = isMock,
                    landmarkLabel = manualLandmark.takeIf { it.isNotBlank() },
                    landmarkStatus = if (manualLandmark.isNotBlank()) "MANUAL_ONLY" else "UNAVAILABLE",
                    landmarkSource = if (manualLandmark.isNotBlank()) "OFFICER_MANUAL" else null,
                    manualLandmarkNote = manualLandmark,
                    notes = notes,
                    caseId = null,
                    officerRef = actorName,
                  )
                  onStatusMessage("Captured immutable original (${saved.originalSha256.take(12)}…) + stamped derivative.")
                }
              }

              Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                Button(
                  onClick = {
                    val cap = imageCapture
                    if (hasCameraPerm && cap != null) {
                      cap.takePicture(
                        ContextCompat.getMainExecutor(context),
                        object : ImageCapture.OnImageCapturedCallback() {
                          override fun onCaptureSuccess(image: ImageProxy) {
                            val buf = image.planes[0].buffer
                            val bytes = ByteArray(buf.remaining())
                            buf.get(bytes)
                            image.close()
                            saveCapturedBytes(bytes)
                          }
                          override fun onError(exception: ImageCaptureException) {
                            onStatusMessage("Camera capture error: ${exception.message}")
                          }
                        },
                      )
                    } else {
                      onStatusMessage("Grant Camera permission or use Synthetic Evidence Photo for offline test.")
                    }
                  },
                  modifier = Modifier.weight(1f).height(50.dp).testTag("evcam_capture_btn"),
                ) {
                  Icon(Icons.Outlined.PhotoCamera, contentDescription = null)
                  Spacer(modifier = Modifier.width(6.dp))
                  Text("Capture Evidence")
                }
                OutlinedButton(
                  onClick = {
                    saveCapturedBytes(generateSyntheticSceneJpeg())
                  },
                  modifier = Modifier.height(50.dp).testTag("evcam_synthetic_capture_btn"),
                ) {
                  Text("+Test Photo")
                }
              }
            }
          }
        }

        1 -> {
          var verifyResult by remember { mutableStateOf<Pair<String, IntegrityCheckResult>?>(null) }
          LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
          ) {
            if (verifyResult != null) {
              item {
                DisclaimerBanner(
                  text = "${verifyResult!!.first}: ${verifyResult!!.second.message}",
                  isWarning = !verifyResult!!.second.matches,
                )
              }
            }
            if (captures.isEmpty()) {
              item {
                EmptyVaultState(
                  title = "No Evidence Captures Yet",
                  hint = "Captured photos create an immutable encrypted original plus a stamped derivative with parent SHA-256.",
                  icon = Icons.Outlined.CameraAlt,
                )
              }
            } else {
              items(captures, key = { it.captureId }) { cap ->
                EvidenceCaptureCard(
                  capture = cap,
                  repository = repository,
                  onVerify = {
                    scope.launch {
                      val res = repository.verifyObjectIntegrity(cap.captureId, cap.originalPath, cap.originalSha256, actorName)
                      verifyResult = cap.captureId to res
                    }
                  },
                  onExportManifest = {
                    val sheet = buildString {
                      appendLine("EVIDENCE CAPTURE MANIFEST")
                      appendLine("Capture ID: ${cap.captureId}")
                      appendLine("Time: ${cap.deviceTimeRaw} (Clock Flag: ${cap.clockFlag})")
                      appendLine("Location Mode: ${cap.locationSource}")
                      appendLine("Coords: ${cap.lat ?: "UNAVAILABLE"}, ${cap.lon ?: "UNAVAILABLE"} (±${cap.accuracyM ?: "N/A"} m)")
                      appendLine("Manual Landmark: ${cap.manualLandmarkNote.ifBlank { "None" }}")
                      appendLine("Original SHA-256: ${cap.originalSha256}")
                      appendLine("Stamped Derivative SHA-256: ${cap.stampedDerivativeSha256 ?: "N/A"}")
                      appendLine("Disclaimer: Hash supports file integrity only; coordinates approximate unless independently validated.")
                    }
                    val f = repository.fileStore.createExportFile(cap.captureId, "${cap.captureId}_manifest.txt", sheet.toByteArray())
                    onShareFile(f, "text/plain")
                  },
                )
              }
            }
          }
        }

        2 -> {
          LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
          ) {
            item {
              DisclaimerBanner(
                text = "Accuracy Circle Map (P4-S4): Uncertain coordinates are rendered as uncertainty circles, never exact building pins.",
              )
            }
            val geoCaptures = captures.filter { it.lat != null && it.lon != null }
            item {
              Card(
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                modifier = Modifier.fillMaxWidth().height(240.dp),
              ) {
                if (geoCaptures.isEmpty()) {
                  EmptyVaultState(
                    title = "No Geo-Tagged Captures",
                    hint = "Captures without GPS are listed in the chronological schedule below as UNAVAILABLE.",
                    icon = Icons.Outlined.Map,
                  )
                } else {
                  val minLat = geoCaptures.minOf { it.lat!! }
                  val maxLat = geoCaptures.maxOf { it.lat!! }
                  val minLon = geoCaptures.minOf { it.lon!! }
                  val maxLon = geoCaptures.maxOf { it.lon!! }
                  Canvas(modifier = Modifier.fillMaxSize().padding(24.dp)) {
                    val latSpan = (maxLat - minLat).takeIf { it > 0.0001 } ?: 0.01
                    val lonSpan = (maxLon - minLon).takeIf { it > 0.0001 } ?: 0.01
                    geoCaptures.forEachIndexed { idx, cap ->
                      val x = (((cap.lon!! - minLon) / lonSpan).toFloat() * size.width).coerceIn(20f, size.width - 20f)
                      val y = (size.height - ((cap.lat!! - minLat) / latSpan).toFloat() * size.height).coerceIn(20f, size.height - 20f)
                      val radiusPx = ((cap.accuracyM ?: 35f).coerceIn(15f, 120f) * 0.6f)
                      drawCircle(
                        color = Gold.copy(alpha = 0.22f),
                        radius = radiusPx,
                        center = Offset(x, y),
                      )
                      drawCircle(
                        color = Gold,
                        radius = radiusPx,
                        center = Offset(x, y),
                        style = Stroke(width = 2f),
                      )
                      drawCircle(color = EmeraldVerified, radius = 6f, center = Offset(x, y))
                    }
                  }
                }
              }
            }
            item {
              SectionHeader("Chronological Location Schedule (${captures.size})")
            }
            items(captures, key = { it.captureId }) { cap ->
              Card(
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
              ) {
                Column(modifier = Modifier.padding(12.dp)) {
                  Text("${cap.captureId} • ${cap.deviceTimeRaw}", style = MaterialTheme.typography.titleSmall)
                  Text(
                    text = if (cap.lat != null && cap.lon != null) {
                      "Lat ${"%.5f".format(cap.lat)}, Lon ${"%.5f".format(cap.lon)} (±${cap.accuracyM?.toInt() ?: "?"}m) | ${cap.locationSource}"
                    } else {
                      "Coordinates: UNAVAILABLE (${cap.locationSource})"
                    },
                    style = MaterialTheme.typography.bodySmall,
                  )
                }
              }
            }
          }
        }
      }
    }
  }
}

@Composable
private fun EvidenceCaptureCard(
  capture: EvidenceCaptureEntity,
  repository: VaultRepository,
  onVerify: () -> Unit,
  onExportManifest: () -> Unit,
) {
  var thumb by remember(capture.captureId) { mutableStateOf<Bitmap?>(null) }
  androidx.compose.runtime.LaunchedEffect(capture.captureId) {
    withContext(Dispatchers.IO) {
      val path = capture.stampedDerivativePath ?: capture.originalPath
      runCatching {
        val bytes = repository.fileStore.readBytes(path)
        thumb = BitmapFactory.decodeByteArray(bytes, 0, bytes.size)
      }
    }
  }
  Card(
    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
    border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
  ) {
    Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
      thumb?.let { bmp ->
        Image(
          bitmap = bmp.asImageBitmap(),
          contentDescription = "Stamped evidence photo ${capture.captureId}",
          contentScale = ContentScale.Crop,
          modifier = Modifier.fillMaxWidth().height(170.dp),
        )
      }
      Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
        Text(capture.captureId, fontWeight = FontWeight.SemiBold)
        StatusPill(label = capture.locationSource, color = if (capture.lat != null) EmeraldVerified else AlertAmber)
      }
      Text("Captured: ${capture.deviceTimeRaw} (${capture.clockFlag})", style = MaterialTheme.typography.labelMedium)
      if (capture.manualLandmarkNote.isNotBlank()) {
        Text("Landmark Note: ${capture.manualLandmarkNote}", style = MaterialTheme.typography.bodySmall)
      }
      HashChip(sha256 = capture.originalSha256)
      Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
        OutlinedButton(onClick = onVerify, modifier = Modifier.weight(1f).height(48.dp)) {
          Icon(Icons.Outlined.VerifiedUser, contentDescription = null, modifier = Modifier.size(16.dp))
          Spacer(modifier = Modifier.width(4.dp))
          Text("Verify Original")
        }
        OutlinedButton(onClick = onExportManifest, modifier = Modifier.weight(1f).height(48.dp)) {
          Text("Export Manifest")
        }
      }
    }
  }
}

private fun generateSyntheticSceneJpeg(): ByteArray {
  val bmp = Bitmap.createBitmap(960, 640, Bitmap.Config.ARGB_8888)
  val canvas = Canvas(bmp)
  canvas.drawColor(Color.rgb(30, 36, 46))
  val p = Paint(Paint.ANTI_ALIAS_FLAG).apply {
    color = Color.rgb(200, 164, 93)
    textSize = 32f
  }
  canvas.drawText("SYNTHETIC EVIDENCE TEST PHOTO (R12)", 40f, 120f, p)
  p.color = Color.WHITE
  p.textSize = 24f
  canvas.drawText("Marker #1 • Reference Scale Card", 40f, 190f, p)
  val baos = ByteArrayOutputStream()
  bmp.compress(Bitmap.CompressFormat.JPEG, 92, baos)
  bmp.recycle()
  return baos.toByteArray()
}
