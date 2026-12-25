package com.fakhritools.catalogue;

import android.app.Activity;
import android.app.ActivityManager;
import android.content.ComponentName;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import android.graphics.Matrix;
import android.media.ExifInterface;
import android.provider.MediaStore;
import android.speech.tts.TextToSpeech;
import java.util.Locale;
import org.json.JSONObject;
import android.graphics.drawable.ColorDrawable;
import android.net.ConnectivityManager;
import android.net.NetworkInfo;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.Base64;
import android.view.View;
import android.view.WindowInsets;
import android.widget.FrameLayout;
import java.lang.reflect.InvocationHandler;
import java.lang.reflect.Method;
import java.lang.reflect.Proxy;
import android.view.Window;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Sales catalogue (Fakhri Tools, Bait Al Maqdis, Mabrook, Modern Electric): a full-screen WebView that shows the catalogue
 * bundled inside the app (works with no signal) and quietly pulls the newest Fakhri Tools product
 * list and photos from the live website whenever the phone is online. The Bait Al Maqdis catalogue,
 * prices and PDFs are packed in the app (assets/www/bam/).
 *
 * Every page and photo is served from https://app.fakhri.local/..., looked up in this order:
 *   1. files/www/   (newer list and photos downloaded from the website)
 *   2. assets/www/  (what was packed into the app)
 *   3. the live website (a photo the app has never seen; saved for next time)
 */
public class CatalogueActivity extends Activity {
    static final String HOST = "app.fakhri.local";
    static final String BASE = "https://" + HOST + "/";
    // the website: its own domain first, then the old GitHub address (still forwards there) in case the domain is down
    static final String[] LIVE = {"https://ftoolsuae.com/", "https://azizmoiz504-dotcom.github.io/Nocturne/"};
    static final Pattern IMG = Pattern.compile("'([A-Za-z0-9._-]+/[^'\"\\s]+?\\.(?:jpg|jpeg|png|webp|JPG|JPEG|PNG))'");

    WebView web;
    File root;
    SharedPreferences prefs;
    final Handler ui = new Handler(Looper.getMainLooper());
    FrameLayout frame;   // holds the page; padded clear of the bars on Android 15+
    volatile boolean syncing = false;
    final Set<String> bundled = new HashSet<>();

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        root = new File(getFilesDir(), "www");
        prefs = getSharedPreferences("ft", MODE_PRIVATE);
        fixed = fixedShop();
        brand = fixed != null ? fixed : prefs.getString("brand", "");
        theme = prefs.getString("theme", "light");
        getWindow().setBackgroundDrawable(new ColorDrawable(bg()));
        paintBars();

        // test builds only: lets the automated phone test drive the pages
        if ((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0) WebView.setWebContentsDebuggingEnabled(true);
        web = new WebView(this);
        web.setBackgroundColor(bg());
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setTextZoom(100);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        web.addJavascriptInterface(new Bridge(), "FTNative");
        s.setGeolocationEnabled(true);
        // location for the page: only after the person agreed on the app's own screen (web/cloud.js), then Android's own question
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onGeolocationPermissionsShowPrompt(String origin, android.webkit.GeolocationPermissions.Callback cb) {
                if (android.os.Build.VERSION.SDK_INT < 23 || checkSelfPermission(android.Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
                        || checkSelfPermission(android.Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED) { cb.invoke(origin, true, false); return; }
                geoOrigin = origin; geoCb = cb;
                requestPermissions(new String[] { android.Manifest.permission.ACCESS_FINE_LOCATION, android.Manifest.permission.ACCESS_COARSE_LOCATION }, PERM_LOC);
            }
        });
        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest req) {
                Uri u = req.getUrl();
                if (!HOST.equals(u.getHost())) return null;
                return serve(u.getPath());
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                if (url.startsWith(BASE)) return false;
                openOutside(url);
                return true;
            }
        });
        // Android 15+ draws apps under the status and navigation bars (edge to edge): keep the page inside them,
        // with the page's colour behind the bars; the keyboard pushes the page up the same way.
        frame = new FrameLayout(this);
        frame.setBackgroundColor(bg());
        frame.addView(web, new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        if (Build.VERSION.SDK_INT >= 35) {
            frame.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener() {
                public WindowInsets onApplyWindowInsets(View v, WindowInsets in) {
                    v.setPadding(in.getSystemWindowInsetLeft(), in.getSystemWindowInsetTop(), in.getSystemWindowInsetRight(), in.getSystemWindowInsetBottom());
                    return in.consumeSystemWindowInsets();
                }
            });
        }
        setContentView(frame);
        backGesture();
        if (state != null) web.restoreState(state);
        else web.loadUrl(BASE + "index.html");

        ui.postDelayed(new Runnable() { public void run() { sync(false); } }, 2500);
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        web.saveState(out);
    }

    @Override
    protected void onResume() {
        super.onResume();
        // came back to the app after a while: look for a newer list again
        long last = prefs.getLong("lastCheck", 0);
        if (System.currentTimeMillis() - last > 30 * 60 * 1000L) sync(false);
    }

    @Override
    protected void onStop() {
        super.onStop();
        switchIcon();
    }

    @Override
    public void onBackPressed() {
        web.evaluateJavascript("window.FT && FT.back ? FT.back() : false", new ValueCallback<String>() {
            public void onReceiveValue(String v) {
                if (!"true".equals(v)) CatalogueActivity.super.onBackPressed();
            }
        });
    }

    /** Android 16+ (apps made for it) no longer calls onBackPressed: the Back gesture goes to a callback instead.
     *  Built with reflection, so the app still builds against the old Android library and runs on old phones. */
    void backGesture() {
        if (Build.VERSION.SDK_INT < 36) return;
        try {
            final Class<?> cb = Class.forName("android.window.OnBackInvokedCallback");
            Object handler = Proxy.newProxyInstance(cb.getClassLoader(), new Class<?>[] { cb }, new InvocationHandler() {
                public Object invoke(Object proxy, Method m, Object[] args) {
                    if ("onBackInvoked".equals(m.getName())) {
                        web.evaluateJavascript("window.FT && FT.back ? FT.back() : false", new ValueCallback<String>() {
                            public void onReceiveValue(String v) { if (!"true".equals(v)) moveTaskToBack(true); }
                        });
                        return null;
                    }
                    if ("hashCode".equals(m.getName())) return System.identityHashCode(proxy);
                    if ("equals".equals(m.getName())) return proxy == args[0];
                    if ("toString".equals(m.getName())) return "FT back";
                    return null;
                }
            });
            Object d = Activity.class.getMethod("getOnBackInvokedDispatcher").invoke(this);
            d.getClass().getMethod("registerOnBackInvokedCallback", int.class, cb).invoke(d, 0, handler);
        } catch (Exception e) { /* onBackPressed still works where the phone calls it */ }
    }

    /* ---------------- branch: Fakhri Tools, Bait Al Maqdis, Mabrook or Modern Electric ---------------- */

    static final String[] BRANDS = { "fakhri", "bam", "mabrook", "me" };
    // the launcher entry of each, in the same order. Fakhri Tools keeps .MainActivity, its name in v1.5 and earlier
    static final String[] ALIASES = { ".MainActivity", ".BrandBam", ".BrandMabrook", ".BrandModern" };
    volatile String brand = "";
    /** set in a one-shop app (the Mabrook app): its manifest names the shop, and the icon never switches */
    String fixed = null;
    String fixedShop() {
        try {
            Bundle m = getPackageManager().getApplicationInfo(getPackageName(), PackageManager.GET_META_DATA).metaData;
            String s = m != null ? m.getString("shop") : null;
            for (String x : BRANDS) if (x.equals(s)) return x;
        } catch (Exception e) { /* the main app */ }
        return null;
    }
    int brandIndex() { for (int i = 0; i < BRANDS.length; i++) if (BRANDS[i].equals(brand)) return i; return 0; }

    /** light (the default) or dark, picked in the app's Settings */
    volatile String theme = "light";
    boolean isDark() { return "dark".equals(theme); }
    /** the page's background colour, as in app.css */
    int bg() { return Color.parseColor(!isDark() ? (brandIndex() == 1 ? "#F5F3EF" : "#F3F4F6") : new String[] { "#0B1118", "#0A0A0B", "#0A0A0B", "#090E1A" }[brandIndex()]); }

    /** The light look has white bars with dark icons; the dark look has bars in the page's colour with light icons. */
    void paintBars() {
        Window w = getWindow();
        int bars = 0;
        if (isDark()) {
            w.setStatusBarColor(bg());
            w.setNavigationBarColor(bg());
        } else {
            w.setStatusBarColor(bg());   // the page's own colour: no white strip above the screen
            bars = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
            // phones older than Android 8 can't draw dark nav icons, so they keep a dark nav bar
            if (Build.VERSION.SDK_INT >= 26) { w.setNavigationBarColor(Color.WHITE); bars |= 0x00000010; /* SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR */ }
            else w.setNavigationBarColor(Color.parseColor("#0B1620"));
        }
        w.getDecorView().setSystemUiVisibility(bars);
        if (frame != null) frame.setBackgroundColor(bg());
        try {
            int i = brandIndex();
            if (fixed == null) i = 1;   // the main app is Bait Al Maqdis (its sections are inside)
            Bitmap icon = BitmapFactory.decodeResource(getResources(), new int[] { R.mipmap.ic_launcher, R.mipmap.ic_bam, R.mipmap.ic_mabrook, R.mipmap.ic_me }[i]);
            setTaskDescription(new ActivityManager.TaskDescription(getString(new int[] { R.string.name_fakhri, R.string.name_bam, R.string.name_mabrook, R.string.name_me }[i]), icon, isDark() ? bg() : Color.WHITE));
        } catch (Exception e) { /* the recent-apps card keeps the default look */ }
    }

    /** The salesman picked a branch: colours now, the home-screen icon and name once the app leaves the screen. */
    void applyBrand(String b) {
        brand = "fakhri";
        for (String x : BRANDS) if (x.equals(b)) brand = x;
        if (fixed != null) brand = fixed;
        prefs.edit().putString("brand", brand).apply();
        paintBars();
        getWindow().setBackgroundDrawable(new ColorDrawable(bg()));
    }

    /** Switch the home-screen icon and name to the branch: its launcher alias on, the others off.
     *  Done when the app is not on screen (onStop), because some phones close an app whose launcher entry changes. */
    void switchIcon() {
        if (brand.isEmpty() || fixed != null) return;
        PackageManager pm = getPackageManager();
        int me = 1;   // 2.27: one app, Bait Al Maqdis, with its sections inside: always the Bait Al Maqdis icon and name
        try {
            // turn the new one on before the others off, so there is never a moment with no icon
            ComponentName on = new ComponentName(this, getPackageName() + ALIASES[me]);
            if (pm.getComponentEnabledSetting(on) != PackageManager.COMPONENT_ENABLED_STATE_ENABLED)
                pm.setComponentEnabledSetting(on, PackageManager.COMPONENT_ENABLED_STATE_ENABLED, PackageManager.DONT_KILL_APP);
            for (int i = 0; i < ALIASES.length; i++) {
                if (i == me) continue;
                ComponentName off = new ComponentName(this, getPackageName() + ALIASES[i]);
                if (pm.getComponentEnabledSetting(off) != PackageManager.COMPONENT_ENABLED_STATE_DISABLED)
                    pm.setComponentEnabledSetting(off, PackageManager.COMPONENT_ENABLED_STATE_DISABLED, PackageManager.DONT_KILL_APP);
            }
        } catch (Exception e) { /* the icon stays as it was; the app itself still switches */ }
    }

    /* ---------------- local server ---------------- */

    WebResourceResponse serve(String path) {
        if (path == null || path.equals("/") || path.isEmpty()) path = "/index.html";
        String rel = path.substring(1);
        if (rel.contains("..")) return notFound();
        String mime = mime(rel);
        Map<String, String> h = new HashMap<>();
        h.put("Access-Control-Allow-Origin", "*");
        h.put("Cache-Control", rel.startsWith("p/") || rel.startsWith("fonts/") || rel.startsWith("bam/p/") || rel.startsWith("bam/covers/") || rel.startsWith("bam/fonts/") || rel.startsWith("me/p/") || rel.startsWith("me/covers/") || rel.startsWith("shops/") ? "max-age=31536000" : "no-cache");
        try {
            File f = new File(root, rel);
            if (f.isFile()) return resp(mime, h, new FileInputStream(f));
            try {
                return resp(mime, h, getAssets().open("www/" + rel));
            } catch (IOException missing) { /* not packed in the app */ }
            if (rel.startsWith("p/")) {
                byte[] b = live("assets/products/" + rel.substring(2), 8000);
                if (b != null && b.length > 200) {
                    save(f, b);
                    return resp(mime, h, new ByteArrayInputStream(b));
                }
            }
        } catch (Exception e) { /* fall through */ }
        return notFound();
    }

    WebResourceResponse resp(String mime, Map<String, String> h, InputStream in) {
        WebResourceResponse r = new WebResourceResponse(mime, mime.startsWith("text") || mime.contains("javascript") ? "utf-8" : null, in);
        r.setStatusCodeAndReasonPhrase(200, "OK");
        r.setResponseHeaders(h);
        return r;
    }

    WebResourceResponse notFound() {
        WebResourceResponse r = new WebResourceResponse("text/plain", "utf-8", new ByteArrayInputStream(new byte[0]));
        r.setStatusCodeAndReasonPhrase(404, "Not found");
        return r;
    }

    static String mime(String p) {
        String l = p.toLowerCase();
        if (l.endsWith(".html")) return "text/html";
        if (l.endsWith(".js")) return "application/javascript";
        if (l.endsWith(".css")) return "text/css";
        if (l.endsWith(".json")) return "application/json";
        if (l.endsWith(".png")) return "image/png";
        if (l.endsWith(".webp")) return "image/webp";
        if (l.endsWith(".svg")) return "image/svg+xml";
        if (l.endsWith(".woff2")) return "font/woff2";
        if (l.endsWith(".jpg") || l.endsWith(".jpeg")) return "image/jpeg";
        if (l.endsWith(".pdf")) return "application/pdf";
        if (l.endsWith(".glb")) return "model/gltf-binary";
        if (l.endsWith(".gltf")) return "model/gltf+json";
        if (l.endsWith(".bin")) return "application/octet-stream";
        if (l.endsWith(".mp3")) return "audio/mpeg";
        if (l.endsWith(".wasm")) return "application/wasm";
        return "application/octet-stream";
    }

    /* ---------------- keeping the list fresh ---------------- */

    boolean online() {
        try {
            ConnectivityManager cm = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
            NetworkInfo n = cm.getActiveNetworkInfo();
            return n != null && n.isConnected();
        } catch (Exception e) { return true; }
    }

    void sync(final boolean byHand) {
        if (syncing) return;
        if (!online()) { if (byHand) js("FT.onSync && FT.onSync('offline')"); return; }
        syncing = true;
        new Thread(new Runnable() {
            public void run() {
                String result = "same";
                try {
                    byte[] b = live("js/data.js?app=" + System.currentTimeMillis(), 15000);
                    String fresh = b == null ? null : new String(b, "UTF-8");
                    if (fresh == null || !fresh.contains("window.FT_CATS") || fresh.length() < 5000 || !fresh.trim().endsWith("];")) {
                        result = "failed";
                    } else {
                        prefs.edit().putLong("lastCheck", System.currentTimeMillis()).apply();
                        String now = current();
                        if (!fresh.equals(now)) {
                            // fetch every photo the new list needs before switching over, so it works offline straight away
                            Set<String> need = new LinkedHashSet<>();
                            Matcher m = IMG.matcher(fresh);
                            while (m.find()) need.add(m.group(1));
                            loadBundledList();
                            int failed = 0;
                            for (String p : need) {
                                if (bundled.contains(p) || new File(root, "p/" + p).isFile()) continue;
                                byte[] img = live("assets/products/" + p, 15000);
                                if (img != null && img.length > 200) save(new File(root, "p/" + p), img);
                                else failed++;
                            }
                            save(new File(root, "data.js"), fresh.getBytes("UTF-8"));
                            prefs.edit().putLong("lastChange", System.currentTimeMillis()).apply();
                            result = failed > 0 ? "updated-partial" : "updated";
                        }
                    }
                } catch (Exception e) {
                    result = "failed";
                }
                syncing = false;
                final String r = result;
                js("window.FT && FT.onSync && FT.onSync('" + r + "')");
            }
        }).start();
    }

    String current() throws IOException {
        File f = new File(root, "data.js");
        InputStream in = f.isFile() ? new FileInputStream(f) : getAssets().open("www/data.js");
        return new String(readAll(in), "UTF-8");
    }

    void loadBundledList() {
        if (!bundled.isEmpty()) return;
        try {
            String txt = new String(readAll(getAssets().open("www/photos.txt")), "UTF-8");
            for (String line : txt.split("\n")) if (line.trim().length() > 0) bundled.add(line.trim());
        } catch (IOException e) { /* every photo will be checked on disk instead */ }
    }

    static byte[] live(String path, int timeout) {
        for (String site : LIVE) {
            byte[] b = download(site + path, timeout);
            if (b != null) return b;
        }
        return null;
    }

    static byte[] download(String url, int timeout) {
        HttpURLConnection c = null;
        try {
            c = (HttpURLConnection) new URL(url).openConnection();
            c.setConnectTimeout(timeout);
            c.setReadTimeout(timeout);
            c.setRequestProperty("Cache-Control", "no-cache");
            if (c.getResponseCode() != 200) return null;
            return readAll(c.getInputStream());
        } catch (Exception e) {
            return null;
        } finally {
            if (c != null) c.disconnect();
        }
    }

    static byte[] readAll(InputStream in) throws IOException {
        try {
            ByteArrayOutputStream o = new ByteArrayOutputStream();
            byte[] buf = new byte[16384];
            int n;
            while ((n = in.read(buf)) > 0) o.write(buf, 0, n);
            return o.toByteArray();
        } finally {
            in.close();
        }
    }

    static void save(File f, byte[] b) throws IOException {
        f.getParentFile().mkdirs();
        File tmp = new File(f.getPath() + ".part");
        FileOutputStream o = new FileOutputStream(tmp);
        try { o.write(b); } finally { o.close(); }
        if (!tmp.renameTo(f)) { f.delete(); tmp.renameTo(f); }
    }

    void js(final String code) {
        ui.post(new Runnable() { public void run() { web.evaluateJavascript(code, null); } });
    }

    static boolean okAsset(String p) { return p != null && p.startsWith("bam/") && !p.contains(".."); }

    void sendUri(Uri u, String label, String mime, String caption, String waDigits) {
        Intent i = new Intent(Intent.ACTION_SEND);
        i.setType(mime);
        i.putExtra(Intent.EXTRA_STREAM, u);
        i.setClipData(ClipData.newRawUri(label, u));
        if (caption != null && caption.length() > 0) i.putExtra(Intent.EXTRA_TEXT, caption);
        i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        if (waDigits != null && (waDigits.equals("wa") || waDigits.length() > 6)) {
            for (String pkg : new String[] { "com.whatsapp", "com.whatsapp.w4b" }) {
                try {
                    Intent w = new Intent(i);
                    w.setPackage(pkg);
                    if (!waDigits.equals("wa")) w.putExtra("jid", waDigits + "@s.whatsapp.net");
                    startActivity(w);
                    return;
                } catch (Exception e) { /* not installed: try the next one */ }
            }
        }
        Intent c = Intent.createChooser(i, label);
        c.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        try { startActivity(c); } catch (Exception e) { Toast.makeText(this, "No app on this phone can take that file", Toast.LENGTH_LONG).show(); }
    }

    void viewUri(Uri u, String label, String mime) {
        Intent v = new Intent(Intent.ACTION_VIEW);
        v.setDataAndType(u, mime);
        v.setClipData(ClipData.newRawUri(label, u));
        v.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        try { startActivity(v); }
        catch (ActivityNotFoundException e) { sendUri(u, label, mime, "", ""); }   // no PDF viewer: the share menu still works (Drive, WhatsApp...)
    }

    void openOutside(String url) {
        try {
            Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(i);
        } catch (ActivityNotFoundException e) {
            Toast.makeText(this, url.contains("wa.me") ? "WhatsApp is not installed on this phone" : "No app on this phone can open that", Toast.LENGTH_LONG).show();
        }
    }

    /* ---------------- a photo for the page (a cheque or a transfer slip): the phone's own camera app, or the gallery ----------------
       No camera permission is needed: the camera app takes the picture and writes it to our provider (cam/).
       The page gets it back as a JPEG (longest side up to 2600 px, turned upright) through FT_PHOTO(id, base64). */
    static final int REQ_CAM = 41, REQ_PICK = 42;
    String photoCb = null; File camFile = null;

    void startPhoto(String cb, boolean camera) {
        photoCb = cb;
        try {
            if (camera) {
                File dir = new File(getCacheDir(), "cam"); dir.mkdirs();
                File[] old = dir.listFiles(); if (old != null) for (File f : old) f.delete();
                camFile = new File(dir, "shot-" + System.currentTimeMillis() + ".jpg");
                Uri u = PhotoProvider.uriFor(this, "cam/" + camFile.getName());
                Intent i = new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
                i.putExtra(MediaStore.EXTRA_OUTPUT, u);
                i.setClipData(ClipData.newRawUri("photo", u));
                i.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
                startActivityForResult(i, REQ_CAM);
            } else {
                Intent i = new Intent(Intent.ACTION_GET_CONTENT);
                i.setType("image/*"); i.addCategory(Intent.CATEGORY_OPENABLE);
                startActivityForResult(Intent.createChooser(i, "Choose a photo"), REQ_PICK);
            }
        } catch (Exception e) {
            Toast.makeText(this, camera ? "No camera app on this phone" : "No app on this phone can pick a photo", Toast.LENGTH_LONG).show();
            photoDone(null);
        }
    }

    @Override
    protected void onActivityResult(int req, int res, final Intent data) {
        super.onActivityResult(req, res, data);
        if (req == REQ_VOICE) {
            if (res == RESULT_OK && data != null) voiceEv("final", voiceList(data.getStringArrayListExtra(android.speech.RecognizerIntent.EXTRA_RESULTS)));
            else voiceEv("error", "0");
            return;
        }
        if (req != REQ_CAM && req != REQ_PICK) return;
        if (res != RESULT_OK) { photoDone(null); return; }
        final boolean cam = req == REQ_CAM;
        new Thread(new Runnable() { public void run() {
            String b64 = null;
            try { b64 = readPhoto(cam ? null : data == null ? null : data.getData()); } catch (Throwable e) { b64 = null; }
            final String out = b64;
            ui.post(new Runnable() { public void run() { photoDone(out); } });
        } }).start();
    }

    InputStream photoIn(Uri u) throws IOException { return u == null ? new FileInputStream(camFile) : getContentResolver().openInputStream(u); }

    String readPhoto(Uri u) throws IOException {
        if (u == null && (camFile == null || camFile.length() == 0)) return null;
        BitmapFactory.Options o = new BitmapFactory.Options(); o.inJustDecodeBounds = true;
        InputStream in = photoIn(u); BitmapFactory.decodeStream(in, null, o); in.close();
        if (o.outWidth <= 0) return null;
        int big = Math.max(o.outWidth, o.outHeight), k = 1;
        while (big / (k * 2) >= 2600) k *= 2;
        BitmapFactory.Options o2 = new BitmapFactory.Options(); o2.inSampleSize = k;
        in = photoIn(u); Bitmap b = BitmapFactory.decodeStream(in, null, o2); in.close();
        if (b == null) return null;
        int turn = 0;
        try {
            ExifInterface ex = null;
            if (u == null) ex = new ExifInterface(camFile.getAbsolutePath());
            else if (Build.VERSION.SDK_INT >= 24) { in = photoIn(u); ex = (ExifInterface) ExifInterface.class.getConstructor(InputStream.class).newInstance(in); }
            if (ex != null) {
                int or = ex.getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL);
                turn = or == ExifInterface.ORIENTATION_ROTATE_90 ? 90 : or == ExifInterface.ORIENTATION_ROTATE_180 ? 180 : or == ExifInterface.ORIENTATION_ROTATE_270 ? 270 : 0;
            }
        } catch (Exception e) { turn = 0; } finally { try { if (u != null && in != null) in.close(); } catch (IOException e) { /* closed */ } }
        float sc = Math.min(1f, 2600f / Math.max(b.getWidth(), b.getHeight()));
        if (turn != 0 || sc < 1f) {
            Matrix m = new Matrix(); m.postScale(sc, sc); m.postRotate(turn);
            Bitmap r = Bitmap.createBitmap(b, 0, 0, b.getWidth(), b.getHeight(), m, true);
            if (r != b) b.recycle();
            b = r;
        }
        ByteArrayOutputStream bo = new ByteArrayOutputStream();
        b.compress(Bitmap.CompressFormat.JPEG, 90, bo); b.recycle();
        if (camFile != null) camFile.delete();
        return Base64.encodeToString(bo.toByteArray(), Base64.NO_WRAP);
    }

    void photoDone(String b64) {
        String cb = photoCb; photoCb = null;
        if (cb == null) return;
        web.evaluateJavascript("window.FT_PHOTO && window.FT_PHOTO(" + JSONObject.quote(cb) + "," + (b64 == null ? "null" : "'" + b64 + "'") + ")", null);
    }


    /* ---------------- voice: the phone's own speech-to-text, for ordering by voice ----------------
       Inside the app: SpeechRecognizer drives our own listening screen (live words, sound level). It needs the
       microphone permission once. If that is refused, or the phone has no recognizer service we can reach, the phone's
       own "Speak now" window (RecognizerIntent) is used instead; it needs no permission.
       Everything reaches the page through window.FT_VOICE_EV(type, data):
         start 'live' | 'dialog', perm, ready, speech, level dB, hush, partial [texts], final [texts], error code */
    static final int REQ_VOICE = 43, PERM_MIC = 44, PERM_LOC = 45;
    String geoOrigin; android.webkit.GeolocationPermissions.Callback geoCb;
    android.speech.SpeechRecognizer rec = null;
    String voiceLang = "en-IN", voicePrompt = "";
    boolean voiceBusy = false, waitingForMic = false;
    boolean autoSpeech = true;   // Android 14+: let the recogniser switch between English, Hindi, Urdu and Arabic on its own

    void voiceEv(String type, String data) {
        final String js = "window.FT_VOICE_EV && window.FT_VOICE_EV(" + JSONObject.quote(type) + "," + (data == null ? "null" : data) + ")";
        ui.post(new Runnable() { public void run() { if (web != null) web.evaluateJavascript(js, null); } });
    }

    Intent voiceIntent(boolean live) {
        Intent i = new Intent(android.speech.RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        i.putExtra(android.speech.RecognizerIntent.EXTRA_LANGUAGE_MODEL, android.speech.RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        i.putExtra(android.speech.RecognizerIntent.EXTRA_LANGUAGE, voiceLang);
        if (Build.VERSION.SDK_INT >= 34 && autoSpeech && live) {
            i.putExtra("android.speech.extra.ENABLE_LANGUAGE_SWITCH", "balanced");
            i.putStringArrayListExtra("android.speech.extra.LANGUAGE_SWITCH_ALLOWED_LANGUAGES", new java.util.ArrayList<String>(java.util.Arrays.asList("en-IN", "en-US", "hi-IN", "ur-PK", "ar-AE", "ar-SA")));
        }
        i.putExtra(android.speech.RecognizerIntent.EXTRA_MAX_RESULTS, 5);
        i.putExtra(android.speech.RecognizerIntent.EXTRA_PARTIAL_RESULTS, live);
        i.putExtra(android.speech.RecognizerIntent.EXTRA_CALLING_PACKAGE, getPackageName());
        // a salesman pauses between items: wait a little longer before deciding they have finished
        i.putExtra(android.speech.RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 1200L);
        i.putExtra(android.speech.RecognizerIntent.EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS, 900L);
        if (!live && voicePrompt != null && voicePrompt.length() > 0) i.putExtra(android.speech.RecognizerIntent.EXTRA_PROMPT, voicePrompt);
        return i;
    }

    void voiceStart(String lang) {
        voiceLang = lang == null || lang.length() == 0 ? "en-IN" : lang;
        voiceKill();   // a fresh recogniser each time: some phones answer "busy" when one is reused straight after a cancel
        boolean can;
        try { can = android.speech.SpeechRecognizer.isRecognitionAvailable(this); } catch (Throwable e) { can = false; }
        if (!can) { voiceDialog(); return; }
        if (Build.VERSION.SDK_INT >= 23 && checkSelfPermission(android.Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            // always ask: when the person chose "don't ask again" the phone says no at once, and the answer below opens the phone's own window
            voiceEv("perm", null);
            waitingForMic = true;
            requestPermissions(new String[] { android.Manifest.permission.RECORD_AUDIO }, PERM_MIC);
            return;
        }
        voiceListen();
    }

    @Override
    public void onRequestPermissionsResult(int req, String[] perms, int[] res) {
        super.onRequestPermissionsResult(req, perms, res);
        if (req == PERM_LOC) {
            boolean ok = false; if (res != null) for (int r : res) if (r == PackageManager.PERMISSION_GRANTED) ok = true;
            if (geoCb != null) geoCb.invoke(geoOrigin, ok, false);
            geoCb = null; geoOrigin = null; return;
        }
        if (req != PERM_MIC || !waitingForMic) return;
        waitingForMic = false;
        if (res != null && res.length > 0 && res[0] == PackageManager.PERMISSION_GRANTED) voiceListen(); else voiceDialog();
    }

    /* The phone's speech service beeps each time it starts and stops listening. With the mic always on that is a beep every
       few seconds, so the sound streams it uses are muted while listening, and given back soon after (only the ones muted here). */
    final java.util.ArrayList<Integer> beepMuted = new java.util.ArrayList<Integer>();
    final Runnable beepBack = new Runnable() { public void run() { beepMute(false); } };
    void beepMute(boolean on) {
        ui.removeCallbacks(beepBack);
        if (on) ui.postDelayed(beepBack, 20000);   // never leave the phone quiet if the speech service goes silent
        try {
            android.media.AudioManager am = (android.media.AudioManager) getSystemService(Context.AUDIO_SERVICE);
            if (am == null) return;
            if (on) {
                int[] ss = { android.media.AudioManager.STREAM_MUSIC, android.media.AudioManager.STREAM_NOTIFICATION, android.media.AudioManager.STREAM_SYSTEM };
                for (int st : ss) {
                    if (beepMuted.contains(st)) continue;
                    try {
                        if (Build.VERSION.SDK_INT >= 23) { if (am.isStreamMute(st)) continue; am.adjustStreamVolume(st, android.media.AudioManager.ADJUST_MUTE, 0); }
                        else am.setStreamMute(st, true);
                        beepMuted.add(st);
                    } catch (Throwable e) { /* Do Not Disturb can refuse one stream: leave it */ }
                }
            } else {
                for (int st : beepMuted) {
                    try { if (Build.VERSION.SDK_INT >= 23) am.adjustStreamVolume(st, android.media.AudioManager.ADJUST_UNMUTE, 0); else am.setStreamMute(st, false); } catch (Throwable e) { }
                }
                beepMuted.clear();
            }
        } catch (Throwable e) { }
    }
    void beepBackSoon() { ui.removeCallbacks(beepBack); ui.postDelayed(beepBack, 1600); }

    void voiceListen() {
        try {
            beepMute(true);
            if (rec == null) { rec = android.speech.SpeechRecognizer.createSpeechRecognizer(this); VoiceListener vl = new VoiceListener(); vl.me = rec; rec.setRecognitionListener(vl); }
            voiceBusy = true;
            rec.startListening(voiceIntent(true));
            voiceEv("start", "'live'");
        } catch (Throwable e) { voiceKill(); voiceDialog(); }
    }

    void voiceDialog() {
        voiceBusy = false; beepMute(false);
        try { startActivityForResult(voiceIntent(false), REQ_VOICE); voiceEv("start", "'dialog'"); }
        catch (Throwable e) { voiceEv("error", "-1"); }
    }

    void voiceCancel() { waitingForMic = false; voiceBusy = false; beepBackSoon(); try { if (rec != null) rec.cancel(); } catch (Throwable e) { /* gone */ } }
    void voiceKill() { voiceBusy = false; try { if (rec != null) rec.destroy(); } catch (Throwable e) { /* gone */ } rec = null; }

    static String voiceList(java.util.List<String> r) {
        org.json.JSONArray a = new org.json.JSONArray();
        if (r != null) for (String x : r) if (x != null && x.trim().length() > 0) a.put(x);
        return a.toString().replace(" ", " ").replace(" ", " ");
    }

    class VoiceListener implements android.speech.RecognitionListener {
        long lastLvl = 0;
        android.speech.SpeechRecognizer me;
        boolean old() { return me != rec; }   // a recogniser already replaced: its late news is not for this session
        public void onReadyForSpeech(Bundle b) { if (!old()) voiceEv("ready", null); }
        public void onBeginningOfSpeech() { if (!old()) voiceEv("speech", null); }
        public void onRmsChanged(float db) { if (old()) return; long n = System.currentTimeMillis(); if (n - lastLvl < 70) return; lastLvl = n; voiceEv("level", String.valueOf(Math.round(db * 10) / 10f)); }
        public void onBufferReceived(byte[] b) { }
        public void onEndOfSpeech() { if (!old()) voiceEv("hush", null); }
        public void onError(int err) {
            if (old()) return;
            beepBackSoon();
            boolean was = voiceBusy; voiceBusy = false;
            // no permission after all, or this language is not on the phone: the phone's own window can still do it
            if ((err == 12 || err == 13) && autoSpeech && Build.VERSION.SDK_INT >= 34) { autoSpeech = false; voiceKill(); voiceListen(); return; }   // the language-switch extra is not supported here: listen again without it
            if (err == 9 || err == 12 || err == 13) { voiceKill(); voiceDialog(); return; }
            if (err == 8 || err == 5 || err == 10 || err == 11) voiceKill();   // busy, broken or cut off: start fresh next time
            if (was || err != 5) voiceEv("error", String.valueOf(err));
        }
        public void onResults(Bundle b) { if (old()) return; voiceBusy = false; beepBackSoon(); voiceEv("final", voiceList(b == null ? null : b.getStringArrayList(android.speech.SpeechRecognizer.RESULTS_RECOGNITION))); }
        public void onPartialResults(Bundle b) { if (old()) return; voiceEv("partial", voiceList(b == null ? null : b.getStringArrayList(android.speech.SpeechRecognizer.RESULTS_RECOGNITION))); }
        public void onEvent(int t, Bundle b) { }
    }

    @Override
    protected void onPause() { super.onPause(); beepMute(false); if (voiceBusy) { voiceCancel(); voiceEv("error", "5"); } }

    @Override
    protected void onDestroy() { beepMute(false); voiceKill(); if (tts != null) { try { tts.shutdown(); } catch (Exception e) {} tts = null; } super.onDestroy(); }

    /* ---------------- the phone reads a line out (warehouse staff who may not read well) ---------------- */
    TextToSpeech tts; volatile boolean ttsReady = false; String ttsText, ttsLang;
    void say(String text, String lang) {
        if (tts == null) {
            ttsText = text; ttsLang = lang;
            tts = new TextToSpeech(this, new TextToSpeech.OnInitListener() { public void onInit(int st) {
                ttsReady = st == TextToSpeech.SUCCESS;
                if (ttsReady && ttsText != null) { String x = ttsText; ttsText = null; say(x, ttsLang); }
            } });
            return;
        }
        if (!ttsReady) { ttsText = text; ttsLang = lang; return; }
        Locale loc = "ar".equals(lang) ? new Locale("ar") : "hi".equals(lang) ? new Locale("hi", "IN") : "ur".equals(lang) ? new Locale("ur", "PK") : new Locale("en", "IN");
        try {
            if (tts.isLanguageAvailable(loc) < 0) loc = "ur".equals(lang) && tts.isLanguageAvailable(new Locale("hi", "IN")) >= 0 ? new Locale("hi", "IN") : Locale.ENGLISH;
            tts.setLanguage(loc);
            tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, "ft");
        } catch (Exception e) { /* no voice on this phone */ }
    }

    /* ---------------- the office stock sheet (a Google Apps Script web app): a POST, with its redirect followed by hand ---------------- */
    void httpPost(final String id, final String url, final String body) {
        new Thread(new Runnable() { public void run() {
            int code = 0; String out = "";
            HttpURLConnection c = null;
            try {
                if (!url.startsWith("https://")) throw new IOException("https only");
                c = (HttpURLConnection) new URL(url).openConnection();
                c.setInstanceFollowRedirects(false); c.setConnectTimeout(20000); c.setReadTimeout(40000);
                c.setRequestMethod("POST"); c.setDoOutput(true);
                c.setRequestProperty("Content-Type", "text/plain;charset=utf-8");
                byte[] b = body.getBytes("UTF-8");
                c.setFixedLengthStreamingMode(b.length);
                java.io.OutputStream os = c.getOutputStream(); os.write(b); os.close();
                code = c.getResponseCode();
                int hops = 0;
                while ((code == 301 || code == 302 || code == 303 || code == 307 || code == 308) && hops++ < 5) {
                    String loc = c.getHeaderField("Location"); c.disconnect();
                    if (loc == null || !loc.startsWith("https://")) throw new IOException("bad redirect");
                    c = (HttpURLConnection) new URL(loc).openConnection();
                    c.setInstanceFollowRedirects(false); c.setConnectTimeout(20000); c.setReadTimeout(40000);
                    code = c.getResponseCode();
                }
                InputStream in = code >= 400 ? c.getErrorStream() : c.getInputStream();
                out = in == null ? "" : new String(readAll(in), "UTF-8");
            } catch (Exception e) { code = 0; out = String.valueOf(e.getMessage()); }
            finally { if (c != null) try { c.disconnect(); } catch (Exception e) {} }
            final String js = "window.FT_HTTP_DONE && FT_HTTP_DONE(" + JSONObject.quote(id) + "," + code + "," + JSONObject.quote(out) + ")";
            ui.post(new Runnable() { public void run() { if (web != null) web.evaluateJavascript(js, null); } });
        } }).start();
    }

    /* ---------------- the BAM cloud server: JSON calls with the sign-in token; the answer comes back in FT_CLOUD_DONE(id, status, body) ---------------- */
    void cloudCall(final String id, final String method, final String url, final String token, final String body) {
        new Thread(new Runnable() { public void run() {
            int code = 0; String out = "";
            HttpURLConnection c = null;
            try {
                if (!url.startsWith("https://")) throw new IOException("https only");
                if (!("GET".equals(method) || "POST".equals(method) || "PUT".equals(method))) throw new IOException("method");
                c = (HttpURLConnection) new URL(url).openConnection();
                c.setInstanceFollowRedirects(false); c.setConnectTimeout(20000); c.setReadTimeout(40000);
                c.setRequestMethod(method);
                c.setRequestProperty("Accept", "application/json");
                if (token != null && token.length() > 0) c.setRequestProperty("Authorization", "Bearer " + token);
                if (body != null && !"GET".equals(method)) {
                    c.setDoOutput(true); c.setRequestProperty("Content-Type", "application/json");
                    byte[] b = body.getBytes("UTF-8"); c.setFixedLengthStreamingMode(b.length);
                    java.io.OutputStream os = c.getOutputStream(); os.write(b); os.close();
                }
                code = c.getResponseCode();
                InputStream in = code >= 400 ? c.getErrorStream() : c.getInputStream();
                out = in == null ? "" : new String(readAll(in), "UTF-8");
            } catch (Exception e) { code = 0; out = ""; }
            finally { if (c != null) try { c.disconnect(); } catch (Exception e) {} }
            final String js = "window.FT_CLOUD_DONE && FT_CLOUD_DONE(" + JSONObject.quote(id) + "," + code + "," + JSONObject.quote(out) + ")";
            ui.post(new Runnable() { public void run() { if (web != null) web.evaluateJavascript(js, null); } });
        } }).start();
    }

    /* ---------------- what the pages can ask the phone to do ---------------- */

    class Bridge {
        /** voice ordering: lang like "en-IN", "hi-IN", "ur-PK", "ar-AE"; prompt shows in the phone's own window. Answers come to window.FT_VOICE_EV */
        @JavascriptInterface
        public void voiceStart(final String lang, final String prompt) { ui.post(new Runnable() { public void run() { voicePrompt = prompt; CatalogueActivity.this.voiceStart(lang); } }); }
        /** stop listening and give the words heard so far */
        @JavascriptInterface
        public void voiceStop() { ui.post(new Runnable() { public void run() { try { if (rec != null && voiceBusy) rec.stopListening(); } catch (Throwable e) { voiceKill(); } } }); }
        @JavascriptInterface
        public void voiceCancel() { ui.post(new Runnable() { public void run() { CatalogueActivity.this.voiceCancel(); } }); }

        /** camera: true = the camera app, false = a photo from the gallery; the answer comes to window.FT_PHOTO(id, base64 or null) */
        @JavascriptInterface
        public void takePhoto(final String id, final boolean camera) {
            ui.post(new Runnable() { public void run() { startPhoto(id, camera); } });
        }

        @JavascriptInterface
        public void share(final String title, final String text) {
            ui.post(new Runnable() {
                public void run() {
                    Intent i = new Intent(Intent.ACTION_SEND);
                    i.setType("text/plain");
                    i.putExtra(Intent.EXTRA_SUBJECT, title);
                    i.putExtra(Intent.EXTRA_TEXT, text);
                    startActivity(Intent.createChooser(i, title));
                }
            });
        }

        /** Share a product photo with its details as the caption. */
        @JavascriptInterface
        public void sharePhoto(final String img, final String title, final String text) {
            ui.post(new Runnable() {
                public void run() {
                    Intent i = new Intent(Intent.ACTION_SEND);
                    if (img != null && img.startsWith("p/") && !img.contains("..")) {
                        Uri u = PhotoProvider.uriFor(CatalogueActivity.this, img);
                        i.setType(img.toLowerCase().endsWith(".png") ? "image/png" : "image/jpeg");
                        i.putExtra(Intent.EXTRA_STREAM, u);
                        i.setClipData(ClipData.newRawUri(title, u));
                        i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    } else i.setType("text/plain");
                    i.putExtra(Intent.EXTRA_SUBJECT, title);
                    i.putExtra(Intent.EXTRA_TEXT, text);
                    Intent c = Intent.createChooser(i, title);
                    c.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    startActivity(c);
                }
            });
        }

        @JavascriptInterface
        public void open(final String url) {
            ui.post(new Runnable() { public void run() { openOutside(url); } });
        }

        @JavascriptInterface
        public void syncNow() { sync(true); }

        @JavascriptInterface
        public boolean isSyncing() { return syncing; }

        @JavascriptInterface
        public long lastCheck() { return prefs.getLong("lastCheck", 0); }

        @JavascriptInterface
        public long lastChange() { return prefs.getLong("lastChange", 0); }

        @JavascriptInterface
        public boolean online() { return CatalogueActivity.this.online(); }

        @JavascriptInterface
        public String version() {
            try {
                PackageInfo p = getPackageManager().getPackageInfo(getPackageName(), 0);
                return p.versionName;
            } catch (Exception e) { return ""; }
        }

        /** The downloaded list did not load in the app: forget it and go back to the packed one. */
        @JavascriptInterface
        public void resetData() {
            new File(root, "data.js").delete();
            prefs.edit().remove("lastChange").apply();
            js("location.reload()");
        }

        /** Keep a file the page made (the order form PDF) where other apps can read it; null if it could not be written. */
        String keep(String b64, String name) {
            File dir = new File(getCacheDir(), "share");
            String safe = String.valueOf(name).replaceAll("[^A-Za-z0-9._-]", "_");
            try {
                dir.mkdirs();
                File[] old = dir.listFiles();
                if (old != null) for (File x : old) if (System.currentTimeMillis() - x.lastModified() > 86400000L) x.delete();
                FileOutputStream o = new FileOutputStream(new File(dir, safe));
                o.write(Base64.decode(b64, Base64.DEFAULT));
                o.close();
                return safe;
            } catch (Exception e) {
                ui.post(new Runnable() { public void run() { Toast.makeText(CatalogueActivity.this, "Could not make the file", Toast.LENGTH_LONG).show(); } });
                return null;
            }
        }

        /** Share a file the page made (the order form PDF). waDigits: a number opens that WhatsApp chat,
         *  "wa" opens WhatsApp to pick a chat, empty shows every app that can take it. */
        @JavascriptInterface
        public void shareFile(final String b64, final String name, final String mime, final String caption, final String waDigits) {
            final String safe = keep(b64, name);
            if (safe != null) ui.post(new Runnable() { public void run() { sendUri(PhotoProvider.uriFor(CatalogueActivity.this, "share/" + safe), safe, mime, caption, waDigits); } });
        }

        /** Open a file the page made (the order form PDF) in the phone's PDF viewer; with no viewer, the share menu. */
        @JavascriptInterface
        public void viewFile(final String b64, final String name, final String mime) {
            final String safe = keep(b64, name);
            if (safe != null) ui.post(new Runnable() { public void run() { viewUri(PhotoProvider.uriFor(CatalogueActivity.this, "share/" + safe), safe, mime); } });
        }

        /** Open one of the PDFs packed in the app (Bait Al Maqdis catalogues), e.g. "bam/pdf/kapusi-catalogue.pdf". */
        @JavascriptInterface
        public void viewAsset(final String path) {
            if (!okAsset(path)) return;
            ui.post(new Runnable() { public void run() { viewUri(PhotoProvider.uriFor(CatalogueActivity.this, path), path.substring(path.lastIndexOf('/') + 1), mime(path)); } });
        }

        @JavascriptInterface
        public void shareAsset(final String path, final String title) {
            if (!okAsset(path)) return;
            ui.post(new Runnable() { public void run() { sendUri(PhotoProvider.uriFor(CatalogueActivity.this, path), title, mime(path), title, ""); } });
        }

        /** The same, straight into WhatsApp (the salesman picks the chat there). */
        @JavascriptInterface
        public void shareAssetWa(final String path, final String title) {
            if (!okAsset(path)) return;
            ui.post(new Runnable() { public void run() { sendUri(PhotoProvider.uriFor(CatalogueActivity.this, path), title, mime(path), "", "wa"); } });
        }

        /** The branch the salesman picked ("fakhri", "bam", "mabrook" or "me"): icon, name and colours follow it. */
        @JavascriptInterface
        public void setBrand(final String b) {
            ui.post(new Runnable() { public void run() { applyBrand(b); } });
        }

        @JavascriptInterface
        public String brand() { return brand; }

        /** read a line out loud: lang en, ar, hi or ur */
        @JavascriptInterface
        public void speak(final String text, final String lang) {
            if (text == null || text.length() > 600) return;
            ui.post(new Runnable() { public void run() { say(text, lang); } });
        }

        /** the shared stock: POST to the office sheet's web app; the answer comes back in FT_HTTP_DONE(id, status, body) */
        @JavascriptInterface
        public void httpPost(final String id, final String url, final String body) {
            if (id == null || url == null || body == null || body.length() > 2000000) return;
            CatalogueActivity.this.httpPost(id, url, body);
        }

        /** the BAM cloud server (https only); the answer comes back in FT_CLOUD_DONE(id, status, body) */
        @JavascriptInterface
        public void cloudCall(final String id, final String method, final String url, final String token, final String body) {
            if (id == null || method == null || url == null || (body != null && body.length() > 2000000)) return;
            CatalogueActivity.this.cloudCall(id, method, url, token, body);
        }

        /** "light" or "dark": the phone's top and bottom bars follow the page */
        @JavascriptInterface
        public void setTheme(final String t) {
            ui.post(new Runnable() { public void run() {
                String th = "dark".equals(t) ? "dark" : "light";
                if (th.equals(theme)) return;
                theme = th;
                prefs.edit().putString("theme", theme).apply();
                getWindow().setBackgroundDrawable(new ColorDrawable(bg()));
                web.setBackgroundColor(bg());
                paintBars();
            } });
        }

        @JavascriptInterface
        public void vibrate() {
            ui.post(new Runnable() { public void run() { web.performHapticFeedback(android.view.HapticFeedbackConstants.VIRTUAL_KEY); } });
        }

        /** A safety copy of the stock count file in the tablet's Downloads ("Download/BAM Stock"), which stays when the app's
         *  data is cleared or the app is removed. Android 10+: the shared Downloads; older: the app's own Downloads folder.
         *  Returns where it went, or "" when it could not be saved. */
        @JavascriptInterface
        public String saveDownload(String b64, String name) {
            String safe = String.valueOf(name).replaceAll("[^A-Za-z0-9._-]", "_");
            byte[] data;
            try { data = Base64.decode(b64, Base64.DEFAULT); } catch (Exception e) { return ""; }
            java.io.OutputStream o = null;
            try {
                if (Build.VERSION.SDK_INT >= 29) {
                    android.content.ContentValues v = new android.content.ContentValues();
                    v.put("_display_name", safe);
                    v.put("mime_type", safe.endsWith(".json") ? "application/json" : "application/octet-stream");
                    v.put("relative_path", "Download/BAM Stock");
                    Uri u = getContentResolver().insert(Uri.parse("content://media/external/downloads"), v);
                    if (u == null) return "";
                    o = getContentResolver().openOutputStream(u);
                    o.write(data); o.flush();
                    return "Download/BAM Stock/" + safe;
                }
                File dir = new File(getExternalFilesDir(android.os.Environment.DIRECTORY_DOWNLOADS), "BAM Stock");
                dir.mkdirs();
                File f = new File(dir, safe);
                o = new FileOutputStream(f);
                o.write(data); o.flush();
                return f.getPath();
            } catch (Exception e) {
                return "";
            } finally {
                try { if (o != null) o.close(); } catch (Exception e) { /* closed */ }
            }
        }
    }
}
