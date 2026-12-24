package com.timetabletown.app;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.IOException;
import java.io.OutputStream;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.RejectedExecutionException;

@CapacitorPlugin(name = "MediaStore")
public class MediaStorePlugin extends Plugin {

    private final ExecutorService ioExecutor = Executors.newSingleThreadExecutor();

    @PluginMethod
    public void saveImageToGallery(final PluginCall call) {
        final String dataUrl = call.getString("dataUrl");
        final String filename = call.getString("filename", "timetable-town-poster.png");
        final String album = call.getString("album", "课表小镇");

        if (dataUrl == null || dataUrl.isEmpty()) {
            call.reject("Missing image dataUrl");
            return;
        }

        final Context context = getContext();
        if (context == null) {
            call.reject("Missing plugin context");
            return;
        }
        final Context appContext = context.getApplicationContext();

        try {
            ioExecutor.execute(() -> {
                Uri insertedUri = null;
                ContentResolver resolver = null;
                try {
                    String base64Part = dataUrl;
                    int commaIdx = dataUrl.indexOf(',');
                    if (commaIdx >= 0) {
                        base64Part = dataUrl.substring(commaIdx + 1);
                    }
                    byte[] imageBytes = Base64.decode(base64Part, Base64.DEFAULT);

                    resolver = appContext.getContentResolver();
                    ContentValues values = new ContentValues();
                    values.put(MediaStore.Images.Media.DISPLAY_NAME, filename);
                    values.put(MediaStore.Images.Media.MIME_TYPE, "image/png");
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                        values.put(
                            MediaStore.Images.Media.RELATIVE_PATH,
                            Environment.DIRECTORY_PICTURES + "/" + album
                        );
                        values.put(MediaStore.Images.Media.IS_PENDING, 1);
                    }

                    insertedUri = resolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values);
                    if (insertedUri == null) {
                        call.reject("Failed to create MediaStore entry");
                        return;
                    }

                    try (OutputStream out = resolver.openOutputStream(insertedUri)) {
                        if (out == null) {
                            throw new IOException("Failed to open output stream");
                        }
                        out.write(imageBytes);
                        out.flush();
                    }

                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                        ContentValues doneValues = new ContentValues();
                        doneValues.put(MediaStore.Images.Media.IS_PENDING, 0);
                        resolver.update(insertedUri, doneValues, null, null);
                    }

                    JSObject ret = new JSObject();
                    ret.put("uri", insertedUri.toString());
                    ret.put("path", "Pictures/" + album + "/" + filename);
                    call.resolve(ret);
                } catch (Exception e) {
                    if (insertedUri != null && resolver != null) {
                        try {
                            resolver.delete(insertedUri, null, null);
                        } catch (Exception ignored) {
                            // Best-effort cleanup of orphaned IS_PENDING=1 entry
                        }
                    }
                    call.reject("Save image failed: " + e.getMessage(), e);
                }
            });
        } catch (RejectedExecutionException e) {
            call.reject("MediaStore plugin is shutting down", e);
        }
    }

    @Override
    protected void handleOnDestroy() {
        ioExecutor.shutdown();
        super.handleOnDestroy();
    }
}
