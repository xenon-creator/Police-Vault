package com.example.feature.scanner

import android.Manifest
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.ImageFormat
import android.graphics.Matrix
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageCapture
import androidx.camera.core.ImageCaptureException
import androidx.camera.core.ImageProxy
import androidx.camera.core.Preview
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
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
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.RotateRight
import androidx.compose.material.icons.outlined.ArrowUpward
import androidx.compose.material.icons.outlined.AutoFixHigh
import androidx.compose.material.icons.outlined.CameraAlt
import androidx.compose.material.icons.outlined.Delete
import androidx.compose.material.icons.outlined.DocumentScanner
import androidx.compose.material.icons.outlined.PhotoLibrary
import androidx.compose.material.icons.outlined.Save
import androidx.compose.material.icons.outlined.TextFields
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import androidx.lifecycle.compose.LocalLifecycleOwner
import com.example.ScanPageItem
import com.example.core.designsystem.DevanagariFontFamily
import com.example.core.designsystem.DisclaimerBanner
import com.example.core.designsystem.EmptyVaultState
import com.example.core.designsystem.EmeraldVerified
import com.example.core.designsystem.Gold
import com.example.core.designsystem.SectionHeader
import com.example.core.designsystem.StatusPill
import com.example.engine.ocrpipeline.OcrLanguageMode

@Composable
fun ScannerScreen(
  pages: List<ScanPageItem>,
  ocrBusy: Boolean,
  onAddBitmap: (Bitmap) -> Unit,
  onAddUri: (android.net.Uri) -> Unit,
  onAddSamplePage: () -> Unit,
  onRotatePage: (String) -> Unit,
  onEnhancePage: (String) -> Unit,
  onMovePageUp: (String) -> Unit,
  onRemovePage: (String) -> Unit,
  onRunOcr: (OcrLanguageMode) -> Unit,
  onSaveSession: (title: String, langLabel: String) -> Unit,
) {
  val context = LocalContext.current
  val lifecycleOwner = LocalLifecycleOwner.current

  var hasCameraPerm by remember {
    mutableStateOf(
      ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) ==
        PackageManager.PERMISSION_GRANTED
    )
  }
  var showCameraPreview by remember { mutableStateOf(false) }
  var selectedMode by remember { mutableStateOf(OcrLanguageMode.AUTO) }
  var docTitle by remember { mutableStateOf("") }
  var selectedPageIdx by remember { mutableStateOf(0) }
  var imageCapture by remember { mutableStateOf<ImageCapture?>(null) }

  val permLauncher = rememberLauncherForActivityResult(
    ActivityResultContracts.RequestPermission()
  ) { granted ->
    hasCameraPerm = granted
    if (granted) showCameraPreview = true
  }

  val photoPicker = rememberLauncherForActivityResult(
    ActivityResultContracts.PickMultipleVisualMedia(maxItems = 10)
  ) { uris ->
    uris.forEach { onAddUri(it) }
  }

  LazyColumn(
    modifier = Modifier.fillMaxSize().testTag("scanner_lazy_list"),
    contentPadding = PaddingValues(16.dp),
    verticalArrangement = Arrangement.spacedBy(14.dp),
  ) {
    item {
      SectionHeader(
        title = "Document Scanner & Offline OCR",
        trailing = { StatusPill(label = "AIRPLANE SAFE", color = EmeraldVerified) },
      )
    }

    item {
      Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
      ) {
        Button(
          onClick = {
            if (hasCameraPerm) showCameraPreview = !showCameraPreview
            else permLauncher.launch(Manifest.permission.CAMERA)
          },
          modifier = Modifier.weight(1f).height(48.dp).testTag("scan_camera_toggle"),
        ) {
          Icon(Icons.Outlined.CameraAlt, contentDescription = null, modifier = Modifier.size(18.dp))
          Spacer(modifier = Modifier.width(6.dp))
          Text(if (showCameraPreview) "Hide Cam" else "Camera")
        }
        OutlinedButton(
          onClick = {
            photoPicker.launch(
              PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)
            )
          },
          modifier = Modifier.weight(1f).height(48.dp).testTag("scan_gallery_picker"),
        ) {
          Icon(Icons.Outlined.PhotoLibrary, contentDescription = null, modifier = Modifier.size(18.dp))
          Spacer(modifier = Modifier.width(6.dp))
          Text("Gallery")
        }
        OutlinedButton(
          onClick = onAddSamplePage,
          modifier = Modifier.height(48.dp).testTag("scan_sample_page"),
        ) {
          Text("+Sample")
        }
      }
    }

    if (showCameraPreview && hasCameraPerm) {
      item {
        Card(
          shape = RoundedCornerShape(16.dp),
          border = BorderStroke(1.dp, Gold.copy(alpha = 0.5f)),
        ) {
          Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Box(modifier = Modifier.fillMaxWidth().height(260.dp)) {
              val previewView = remember { PreviewView(context) }
              DisposableEffect(lifecycleOwner) {
                val future = ProcessCameraProvider.getInstance(context)
                val executor = ContextCompat.getMainExecutor(context)
                future.addListener({
                  val provider = future.get()
                  val preview = Preview.Builder().build().apply {
                    surfaceProvider = previewView.surfaceProvider
                  }
                  val capture = ImageCapture.Builder()
                    .setCaptureMode(ImageCapture.CAPTURE_MODE_MINIMIZE_LATENCY)
                    .build()
                  imageCapture = capture
                  runCatching {
                    provider.unbindAll()
                    provider.bindToLifecycle(
                      lifecycleOwner,
                      CameraSelector.DEFAULT_BACK_CAMERA,
                      preview,
                      capture,
                    )
                  }
                }, executor)
                onDispose {
                  runCatching { future.get().unbindAll() }
                }
              }
              AndroidView(factory = { previewView }, modifier = Modifier.fillMaxSize())
            }
            Button(
              onClick = {
                val cap = imageCapture ?: return@Button
                cap.takePicture(
                  ContextCompat.getMainExecutor(context),
                  object : ImageCapture.OnImageCapturedCallback() {
                    override fun onCaptureSuccess(image: ImageProxy) {
                      val bmp = imageProxyToBitmap(image)
                      image.close()
                      if (bmp != null) onAddBitmap(bmp)
                    }
                    override fun onError(exception: ImageCaptureException) {}
                  },
                )
              },
              modifier = Modifier.fillMaxWidth().padding(12.dp).height(48.dp).testTag("scan_capture_page_btn"),
            ) {
              Text("Capture Page (${pages.size + 1})")
            }
          }
        }
      }
    }

    if (pages.isEmpty()) {
      item {
        EmptyVaultState(
          title = "No Pages in Scan Session",
          hint = "Capture pages with CameraX, pick images via Photo Picker, or add a synthetic sample page. Originals are preserved untouched.",
          icon = Icons.Outlined.DocumentScanner,
        )
      }
    } else {
      item {
        SectionHeader("Page Strip (${pages.size})")
        Spacer(modifier = Modifier.height(8.dp))
        LazyRow(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
          itemsIndexed(pages, key = { _, p -> p.pageId }) { idx, page ->
            val selected = idx == selectedPageIdx.coerceIn(0, pages.lastIndex)
            Card(
              modifier = Modifier
                .width(120.dp)
                .clickable { selectedPageIdx = idx }
                .testTag("scan_page_thumb_$idx"),
              border = BorderStroke(if (selected) 2.dp else 1.dp, if (selected) Gold else MaterialTheme.colorScheme.outline),
            ) {
              Column(modifier = Modifier.padding(6.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Image(
                  bitmap = page.displayBitmap.asImageBitmap(),
                  contentDescription = "Scanned page ${idx + 1}",
                  contentScale = ContentScale.Crop,
                  modifier = Modifier.fillMaxWidth().height(90.dp).clip(RoundedCornerShape(6.dp)),
                )
                Text(
                  text = "P${idx + 1}" + if (page.enhanced) " • Enh" else "",
                  style = MaterialTheme.typography.labelSmall,
                )
                Row(horizontalArrangement = Arrangement.SpaceBetween, modifier = Modifier.fillMaxWidth()) {
                  IconButton(onClick = { onRotatePage(page.pageId) }) {
                    Icon(Icons.AutoMirrored.Outlined.RotateRight, contentDescription = "Rotate", modifier = Modifier.size(18.dp))
                  }
                  IconButton(onClick = { onEnhancePage(page.pageId) }) {
                    Icon(Icons.Outlined.AutoFixHigh, contentDescription = "Enhance", modifier = Modifier.size(18.dp))
                  }
                  IconButton(onClick = { onRemovePage(page.pageId) }) {
                    Icon(Icons.Outlined.Delete, contentDescription = "Remove", modifier = Modifier.size(18.dp))
                  }
                }
                if (idx > 0) {
                  OutlinedButton(
                    onClick = { onMovePageUp(page.pageId) },
                    modifier = Modifier.fillMaxWidth().height(48.dp),
                  ) {
                    Icon(Icons.Outlined.ArrowUpward, contentDescription = "Move Earlier", modifier = Modifier.size(16.dp))
                  }
                }
              }
            }
          }
        }
      }

      item {
        SectionHeader("Offline OCR Language")
        Spacer(modifier = Modifier.height(6.dp))
        LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
          itemsIndexed(OcrLanguageMode.entries) { _, mode ->
            FilterChip(
              selected = selectedMode == mode,
              onClick = { selectedMode = mode },
              label = { Text(mode.label) },
              modifier = Modifier.testTag("ocr_lang_${mode.name}"),
            )
          }
        }
        Spacer(modifier = Modifier.height(8.dp))
        Button(
          onClick = { onRunOcr(selectedMode) },
          enabled = !ocrBusy,
          modifier = Modifier.fillMaxWidth().height(48.dp).testTag("run_offline_ocr_btn"),
        ) {
          if (ocrBusy) {
            CircularProgressIndicator(modifier = Modifier.size(18.dp), strokeWidth = 2.dp)
            Spacer(modifier = Modifier.width(8.dp))
            Text("Running Offline ML Kit OCR…")
          } else {
            Icon(Icons.Outlined.TextFields, contentDescription = null, modifier = Modifier.size(18.dp))
            Spacer(modifier = Modifier.width(8.dp))
            Text("Run Offline OCR (${pages.size} Page(s))")
          }
        }
      }

      val activePage = pages.getOrNull(selectedPageIdx.coerceIn(0, pages.lastIndex))
      if (activePage?.ocrOutput != null) {
        item {
          val ocr = activePage.ocrOutput
          Card(
            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
          ) {
            Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
              Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
              ) {
                Text("Page ${selectedPageIdx + 1} OCR Preview", style = MaterialTheme.typography.titleMedium)
                val confText = if (ocr.avgConfidence >= 0f) {
                  "Conf: ${(ocr.avgConfidence * 100).toInt()}%"
                } else {
                  "Conf: Unverified"
                }
                StatusPill(label = confText, color = Gold)
              }
              Text(
                text = ocr.rawText.ifBlank { "(No text detected on this page)" },
                fontFamily = DevanagariFontFamily,
                style = MaterialTheme.typography.bodyMedium,
              )
              Text(
                text = "Engine: ${ocr.engineUsed}",
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
              )
            }
          }
        }
      }

      item {
        OutlinedTextField(
          value = docTitle,
          onValueChange = { docTitle = it },
          label = { Text("Scan Document Title") },
          placeholder = { Text("e.g., Spot Panchnama Scan CR-41") },
          singleLine = true,
          modifier = Modifier.fillMaxWidth().testTag("scan_title_input"),
        )
        Spacer(modifier = Modifier.height(8.dp))
        Button(
          onClick = { onSaveSession(docTitle, selectedMode.name) },
          modifier = Modifier.fillMaxWidth().height(50.dp).testTag("save_scan_vault_btn"),
        ) {
          Icon(Icons.Outlined.Save, contentDescription = null, modifier = Modifier.size(18.dp))
          Spacer(modifier = Modifier.width(8.dp))
          Text("Save Originals + OCR to Encrypted Vault", fontWeight = FontWeight.SemiBold)
        }
      }
    }

    item {
      DisclaimerBanner(
        text = "Rule R1 & R2: Original captures are hashed (SHA-256) and stored read-only. Contrast/rotation edits never overwrite originals.",
      )
    }
  }
}

private fun imageProxyToBitmap(image: ImageProxy): Bitmap? {
  if (image.format != ImageFormat.JPEG) return null
  val buffer = image.planes[0].buffer
  val bytes = ByteArray(buffer.remaining())
  buffer.get(bytes)
  val raw = BitmapFactory.decodeByteArray(bytes, 0, bytes.size) ?: return null
  val rot = image.imageInfo.rotationDegrees
  if (rot == 0) return raw
  val m = Matrix().apply { postRotate(rot.toFloat()) }
  return Bitmap.createBitmap(raw, 0, 0, raw.width, raw.height, m, true)
}
