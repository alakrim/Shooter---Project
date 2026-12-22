package game.ashline.ridge;

import android.app.Activity;
import android.os.Bundle;
import android.os.Build;
import android.net.*;
import java.net.Inet4Address;
import android.view.View;
import android.webkit.*;
import java.io.IOException;

public final class BattleActivity extends Activity {
    private WebView game;
    private WebMessagePort port;
    private LanRoom room;
    private int generation;

    private Inet4Address wifiAddress() {
        ConnectivityManager manager = getSystemService(ConnectivityManager.class);
        Network active = manager.getActiveNetwork();
        if (active == null) return null;
        NetworkCapabilities caps = manager.getNetworkCapabilities(active);
        LinkProperties links = manager.getLinkProperties(active);
        if (caps == null || links == null || !caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) return null;
        for (LinkAddress link : links.getLinkAddresses()) {
            if (link.getAddress() instanceof Inet4Address && link.getAddress().isSiteLocalAddress())
                return (Inet4Address)link.getAddress();
        }
        return null;
    }

    private void disconnect() {
        generation++;
        if (room != null) room.close();
        room = null;
    }

    private void command(String message) {
        if (message == null) return;
        if ("close".equals(message)) disconnect();
        else if (message.startsWith("last ")) {
            if (room != null) room.finish(message.substring(5));
        } else if (message.startsWith("data ")) {
            if (room != null) room.send(message.substring(5));
        } else if ("host".equals(message) || message.startsWith("join ")) {
            disconnect();
            Inet4Address local = wifiAddress();
            if (local == null) {
                port.postMessage(new WebMessage("wifi"));
                return;
            }
            int session = generation;
            room = new LanRoom(local, frame -> runOnUiThread(() -> {
                if (session == generation) port.postMessage(new WebMessage(frame));
            }));
            room.open("host".equals(message) ? null : message.substring(5));
        }
    }

    private void bindChannel() {
        disconnect();
        if (port != null) port.close();
        WebMessagePort[] pair = game.createWebMessageChannel();
        port = pair[0];
        port.setWebMessageCallback(new WebMessagePort.WebMessageCallback() {
            @Override public void onMessage(WebMessagePort channel, WebMessage message) {
                if (pair[0] == port) command(message.getData());
            }
        });
        game.postWebMessage(new WebMessage("ashline-lan", new WebMessagePort[]{pair[1]}), Uri.parse(ORIGIN));
    }

    private static final String ORIGIN = "https://appassets.androidplatform.net/";

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        game = new WebView(this);
        game.setKeepScreenOn(true);
        game.setBackgroundColor(0xff101416);
        game.getSettings().setJavaScriptEnabled(true);
        game.getSettings().setDomStorageEnabled(true);
        game.getSettings().setAllowFileAccess(false);
        game.getSettings().setAllowContentAccess(false);
        game.setWebViewClient(new WebViewClient() {
            @Override public void onPageFinished(WebView view, String url) {
                if ((ORIGIN + "index.html").equals(url)) {
                    String device = Build.MANUFACTURER + " " + Build.MODEL + " · Android " + Build.VERSION.RELEASE;
                    view.evaluateJavascript("window.ashlineDevice=" + org.json.JSONObject.quote(device), null);
                    bindChannel();
                }
            }
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest req) {
                return true;
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest req) {
                String url = req.getUrl().toString();
                if (!url.startsWith(ORIGIN)) return new WebResourceResponse("text/plain", "utf-8", null);
                String path = url.substring(ORIGIN.length());
                if (path.contains("..")) return new WebResourceResponse("text/plain", "utf-8", null);
                String ext = path.substring(path.lastIndexOf('.') + 1);
                String mime = MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext);
                switch (ext) {
                    case "js": mime = "text/javascript"; break;
                    case "css": mime = "text/css"; break;
                    case "bin": mime = "application/octet-stream"; break;
                    case "ogg": mime = "audio/ogg"; break;
                    case "woff": case "woff2": mime = "font/" + ext; break;
                }
                try {
                    return new WebResourceResponse(mime, null, getAssets().open(path));
                } catch (IOException missing) {
                    return new WebResourceResponse("text/plain", "utf-8", null);
                }
            }
        });
        setContentView(game);
        game.loadUrl(ORIGIN + "index.html");
    }
    @Override public void onDestroy() {
        disconnect();
        if (port != null) port.close();
        game.destroy();
        super.onDestroy();
    }
    @Override public void onWindowFocusChanged(boolean focused) {
        super.onWindowFocusChanged(focused);
        if (focused) game.setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY |
                View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION);
    }
    @Override protected void onPause() {
        game.evaluateJavascript("window.dispatchEvent(new Event('blur'))", null);
        game.onPause();
        super.onPause();
    }
    @Override protected void onResume() {
        super.onResume();
        game.onResume();
    }
    @Override public void onBackPressed() {
        game.evaluateJavascript("if(document.querySelector('dialog').open)(document.querySelector('dialog #cancel')||document.querySelector('dialog button:not([hidden])')).click();else if(!document.querySelector('#live').hidden)document.querySelector('#pause').click();", null);
    }
}
