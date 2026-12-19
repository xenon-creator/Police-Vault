package com.codelancer.policevault;

import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.OpenableColumns;
import android.util.Base64;
import android.util.Log;
import android.view.WindowManager;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONArray;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.List;

/**
 * Bridges Android "Open with Police Vault" / Share intents to the web layer and
 * exposes the screenshot-blocking secure flag.
 */
@CapacitorPlugin(name = "VaultNative")
public class VaultNativePlugin extends Plugin {

    private static final String TAG = "VaultNative";
    private static final int MAX_FILE_BYTES = 50 * 1024 * 1024;
    private static final int MAX_FILES_PER_INTENT = 25;

    private final List<JSObject> pending = new ArrayList<>();
    private Intent lastCapturedIntent = null;

    @Override
    public void load() {
        Intent intent = getActivity() != null ? getActivity().getIntent() : null;
        Log.d(TAG, "load() action=" + (intent != null ? intent.getAction() : "null"));
        if (intent != null && lastCapturedIntent == null) {
            captureIntent(intent);
            lastCapturedIntent = intent;
        }
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        if (intent == null) return;
        Log.d(TAG, "handleOnNewIntent action=" + intent.getAction() + " same=" + (intent == lastCapturedIntent));
        if (intent == lastCapturedIntent) return;
        captureIntent(intent);
        lastCapturedIntent = intent;
        if (!pending.isEmpty()) {
            Log.d(TAG, "delivering " + pending.size() + " file(s) to web layer");
            notifyListeners("incoming", new JSObject());
        }
    }

    @PluginMethod
    public void getPendingFiles(PluginCall call) {
        JSObject ret = new JSObject();
        JSONArray arr = new JSArray();
        for (JSObject item : pending) {
            arr.put(item);
        }
        pending.clear();
        ret.put("files", arr);
        call.resolve(ret);
    }

    @PluginMethod
    public void setSecure(PluginCall call) {
        boolean secure = call.getBoolean("secure", true);
        if (getActivity() != null) {
            getActivity().runOnUiThread(() -> {
                if (secure) {
                    getActivity().getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
                } else {
                    getActivity().getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SECURE);
                }
            });
        }
        call.resolve();
    }

    private void captureIntent(Intent intent) {
        if (intent == null || intent.getAction() == null) return;
        String action = intent.getAction();
        try {
            if (Intent.ACTION_VIEW.equals(action)) {
                Uri data = intent.getData();
                if (data != null) addUri(data, intent);
            } else if (Intent.ACTION_SEND.equals(action)) {
                Uri stream = getStreamExtra(intent);
                if (stream != null) {
                    addUri(stream, intent);
                } else {
                    CharSequence text = intent.getCharSequenceExtra(Intent.EXTRA_TEXT);
                    if (text != null && text.length() > 0) {
                        addSharedText(text.toString());
                    }
                }
            } else if (Intent.ACTION_SEND_MULTIPLE.equals(action)) {
                ArrayList<Uri> uris = intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM);
                if (uris != null) {
                    for (Uri uri : uris) {
                        if (pending.size() >= MAX_FILES_PER_INTENT) break;
                        addUri(uri, intent);
                    }
                }
            }
        } catch (Exception e) {
            Log.w(TAG, "captureIntent failed for action " + action, e);
        }
    }

    @SuppressWarnings("deprecation")
    private Uri getStreamExtra(Intent intent) {
        Object raw = intent.getParcelableExtra(Intent.EXTRA_STREAM);
        if (raw instanceof Uri) return (Uri) raw;
        if (intent.getClipData() != null && intent.getClipData().getItemCount() > 0) {
            return intent.getClipData().getItemAt(0).getUri();
        }
        return null;
    }

    private String mimeFromIntent(Intent intent, String fallback) {
        String type = intent != null ? intent.getType() : null;
        if (type != null && !type.trim().isEmpty() && !"*/*".equals(type)) return type;
        return fallback;
    }

    private void addUri(Uri uri, Intent intent) {
        if (uri == null) return;
        try {
            String name = resolveDisplayName(uri);
            String mime = getContext().getContentResolver().getType(uri);
            if (mime == null || mime.trim().isEmpty() || "application/octet-stream".equals(mime)) {
                mime = mimeFromIntent(intent, "application/octet-stream");
            }
            byte[] bytes = readUriBytes(uri);
            if (bytes == null) {
                Log.w(TAG, "Skipping unreadable or oversized URI: " + uri);
                return;
            }
            JSObject file = new JSObject();
            file.put("name", name);
            file.put("mime", mime);
            file.put("size", bytes.length);
            file.put("base64", Base64.encodeToString(bytes, Base64.NO_WRAP));
            pending.add(file);
            Log.d(TAG, "Queued " + name + " (" + bytes.length + " bytes, " + mime + ")");
        } catch (SecurityException e) {
            Log.w(TAG, "No permission to read URI: " + uri, e);
        } catch (Exception e) {
            Log.w(TAG, "Failed to read URI: " + uri, e);
        }
    }

    private void addSharedText(String text) {
        byte[] bytes = text.getBytes(java.nio.charset.StandardCharsets.UTF_8);
        if (bytes.length > MAX_FILE_BYTES) return;
        JSObject file = new JSObject();
        file.put("name", "shared_text.txt");
        file.put("mime", "text/plain");
        file.put("size", bytes.length);
        file.put("base64", Base64.encodeToString(bytes, Base64.NO_WRAP));
        pending.add(file);
        Log.d(TAG, "Queued shared text (" + bytes.length + " bytes)");
    }

    private String resolveDisplayName(Uri uri) {
        String fallback = uri.getLastPathSegment() != null ? uri.getLastPathSegment() : "shared_file";
        try (Cursor cursor = getContext().getContentResolver()
                .query(uri, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) {
            if (cursor != null && cursor.moveToFirst()) {
                int idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                if (idx >= 0) {
                    String name = cursor.getString(idx);
                    if (name != null && !name.trim().isEmpty()) return name;
                }
            }
        } catch (Exception ignored) {
            // use fallback
        }
        return fallback;
    }

    private byte[] readUriBytes(Uri uri) throws Exception {
        InputStream in = null;
        try {
            try {
                in = getContext().getContentResolver().openInputStream(uri);
            } catch (Exception resolverError) {
                if ("file".equalsIgnoreCase(uri.getScheme()) && uri.getPath() != null) {
                    File direct = new File(uri.getPath());
                    Log.d(TAG, "ContentResolver failed, trying direct file: " + direct);
                    in = new FileInputStream(direct);
                } else {
                    throw resolverError;
                }
            }
            if (in == null) return null;
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buffer = new byte[8192];
            int total = 0;
            int read;
            while ((read = in.read(buffer)) != -1) {
                total += read;
                if (total > MAX_FILE_BYTES) return null;
                out.write(buffer, 0, read);
            }
            return out.toByteArray();
        } finally {
            if (in != null) {
                try {
                    in.close();
                } catch (Exception ignored) {
                    // close best effort
                }
            }
        }
    }
}
