package com.heyjonanderson.reamore;

import android.content.Intent;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import org.libsdl.app.SDLActivity;

/* SDL's activity does everything. SDL 3.4.8 only drops the suggested name when it asks where to save a file, and the player would have to invent one. The only file we save is the exported save (saveAsk in main.c) */
public class GameActivity extends SDLActivity {
    @Override
    public void startActivityForResult(Intent intent, int requestCode) {
        if (Intent.ACTION_CREATE_DOCUMENT.equals(intent.getAction()) && !intent.hasExtra(Intent.EXTRA_TITLE)) {
            intent.putExtra(Intent.EXTRA_TITLE, "katamari-save-" + new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date()) + ".json");
        }
        super.startActivityForResult(intent, requestCode);
    }
}
