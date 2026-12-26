package game.ashline.ridge;

import android.Manifest;
import android.app.Activity;
import android.content.pm.PackageManager;
import android.os.Bundle;
import android.os.Build;
import android.net.*;
import android.net.wifi.*;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.Socket;
import java.net.SocketException;
import android.view.View;
import android.webkit.*;
import java.io.IOException;
import java.util.*;

public final class BattleActivity extends Activity {
    private WebView game;
    private WebMessagePort port;
    private Room room;
    private int generation;
    // A network of our own, for when there is none around.
    private WifiManager.LocalOnlyHotspotReservation net;
    private Inet4Address spot;
    private WifiManager.WifiLock awake;

    // The phone may prefer the mobile network when the Wi-Fi has no internet.
    @SuppressWarnings("deprecation")
    private void near(Socket socket, InetAddress to) {
        ConnectivityManager manager = getSystemService(ConnectivityManager.class);
        for (Network n : manager.getAllNetworks()) {
            NetworkCapabilities caps = manager.getNetworkCapabilities(n);
            LinkProperties ways = manager.getLinkProperties(n);
            if (caps == null || ways == null || caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) || caps.hasTransport(NetworkCapabilities.TRANSPORT_VPN)) continue;
            for (RouteInfo way : ways.getRoutes()) {
                if (way.isDefaultRoute() || !way.matches(to)) continue;
                try {
                    n.bindSocket(socket);
                } catch (IOException refused) {
                    // Then it goes the way the phone thinks best.
                }
                return;
            }
        }
        // On none of them: then the other one is on the hotspot of this phone.
    }

    private void tell(String word) {
        if (port != null) port.postMessage(new WebMessage(word));
    }
    private static List<Inet4Address> addresses() {
        try {
            return Room.addresses();
        } catch (SocketException none) {
            return Collections.emptyList();
        }
    }

    private void disconnect() {
        generation++;
        if (room != null) room.close();
        room = null;
        if (awake != null) awake.release();
        awake = null;
    }
    private void dismantle() {
        if (net != null) net.close();
        net = null;
        spot = null;
    }

    // Between two packets a phone likes to switch its radio off for a moment.
    // In a game that is a jolt every time.
    @SuppressWarnings("deprecation")
    private Room enter() {
        WifiManager wifi = getSystemService(WifiManager.class);
        if (wifi != null) {
            awake = wifi.createWifiLock(Build.VERSION.SDK_INT >= 29 ? WifiManager.WIFI_MODE_FULL_LOW_LATENCY : WifiManager.WIFI_MODE_FULL_HIGH_PERF, "ashline:room");
            awake.setReferenceCounted(false);
            awake.acquire();
        }
        int session = generation;
        return room = new Room(getAssets()::open, word -> runOnUiThread(() -> {
            if (session == generation) tell(word);
        }));
    }
    private void open(Inet4Address at) {
        disconnect();
        enter().host(at);
        look(generation, at);
    }
    // Another Wi-Fi, or the hotspot turned on while the door is open: then the
    // address that was read out is wrong, and there is a new one.
    private void look(int session, Inet4Address at) {
        game.postDelayed(() -> {
            if (session != generation || room == null) return;
            if (room.idle()) {
                List<Inet4Address> now = addresses();
                if (!now.contains(at)) {
                    if (!now.isEmpty()) { open(now.get(0)); return; }
                    disconnect();
                    tell("wifi");
                    return;
                }
            }
            look(session, at);
        }, 2000);
    }

    // --- a network of our own. Only since Android 13 can that be had without
    // asking where the player is; before that the hotspot in the settings does it.
    private boolean builds() {
        return Build.VERSION.SDK_INT >= 33 && getPackageManager().hasSystemFeature(PackageManager.FEATURE_WIFI);
    }
    private void build(int session) {
        if (session != generation) return;
        if (net != null && spot != null) { announce(); return; }
        List<Inet4Address> before = addresses();
        try {
            getSystemService(WifiManager.class).startLocalOnlyHotspot(new WifiManager.LocalOnlyHotspotCallback() {
                @Override public void onStarted(WifiManager.LocalOnlyHotspotReservation made) {
                    if (session != generation) { made.close(); return; }
                    net = made;
                    reach(session, before, 0);
                }
                @Override public void onStopped() {
                    net = null;
                    if (room == null || !room.idle()) return;
                    disconnect();
                    tell("closed");
                }
                @Override public void onFailed(int why) {
                    if (session == generation) tell("stuck");
                }
            }, null);
        } catch (RuntimeException refused) {
            tell("stuck");
        }
    }
    // The network is there a moment before the phone has an address on it.
    private void reach(int session, List<Inet4Address> before, int tries) {
        if (session != generation || net == null) return;
        List<Inet4Address> now = new ArrayList<>(addresses());
        now.removeAll(before);
        if (now.isEmpty()) {
            if (tries < 25) game.postDelayed(() -> reach(session, before, tries + 1), 200);
            else {
                dismantle();
                tell("stuck");
            }
            return;
        }
        spot = now.get(0);
        announce();
    }
    private void announce() {
        SoftApConfiguration what = net.getSoftApConfiguration();
        try {
            tell("net " + new org.json.JSONObject().put("name", what.getSsid()).put("key", what.getPassphrase()));
        } catch (org.json.JSONException never) {
            throw new IllegalStateException(never);
        }
        open(spot);
    }
    @Override public void onRequestPermissionsResult(int session, String[] names, int[] answers) {
        if (session != (generation & 0xffff)) return;
        if (answers.length > 0 && answers[0] == PackageManager.PERMISSION_GRANTED) game.postDelayed(() -> build(generation), 300);
        else tell("stuck");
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
        } else if ("close".equals(message)) {
            disconnect();
            dismantle();
        } else if ("build".equals(message) || ("host".equals(message) && net != null)) {
            disconnect();
            if (!builds()) tell("stuck");
            else if (checkSelfPermission(Manifest.permission.NEARBY_WIFI_DEVICES) == PackageManager.PERMISSION_GRANTED) build(generation);
            else requestPermissions(new String[]{Manifest.permission.NEARBY_WIFI_DEVICES}, generation & 0xffff);
        } else if ("host".equals(message) || message.startsWith("join ")) {
            disconnect();
            List<Inet4Address> near = addresses();
            if (near.isEmpty()) tell("wifi");
            else if ("host".equals(message)) open(near.get(0));
            else enter().join(message.substring(5), this::near);
        }
    }

    private void bindChannel() {
        disconnect();
        dismantle();
        if (port != null) port.close();
        WebMessagePort[] pair = game.createWebMessageChannel();
        port = pair[0];
        port.setWebMessageCallback(new WebMessagePort.WebMessageCallback() {
            @Override public void onMessage(WebMessagePort channel, WebMessage message) {
                if (pair[0] == port) command(message.getData());
            }
        });
        game.postWebMessage(new WebMessage(builds() ? "ashline-lan build" : "ashline-lan", new WebMessagePort[]{pair[1]}), Uri.parse(ORIGIN));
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
            // The phone has taken the page away while the player was elsewhere.
            @Override public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail why) {
                recreate();
                return true;
            }
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest req) {
                return true;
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
        dismantle();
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
        game.evaluateJavascript("window.ashlineBack&&ashlineBack()", null);
    }
}
