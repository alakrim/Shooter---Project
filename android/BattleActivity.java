package game.ashline.ridge;

import android.app.Activity;
import android.os.Bundle;
import android.os.Build;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.Uri;
import java.net.*;
import android.view.View;
import android.webkit.*;
import java.io.IOException;
import java.util.*;

public final class BattleActivity extends Activity {
    private WebView game;
    private WebMessagePort port;
    private Room room;
    private int generation;

    // The phone may prefer the mobile network when the Wi-Fi has no internet.
    @SuppressWarnings("deprecation")
    private void byWifi(Socket socket) throws IOException {
        ConnectivityManager manager = getSystemService(ConnectivityManager.class);
        for (Network n : manager.getAllNetworks()) {
            NetworkCapabilities caps = manager.getNetworkCapabilities(n);
            if (caps == null || !caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) continue;
            n.bindSocket(socket);
            return;
        }
        // Not on a Wi-Fi: then the others are on the hotspot of this phone.
    }

    private void disconnect() {
        generation++;
        if (room != null) room.close();
        room = null;
    }

    // What the page wants, in the words of src/link.js.
    private void command(String message) {
        if (message == null) return;
        if (message.startsWith("data ")) {
            if (room != null) room.send(message.substring(5));
        } else if ("admit".equals(message)) {
            if (room != null) room.admit();
        } else if ("refuse".equals(message)) {
            if (room != null) room.refuse();
        } else if ("close".equals(message)) disconnect();
        else if ("host".equals(message) || message.startsWith("join ")) {
            disconnect();
            List<Inet4Address> near;
            try {
                near = Room.addresses();
            } catch (SocketException none) {
                near = Collections.emptyList();
            }
            if (near.isEmpty()) {
                port.postMessage(new WebMessage("wifi"));
                return;
            }
            int session = generation;
            room = new Room(getAssets()::open, word -> runOnUiThread(() -> {
                if (session == generation) port.postMessage(new WebMessage(word));
            }));
            if ("host".equals(message)) room.host(near.get(0));
            else room.join(message.substring(5), this::byWifi);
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
                // Half pages (both.js) are ours as well. Nothing else is opened.
                return req.isForMainFrame() || !req.getUrl().toString().startsWith(ORIGIN);
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest req) {
                String url = req.getUrl().toString();
                if (!url.startsWith(ORIGIN)) return new WebResourceResponse("text/plain", "utf-8", null);
                String path = url.substring(ORIGIN.length());
                if (path.contains("..")) return new WebResourceResponse("text/plain", "utf-8", null);
                String mime = Room.kind(path);
                if (mime != null) mime = mime.split(";")[0];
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
