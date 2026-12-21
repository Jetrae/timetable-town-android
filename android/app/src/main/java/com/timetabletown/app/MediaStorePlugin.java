package com.timetabletown.app;

import android.content.ContentResolver;
import android.content.ContentValues;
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
import java.io.OutputStream;

@CapacitorPlugin(name = "MediaStore")
public class MediaStorePlugin extends Plugin {

    @PluginMethod
    public void saveImageToGallery(PluginCall call) {
        String dataUrl = call.getString("dataUrl");
        String filename = call.getString("filename", "timetable-town-poster.png");
        String album = call.getString("album", "课表小镇");

        if (dataUrl == null || dataUrl.isEmpty()) {
            call.reject("Missing image dataUrl");
            return;
        }

        try {
            String base64Part = dataUrl;
            int commaIdx = dataUrl.indexOf(',');
            if (commaIdx >= 0) {
                base64Part = dataUrl.substring(commaIdx + 1);
            }
            byte[] imageBytes = Base64.decode(base64Part, Base64.DEFAULT);

            ContentResolver resolver = getContext().getContentResolver();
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

            Uri uri = resolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values);
            if (uri == null) {
                call.reject("Failed to create MediaStore entry");
                return;
            }

            try (OutputStream out = resolver.openOutputStream(uri)) {
                if (out == null) {
                    call.reject("Failed to open output stream");
                    return;
                }
                out.write(imageBytes);
                out.flush();
            }

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                ContentValues doneValues = new ContentValues();
                doneValues.put(MediaStore.Images.Media.IS_PENDING, 0);
                resolver.update(uri, doneValues, null, null);
            }

            JSObject ret = new JSObject();
            ret.put("uri", uri.toString());
            ret.put("path", "Pictures/" + album + "/" + filename);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Save image failed: " + e.getMessage(), e);
        }
    }
}
